"""Lets unmodified homr run in Pyodide: a stand-in onnxruntime backed by ONNX Runtime Web,
plus empty stand-ins for features the test does not use (title OCR, downloads, PDF)."""
import functools, sys, types
import numpy as np
from js import runModel, decodeStaff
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
        return [_np(t) for t in run_sync(runModel(self.name, to_js(args)))]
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
        toks, pos = run_sync(decodeStaff(to_js(np.ascontiguousarray(kw["context"], dtype=np.float32).ravel())))
        pos = np.asarray(pos.to_py()).reshape(-1, 2).copy()
        toks = np.asarray(toks.to_py()).reshape(6, -1)
        out = []
        for i, (r, p, l, a, s, q) in enumerate(toks.T.tolist()):
            if r == self.eos_token: break
            out.append(EncodedSymbol(rhythm=self.inv_rhythm_vocab[r], pitch=self.inv_pitch_vocab[p], lift=self.inv_lift_vocab[l],
                articulation=self.inv_articulation_vocab[a], slur=self.inv_slur_vocab[s], position=self.inv_position_vocab[q], coordinates=pos[i]))
        return out
    ScoreDecoder.generate = generate

def set_batch(n):
    """How many pieces of a page the segmentation model gets at once; homr's own choice is 8."""
    import homr.main
    from homr.segmentation.inference_segnet import extract
    homr.main.extract = functools.partial(extract, batch_size=n)

def recognise(path):
    from homr.main import ProcessingConfig, process_image
    from homr.music_xml_generator import XmlGeneratorArguments
    xml = process_image(path, ProcessingConfig(False, False, False, False, -1, False, False, False, False), XmlGeneratorArguments(False, None, None))
    return open(xml, encoding="utf-8").read()
