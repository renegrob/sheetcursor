"""Makes the app's built-in example: the first part of Beethoven's "Für Elise", without the repeats and what leads back into them.

The notes are from the Mutopia Project's edition, typeset by Stelios Samelis after Breitkopf & Härtel, 1888, and placed in the
public domain: https://www.mutopiaproject.org/ftp/BeethovenLv/WoO59/fur_Elise_WoO59/fur_Elise_WoO59.ly
The page is drawn anew by Verovio. Run: python examples/fuer_elise.py FOLDER
"""
import json
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from xml.sax.saxutils import escape

import verovio

TITLE, COMPOSER, TEMPO = "Für Elise", "Ludwig van Beethoven", 72
WIDTH = 1600  # pixels of the page picture
DIVISIONS = 8  # of a quarter note in the MusicXML file
LINES_START = (6, 12, 17)  # the bars that begin a new line
# LilyPond's note names. "TREBLE" and "BASS" change the clef, "|" ends a bar.
RIGHT_TEXT = """e''16 dis'' | e'' dis'' e'' b' d'' c'' | a'8 r16 c' e' a' | b'8 r16 e' gis' b' | c''8 r16 e' e'' dis'' |
 e'' dis'' e'' b' d'' c'' | a'8 r16 c' e' a' | b'8 r16 e' c'' b' | a'8 r16 b' c'' d'' |
 e''8. g'16 f'' e'' | d''8. f'16 e'' d'' | c''8. e'16 d'' c'' | b'8 r16 e' e'' r | r e'' e''' r r dis'' |
 e''8 r16 dis'' e'' dis'' | e'' dis'' e'' b' d'' c'' | a'8 r16 c' e' a' | b'8 r16 e' gis' b' | c''8 r16 e' e'' dis'' |
 e'' dis'' e'' b' d'' c'' | a'8 r16 c' e' a' | b'8 r16 e' c'' b' | a'4"""
LEFT_TEXT = """r8 | r4. | a,16 e a r r8 | e,16 e gis r r8 | a,16 e a r r8 |
 r4. | a,16 e a r r8 | e,16 e gis r r8 | a,16 e a r r8 |
 c16 g c' r r8 | g,16 g b r r8 | a,16 e a r r8 | e,16 e e' r r TREBLE e' | e'' r r dis'' e'' r |
 r dis'' e'' r r8 | r4. | BASS a,16 e a r r8 | e,16 e gis r r8 | a,16 e a r r8 |
 r4. | a,16 e a r r8 | e,16 e gis r r8 | a,16 e a r"""
# The bars from whose start the pedal is down, and in which it is let go, an eighth of a quarter before the end. In bars 11 to 13 and 21 the
# source marks the first of the three times this music comes differently from the last; these are the marks of the last.
PEDAL = [(2, 2), (3, 3), (4, 4), (6, 6), (7, 7), (9, 9), (10, 10), (11, 11), (12, 13), (16, 16), (17, 17), (18, 18), (20, 20), (21, 21)]
UP = 11 / 8  # quarters from the start of the bar
SIXTEENTHS = {"16": 1, "8": 2, "8.": 3, "4": 4, "4.": 6}
TYPES = {1: "16th", 2: "eighth", 3: "eighth", 4: "quarter", 6: "quarter"}


def parse(text):
    """-> bars; a bar is a list of (pitch or None, length in sixteenths, clef that starts here or None)."""
    bars, length = [], 1
    for bar in text.split("|"):
        bars.append([])
        clef = None
        for word in bar.split():
            if word in ("TREBLE", "BASS"):
                clef = word
                continue
            name, octave, number = re.fullmatch(r"([a-g]is|[a-gr])([',]*)([\d.]*)", word).groups()
            length = SIXTEENTHS[number] if number else length
            pitch = None if name == "r" else (name[0].upper(), int(name.endswith("is")), 3 + octave.count("'") - octave.count(","))
            bars[-1].append((pitch, length, clef))
            clef = None
    return bars


RIGHT, LEFT = parse(RIGHT_TEXT), parse(LEFT_TEXT)


def beams(bar):
    """For each note "begin", "continue", "end" or None: neighbouring sixteenths hang together."""
    short = [pitch is not None and length == 1 for pitch, length, _ in bar] + [False]
    found = []
    for i in range(len(bar)):
        before, after = i > 0 and short[i - 1] and not bar[i][2], short[i + 1] and not (i + 1 < len(bar) and bar[i + 1][2])
        found.append({(0, 1): "begin", (1, 1): "continue", (1, 0): "end"}.get((before, after)) if short[i] else None)
    return found


def clef_xml(name, staff):
    sign, line = {"TREBLE": ("G", 2), "BASS": ("F", 4)}[name]
    return f'<clef number="{staff}"><sign>{sign}</sign><line>{line}</line></clef>'


def notes_xml(bar, b, staff):
    out, raised = [], set()
    for i, ((pitch, length, clef), beam) in enumerate(zip(bar, beams(bar))):
        if clef and i:
            out.append(f"<attributes>{clef_xml(clef, staff)}</attributes>")
        whole = pitch is None and length == 6
        out.append(f'<note id="n{staff}-{b}-{i}">')
        sign = ""
        if pitch is None:
            out.append('<rest measure="yes"/>' if whole else "<rest/>")
        else:
            step, alter, octave = pitch
            out.append(f"<pitch><step>{step}</step>{'<alter>1</alter>' if alter else ''}<octave>{octave}</octave></pitch>")
            place = (step, octave)
            if alter and place not in raised:
                sign = "<accidental>sharp</accidental>"
                raised.add(place)
            elif not alter and place in raised:
                sign = "<accidental>natural</accidental>"
                raised.remove(place)
        out.append(f"<duration>{length * DIVISIONS // 4}</duration><voice>{staff}</voice>")
        if not whole:
            out.append(f"<type>{TYPES[length]}</type>{'<dot/>' if length in (3, 6) else ''}")
        out.append(sign)
        out.append(f"<staff>{staff}</staff>")
        if beam:
            out.append(f'<beam number="1">{beam}</beam><beam number="2">{beam}</beam>')
        out.append("</note>")
    return "".join(out)


def pedal_xml(b):
    mark = lambda kind, offset: (f'<direction placement="below"><direction-type><pedal type="{kind}" line="no" sign="yes"/></direction-type>'
                                 f"<offset>{offset}</offset><staff>2</staff></direction>")
    return "".join(mark("start", 0) for down, _ in PEDAL if down == b) + "".join(mark("stop", int(UP * DIVISIONS)) for _, up in PEDAL if up == b)


def musicxml():
    bars = []
    for b, (right, left) in enumerate(zip(RIGHT, LEFT)):
        start = '<print new-system="yes"/>' if b in LINES_START else ""
        if b == 0:
            start = (f'<attributes><divisions>{DIVISIONS}</divisions><key><fifths>0</fifths><mode>minor</mode></key>'
                     '<time><beats>3</beats><beat-type>8</beat-type></time><staves>2</staves>'
                     f'{clef_xml("TREBLE", 1)}{clef_xml("BASS", 2)}</attributes>'
                     '<direction placement="above"><direction-type><words font-weight="bold">Poco moto</words></direction-type>'
                     f'<staff>1</staff><sound tempo="{TEMPO}"/></direction>'
                     '<direction placement="below"><direction-type><dynamics><pp/></dynamics></direction-type><staff>1</staff></direction>')
        elif left[0][2]:
            start += f"<attributes>{clef_xml(left[0][2], 2)}</attributes>"
        total = sum(length for _, length, _ in right)
        end = '<barline location="right"><bar-style>light-heavy</bar-style></barline>' if b == len(RIGHT) - 1 else ""
        bars.append(f'<measure number="{b}"{" implicit=\"yes\"" if b == 0 else ""}>{start}{pedal_xml(b)}{notes_xml(right, b, 1)}'
                    f"<backup><duration>{total * DIVISIONS // 4}</duration></backup>{notes_xml(left, b, 2)}{end}</measure>")
    return ('<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">'
            f"<work><work-title>{escape(TITLE)}</work-title></work>"
            f'<identification><creator type="composer">{COMPOSER}</creator></identification>'
            f'<credit page="1"><credit-words justify="center" valign="top" default-x="600" default-y="1600" font-size="24">{escape(TITLE)}</credit-words></credit>'
            f'<credit page="1"><credit-words justify="right" valign="top" default-x="1150" default-y="1500" font-size="12">{COMPOSER}</credit-words></credit>'
            '<part-list><score-part id="P1"><part-name></part-name></score-part></part-list>'
            f'<part id="P1">{"".join(bars)}</part></score-partwise>')


def draw():
    """The page as SVG."""
    toolkit = verovio.toolkit()
    toolkit.setOptions({"pageWidth": 2100, "pageHeight": 2970, "scale": 100, "svgViewBox": True, "header": "auto", "footer": "none",
                        "pageMarginTop": 120, "pageMarginLeft": 130, "pageMarginRight": 130, "breaks": "encoded", "adjustPageHeight": True,
                        "spacingSystem": 14})
    if not toolkit.loadData(musicxml()) or toolkit.getPageCount() != 1:
        raise ValueError(f"Verovio needs {toolkit.getPageCount()} pages")
    return toolkit.renderToSVG(1)


SPACE = 180  # between two staff lines, in the units of Verovio's drawing
HEAD = 106  # from the left edge of a notehead to its middle


def numbers(text):
    return [float(n) for n in re.findall(r"-?\d+(?:\.\d+)?", text)]


def picture_height(svg):
    _, _, width, height = numbers(re.search(r'viewBox="([^"]*)"', svg).group(1))
    return round(WIDTH * height / width)


def piece(svg):
    """The example as the app stores a piece. Places on the page are fractions of its width and height."""
    tag, page = "{http://www.w3.org/2000/svg}", ET.fromstring(svg)
    inner = next(el for el in page.iter(f"{tag}svg") if el.get("class") == "definition-scale")
    width, height = numbers(inner.get("viewBox"))[2:]
    left, top = numbers(next(el for el in inner.iter(f"{tag}g") if el.get("class") == "page-margin").get("transform"))
    kind = lambda root, name: [el for el in root.iter(f"{tag}g") if el.get("class") == name]
    x_of, y_of = lambda x: round((x + left) / width, 5), lambda y: round((y + top) / height, 5)

    places = {el.get("id"): numbers(next(kind(el, "notehead")[0].iter(f"{tag}use")).get("transform"))[0] + HEAD for el in kind(inner, "note")}
    systems = []
    for system in kind(inner, "system"):
        lines = [numbers(path.get("d")) for staff in kind(system, "staff") for path in staff.findall(f"{tag}path")]
        ends = [min(x for x, *_ in lines)]
        for measure in kind(system, "measure"):
            ends.append(max(numbers(path.get("d"))[2] for staff in kind(measure, "staff") for path in staff.findall(f"{tag}path")))
        ys = [y for _, y, *_ in lines]
        systems.append({"page": 0, "top": y_of(min(ys) - 3.5 * SPACE), "bottom": y_of(max(ys) + 3.5 * SPACE), "bars": [x_of(x) for x in ends]})

    starts, notes = [0.0], []
    for b, hands in enumerate(zip(RIGHT, LEFT)):
        for staff, bar in enumerate(hands, 1):
            at = starts[b]
            for i, (pitch, length, _) in enumerate(bar):
                if pitch:
                    step, alter, octave = pitch
                    notes.append({"t": at, "d": length / 4, "h": "RL"[staff - 1], "s": step, "a": alter, "o": octave,
                                  "x": x_of(places[f"n{staff}-{b}-{i}"]), "tied": 0})
                at += length / 4
        starts.append(at)
    return {"title": TITLE, "tags": ["Classical"], "tempo": TEMPO, "checked": True, "flag": None, "starts": starts,
            "pages": [{"file": "page-1.jpg", "w": WIDTH, "h": picture_height(svg)}], "systems": systems, "notes": notes,
            "pedalMarks": [[starts[down], starts[up] + UP] for down, up in PEDAL]}


def bars_by_line(piece):
    """-> each line with the times at which it starts and ends."""
    b = 0
    for line in piece["systems"]:
        first, b = b, b + len(line["bars"]) - 1
        yield line, (piece["starts"][first], piece["starts"][b])


def picture(svg, file):
    from PIL import Image  # only here, so that the test needs no picture library
    height = picture_height(svg)
    with tempfile.TemporaryDirectory() as work:
        page, shot = Path(work) / "page.html", Path(work) / "page.png"
        page.write_text(f"<!DOCTYPE html><meta charset='utf-8'><style>body{{margin:0;background:#fff}}body>svg{{display:block;width:{WIDTH}px;height:{height}px}}</style>{svg}")
        subprocess.run(["google-chrome", "--headless=new", f"--user-data-dir={work}/profile", "--hide-scrollbars", "--force-device-scale-factor=1",
                        f"--window-size={WIDTH},{height}", f"--screenshot={shot}", page.as_uri()], check=True, capture_output=True, timeout=60)
        Image.open(shot).convert("L").save(file, quality=85)


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    drawing = draw()
    picture(drawing, folder / "page-1.jpg")
    (folder / "score.musicxml").write_text(musicxml())
    (folder / "piece.json").write_text(json.dumps(piece(drawing), ensure_ascii=False))
