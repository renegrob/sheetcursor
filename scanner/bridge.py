"""Lets unmodified homr run in Pyodide: a stand-in onnxruntime backed by ONNX Runtime Web,
plus empty stand-ins for features the test does not use (title OCR, downloads, PDF)."""
import contextlib, functools, json, sys, types
import js
import numpy as np
from pyodide.ffi import run_sync, to_js

def _np(t):
    return np.asarray(t.data.to_py()).reshape(tuple(t.dims.to_py())).copy()

class _Value:
    def __init__(self, a): self.a = a
    def numpy(self): return self.a

class _Binding:
    def __init__(self): self.feed, self.out = {}, []
    def bind_cpu_input(self, name, a): self.feed[name] = a
    def bind_output(self, *a): pass
    def get_outputs(self): return self.out

class InferenceSession:
    def __init__(self, path, *a, **k): self.name = str(path).rsplit("/", 1)[-1]
    def get_providers(self): return ["CPUExecutionProvider"]
    def io_binding(self): return _Binding()
    def run(self, names, feed):
        args = [[k, str(np.asarray(v).dtype), to_js(np.ascontiguousarray(v).ravel()), to_js(list(np.shape(v)))] for k, v in feed.items()]
        return [_np(t) for t in run_sync(js.runModel(self.name, to_js(args)))]
    def run_with_iobinding(self, b=None, iobinding=None):
        b = b or iobinding
        b.out = [_Value(x) for x in self.run(None, b.feed)]

def _module(name, **attrs):
    m = types.ModuleType(name); m.__dict__.update(attrs); sys.modules[name] = m; return m
_module("onnxruntime", InferenceSession=InferenceSession, OrtValue=None, SessionOptions=object,
        get_available_providers=lambda: ["CPUExecutionProvider"], set_default_logger_severity=lambda n: None, __version__="web")
_module("rapidocr", RapidOCR=object); _module("rapidocr.utils"); _module("rapidocr.utils.output", RapidOCROutput=object)
_module("requests"); _module("pypdfium2")
try: import lzma
except ImportError: _module("lzma", LZMAError=Exception)

def install_decoder():
    # homr skips its time signature reader if the model file is not on disk; the bridge fetches it by name instead
    from homr.number_recognition import model_path
    import os; os.makedirs(os.path.dirname(model_path), exist_ok=True); open(model_path, "ab").close()
    from homr.transformer.decoder_inference import ScoreDecoder
    from homr.transformer.vocabulary import EncodedSymbol
    def generate(self, start, nonote, **kw):
        toks, pos, *sure = run_sync(js.decodeStaff(to_js(np.ascontiguousarray(kw["context"], dtype=np.float32).ravel())))
        pos = np.asarray(pos.to_py()).reshape(-1, 2).copy()
        toks = np.asarray(toks.to_py()).reshape(6, -1)
        out = []
        for i, (r, p, l, a, s, q) in enumerate(toks.T.tolist()):
            if r == self.eos_token: break
            out.append(EncodedSymbol(rhythm=self.inv_rhythm_vocab[r], pitch=self.inv_pitch_vocab[p], lift=self.inv_lift_vocab[l],
                articulation=self.inv_articulation_vocab[a], slur=self.inv_slur_vocab[s], position=self.inv_position_vocab[q], coordinates=pos[i]))
        Certainty.of_page.add(self, out, sure)
        return out
    ScoreDecoder.generate = generate

def set_batch(n):
    """How many pieces of a page the segmentation model gets at once; homr's own choice is 8."""
    import homr.main
    from homr.segmentation.inference_segnet import extract
    homr.main.extract = functools.partial(extract, batch_size=n)

class Certainty:
    """How sure homr's decoder was of each symbol, and which symbol each note of the MusicXML comes from. homr copies its
    symbols with all their attributes, so each one carries its number up to the note."""
    of_page = None

    def __init__(self):
        self.staves, self.notes = [], []

    def add(self, decoder, symbols, values):
        """`values` are the last two arrays of decodeStaff(). If one is missing, result() finds that out."""
        before = sum(len(staff[1]) for staff in self.staves)
        for number, symbol in enumerate(symbols, before):
            symbol.number = number
        try:
            best, sure = (np.asarray(array.to_py()) for array in values)
        except Exception as error:
            print("No certainty:", repr(error))
            best = sure = None
        self.staves.append((decoder, symbols, best, sure))

    @contextlib.contextmanager
    def followed(self):
        """Notes which note of the MusicXML comes from which symbol, in the order they are written."""
        from homr.music_xml import writer
        from homr.music_xml.builder import PartBuilder

        def tagging(note_of):
            def tagged(builder, symbol, *a, **k):
                note = note_of(builder, symbol, *a, **k)
                note.number = getattr(symbol, "number", None)
                return note
            return tagged

        def counting(write):
            def counted(parent, note):
                self.notes.append(getattr(note, "number", None))
                return write(parent, note)
            return counted
        with _replaced(PartBuilder, "note", tagging), _replaced(writer, "_note", counting):
            yield

    def result(self, xml):
        """As `sure` in a RawScan. None without the values, or if anything about them is not as expected."""
        try:
            if not self.staves or len(self.notes) != xml.count("<note>"): return None
            return dict(symbols={field: self._column(i, field) for i, field in enumerate(FIELDS)},
                        staves=[len(symbols) for _, symbols, _, _ in self.staves], notes=self.notes)
        except Exception as error:
            print("No certainty:", repr(error))
            return None

    def _column(self, i, field):
        names, rows = {}, []
        for decoder, symbols, best, sure in self.staves:
            vocabulary, n = getattr(decoder, f"inv_{field}_vocab"), len(symbols)
            best, sure = (values.reshape(len(FIELDS), -1, 2)[i, :n] for values in (best, sure))
            for (first, second), probable in zip(best.tolist(), sure.tolist(), strict=True):
                rows.append([names.setdefault(vocabulary[first], len(names)), round(1000 * probable[0]),
                             names.setdefault(vocabulary[second], len(names)), round(1000 * probable[1])])
        return dict(names=list(names), **dict(zip(("first", "firstSure", "second", "secondSure"), map(list, zip(*rows)))))

# what the decoder says about a symbol, in the order of decodeStaff()
FIELDS = ["rhythm", "pitch", "lift", "articulation", "slur", "position"]

@contextlib.contextmanager
def _replaced(owner, name, wrap):
    original = getattr(owner, name)
    setattr(owner, name, wrap(original))
    try:
        yield
    finally:
        setattr(owner, name, original)

def recognise(path):
    """What homr finds on a picture, as the JSON of a RawScan (app/src/scanner/protocol.ts) without the size of the picture.
    A picture without staves has no systems."""
    from homr import main
    from homr.music_xml_generator import XmlGeneratorArguments
    found, certainty, aside = {}, Certainty(), []
    Certainty.of_page = certainty

    def capturing(parse_staffs):
        @functools.wraps(parse_staffs)
        def capture(debug, staffs, image, config, selected_staff=-1, page_to_input_image=lambda point: point):
            found["systems"] = [_system(row, page_to_input_image) for row in staffs]
            found["heads"] = _heads(staffs, page_to_input_image)
            found["barLines"] = _bar_lines(staffs, page_to_input_image)
            found["far"] = _far(staffs, aside, page_to_input_image)
            parts = parse_staffs(debug, staffs, image, config, selected_staff, page_to_input_image)
            found["timePrinted"] = [_time_printed(symbols) for symbols in parts]
            return parts
        return capture

    def setting_aside(add_notes):
        """homr leaves out the heads with more than four ledger lines."""
        def added(staffs, heads, *rest):
            aside.extend(head.notehead for head in heads if head.stem is not None and not any(staff.is_on_staff_zone(head.notehead) for staff in staffs))
            return add_notes(staffs, heads, *rest)
        return added
    try:
        with _replaced(main, "add_notes_to_staffs", setting_aside), _replaced(main, "parse_staffs", capturing), certainty.followed():
            path = main.process_image(path, main.ProcessingConfig(False, False, False, False, -1, False, False, False, False),
                                      XmlGeneratorArguments(False, None, None))
    except main.NoStaffDetectedError:
        return json.dumps(dict(xml="", systems=[], heads=[], far=[], barLines=[], timePrinted=[], sure=None))
    with open(path, encoding="utf-8") as file:
        xml = file.read()
    return json.dumps(dict(found, xml=xml, sure=certainty.result(xml)))

LINES = 5  # of a staff; homr joins the two staves of a piano to one with ten

def _place(to_picture, x, y):
    return [round(float(v), 1) for v in to_picture((float(x), float(y)))]

def _lines_at(staff, x):
    return min(staff.grid, key=lambda point: abs(point.x - x)).y

def _system(row, to_picture):
    first, last = row.staffs[0], row.staffs[-1]  # homr sorts them from top to bottom
    left, right = min(s.min_x for s in row.staffs), max(s.max_x for s in row.staffs)
    edge = [[_place(to_picture, x, _lines_at(first, x)[0]), _place(to_picture, x, _lines_at(last, x)[-1])]
            for x in np.linspace(left, right, 9)]
    # not homr's average_unit_size, which counts the gap between the two staves of a piano too
    unit = np.median([(point.y[LINES - 1] - point.y[0]) / (LINES - 1) for point in first.grid])
    (_, top), (_, bottom) = to_picture((left, 0)), to_picture((left, unit))
    return dict(edge=edge, unit=round(float(bottom - top), 2), staves=sum(len(s.grid[0].y) // LINES for s in row.staffs))

def _heads(staffs, to_picture):
    heads, above = [], 0  # staves above this one on the page
    for staff in (staff for row in staffs for staff in row.staffs):
        for note in staff.get_notes():
            x, y = note.center
            lines = _lines_at(staff, x)
            # the nearest staff: between two, the middle of the gap decides
            lower = sum(y > (lines[i - 1] + lines[i]) / 2 for i in range(LINES, len(lines), LINES))
            mine = lines[LINES * lower:LINES * (lower + 1)]
            height = 2 * (mine[-1] - y) / ((mine[-1] - mine[0]) / (LINES - 1))
            place = _place(to_picture, x, y)
            heads.append(dict(x=place[0], y=place[1], staff=int(above + lower), height=round(float(height), 1)))
        above += len(staff.grid[0].y) // LINES
    return heads

FARTHEST = 9.5  # staff spaces from a staff to a head: C8 in the treble clef

def _far(staffs, heads, to_picture):
    """As _heads(), for those that homr left out."""
    staves = [(staff, i) for row in staffs for staff in row.staffs for i in range(len(staff.grid[0].y) // LINES)]
    far = []
    for head in heads:
        (x, y), found = head.center, []
        for number, (staff, i) in enumerate(staves):
            if staff.min_x <= x <= staff.max_x:
                top, *_, bottom = _lines_at(staff, x)[LINES * i:LINES * (i + 1)]
                space = (bottom - top) / (LINES - 1)
                found.append((max(top - y, y - bottom) / space, number, 2 * (bottom - y) / space, space))
        if not found: continue
        away, number, height, space = min(found)
        if away > FARTHEST or not all(0.5 * space <= side <= 2 * space for side in head.size): continue
        place = _place(to_picture, x, y)
        far.append(dict(x=place[0], y=place[1], staff=number, height=round(float(height), 1)))
    return far

def _bar_lines(staffs, to_picture):
    import cv2
    from homr.model import BarLine
    lines = []
    for system, row in enumerate(staffs):
        # homr adds a line through several staves to each of them
        boxes = dict.fromkeys(symbol.box for staff in row.staffs for symbol in staff.symbols if isinstance(symbol, BarLine))
        for box in boxes:
            xs, ys = zip(*(_place(to_picture, x, y) for x, y in cv2.boxPoints(box.box)))
            lines.append(dict(x=round(sum(xs) / len(xs), 1), top=min(ys), bottom=max(ys), system=system))
    return lines

def _time_printed(symbols):
    """homr guesses a time signature for a part that doesn't start with one."""
    from homr.music_xml.tokens import group_into_chords, starts_with_time_signature
    return starts_with_time_signature(group_into_chords(symbols))
