"""Wrap homr's one-step decoder in an ONNX Loop, so its caches never leave the runtime.
Greedy decoding, exactly as in homr's ScoreDecoder.generate. Weights are unchanged. In addition to homr's tokens, the loop
gives the two likeliest ones of each step (<name>_best) and how probable they are (<name>_sure)."""
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto as T, helper as h, numpy_helper as nh

# the decoder's inputs that are fed back, with their first token
STREAMS = [("rhythms", 1), ("pitchs", 0), ("lifts", 0), ("articulations", 0), ("slurs", 0)]
NAMES = [name for name, _ in STREAMS] + ["positions"]
# end-of-sequence token, longest sequence and number of cache tensors
EOS, MAX, N = 2, 608, 32


def make_loop(decoder: Path, out: Path) -> None:
    m = onnx.load(decoder)
    g = m.graph
    vi = h.make_tensor_value_info
    const = lambda n, v, t=np.int64: nh.from_array(np.array(v, dtype=t), n)

    body_nodes = [h.make_node("Unsqueeze", ["iter", "ax0"], ["cache_len"])] + list(g.node)
    for n in NAMES:
        body_nodes.append(h.make_node("ArgMax", [f"out_{n}"], [f"tok_{n}"], axis=-1, keepdims=0))
        body_nodes.append(h.make_node("Identity", [f"tok_{n}"], [f"scan_{n}"]))
        body_nodes.append(h.make_node("Softmax", [f"out_{n}"], [f"probable_{n}"], axis=-1))
        body_nodes.append(h.make_node("TopK", [f"probable_{n}", "two"], [f"scan_{n}_sure", f"scan_{n}_best"], axis=-1))
    body_nodes += [h.make_node("Identity", ["attention"], ["scan_attention"]),
                   # slice context on axis 1: starts=[0], ends=[1], axes=[1]
                   h.make_node("Slice", ["context", "zero1", "one1", "one1"], ["context_next"]),
                   h.make_node("Equal", ["tok_rhythms", "eos"], ["is_eos"]), h.make_node("Not", ["is_eos"], ["go2"]),
                   h.make_node("Squeeze", ["go2"], ["go"])]

    body = h.make_graph(
        body_nodes, "step",
        [vi("iter", T.INT64, []), vi("go_in", T.BOOL, [])] + [vi(n, T.INT64, [1, 1]) for n, _ in STREAMS]
        + [vi("context", T.FLOAT, [1, None, 512])] + [vi(f"cache_in{i}", T.FLOAT, [1, 8, None, 64]) for i in range(N)],
        [vi("go", T.BOOL, [])] + [vi(f"tok_{n}", T.INT64, [1, 1]) for n, _ in STREAMS]
        + [vi("context_next", T.FLOAT, [1, None, 512])] + [vi(f"cache_out{i}", T.FLOAT, [1, 8, None, 64]) for i in range(N)]
        + [vi(f"scan_{n}", T.INT64, [1, 1]) for n in NAMES] + [vi("scan_attention", T.FLOAT, [2])]
        + [vi(f"scan_{n}_best", T.INT64, [1, 1, 2]) for n in NAMES] + [vi(f"scan_{n}_sure", T.FLOAT, [1, 1, 2]) for n in NAMES],
        list(g.initializer) + [const("ax0", [0]), const("zero1", [0]), const("one1", [1]), const("two", [2]), const("eos", EOS)])

    loop = h.make_node(
        "Loop", ["max", "true"] + [f"init_{n}" for n, _ in STREAMS] + ["context0"] + ["empty"] * N,
        [f"last_{n}" for n, _ in STREAMS] + ["last_ctx"] + [f"last_cache{i}" for i in range(N)] + NAMES + ["attention"]
        + [f"{n}_best" for n in NAMES] + [f"{n}_sure" for n in NAMES],
        body=body)
    top = h.make_graph(
        [loop], "decode_all", [vi("context0", T.FLOAT, [1, 1280, 512])],
        [vi(n, T.INT64, [None, 1, 1]) for n in NAMES] + [vi("attention", T.FLOAT, [None, 2])]
        + [vi(f"{n}_best", T.INT64, [None, 1, 1, 2]) for n in NAMES] + [vi(f"{n}_sure", T.FLOAT, [None, 1, 1, 2]) for n in NAMES],
        [const("max", MAX), const("true", True, bool), const("empty", np.zeros((1, 8, 0, 64)), np.float32)]
        + [const(f"init_{n}", [[v]]) for n, v in STREAMS])
    onnx.save(h.make_model(top, opset_imports=m.opset_import, ir_version=m.ir_version), out)
