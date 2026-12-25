"""Trains the small network that reads fret numbers in tablature, and writes app/src/frets/weights.ts.

It never sees real music: every example is drawn here, from fonts with a free licence. Needs numpy, OpenCV and Pillow, and takes about
six minutes:  python tools/frets/train.py [examples in thousands]
"""
import base64
import subprocess
import sys
import time
from multiprocessing import Pool
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

SEED = 5
FAMILIES = ["Liberation Sans", "Liberation Serif", "Liberation Sans Narrow", "DejaVu Sans", "DejaVu Serif", "DejaVu Sans Condensed",
            "Open Sans", "Noto Sans", "Noto Serif", "Ubuntu", "FreeSans", "FreeSerif", "Nimbus Sans", "Nimbus Roman"]
HELD_OUT = ["Open Sans", "FreeSerif", "Nimbus Sans"]  # only for the check at the end
HEIGHT, WIDTH, SPACE = 24, 20, 24  # of the window, in pixels; SPACE is from string to string
MUTED, NOTHING = 10, 11  # the classes after the ten digits
SIGNS = "0123456789X()TAB"
C1, C2, HIDDEN = 16, 32, 96


def glyphs(families):
    found = []
    for line in sorted(set(subprocess.run(["fc-list", "--format", "%{family[0]}|%{file}\n"], capture_output=True, text=True).stdout.split("\n"))):
        family, _, path = line.partition("|")
        if family not in families or not path.endswith((".ttf", ".otf")): continue
        font, signs = ImageFont.truetype(path, 64), []
        for sign in SIGNS:
            image = Image.new("L", (140, 140))
            ImageDraw.Draw(image).text((40, 20), sign, 255, font=font)
            ink = np.array(image, np.float32) / 255
            ys, xs = np.where(ink > 0.3)
            if len(xs) < 20: break
            signs.append(ink[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
        else: found.append(signs)
    return found


class Drawing:
    def __init__(self, rng, fonts):
        self.rng, self.ink = rng, np.zeros((48, 60), np.float32)
        self.font = fonts[rng.integers(len(fonts))]
        self.height, self.stretch = int(rng.integers(13, 20)), rng.uniform(0.8, 1.15)
        self.y = 24 + float(np.clip(rng.normal(0, 1.5), -3.6, 3.6))  # most stand on their string, some print them a little above it

    def width(self, sign, height=None): return self.font[sign].shape[1] * (height or self.height) / self.font[sign].shape[0] * self.stretch

    def put(self, sign, x, y=None, height=None):
        height = height or self.height
        w = max(2, round(self.width(sign, height)))
        picture = cv2.resize(self.font[sign], (w, height), interpolation=cv2.INTER_AREA)
        left, top = round(x - w / 2), round((self.y if y is None else y) - height / 2)
        a, b, c, d = max(0, left), min(60, left + w), max(0, top), min(48, top + height)
        if b > a and d > c: self.ink[c:d, a:b] = np.maximum(self.ink[c:d, a:b], picture[c - top:d - top, a - left:b - left])
        return left, left + w

    def beside(self, sign, spans, gap):
        """on one side of what is there"""
        half = self.width(sign) / 2
        spans.append(self.put(sign, spans[0][0] - gap - half if self.rng.random() < 0.5 else spans[0][1] + gap + half))


def example(rng, fonts):
    """A window and its class. A sign counts only where it is in the middle."""
    d = Drawing(rng, fonts)
    kind, chance = int(rng.choice(12, p=[0.055] * 10 + [0.07, 0.38])), rng.random
    spans, middle = [], 30
    if kind != NOTHING:
        spans.append(d.put(kind, middle + rng.uniform(-2.3, 2.3)))
        if kind < MUTED and chance() < 0.55: d.beside(int(rng.integers(10)), spans, rng.uniform(0.5, 3.5))
        if chance() < 0.08: d.beside(int(rng.integers(11, 13)), spans, 1)
    else:
        what = chance()
        if what < 0.1: pass  # only what is on the other strings
        elif what < 0.5:  # beside a sign, or between two
            sign, side = int(rng.integers(11)), rng.choice([-1, 1])
            x = middle + side * (d.width(sign) / 2 + rng.uniform(-1, 5))
            spans.append(d.put(sign, x))
            if chance() < 0.6:
                other = int(rng.integers(10))
                spans.append(d.put(other, x + side * (d.width(sign) / 2 + d.width(other) / 2 + 1.5) if chance() < 0.5 else middle - side * (d.width(other) / 2 + 1.5)))
        elif what < 0.6:  # bar lines, also thick and double
            x = middle + int(rng.integers(-6, 7))
            d.ink[:, x:x + int(rng.integers(1, 9))] = 1
            if chance() < 0.5: d.ink[:, x + 11:x + 13] = 1
            if chance() < 0.4: cv2.circle(d.ink, (x + 16, 12), 3, 1, -1)
        elif what < 0.67:  # a stem
            x = middle + int(rng.integers(-5, 6))
            d.ink[:int(d.y - rng.integers(3, 12)), x:x + int(rng.integers(1, 3))] = 1
        elif what < 0.74: spans.append(d.put(int(rng.integers(11, 13)), middle, height=d.height + 3))
        elif what < 0.82: d.put(int(rng.integers(13, 16)), middle + rng.uniform(-10, 10), 24 + rng.uniform(-14, 14), int(rng.integers(20, 34)))  # TAB
        elif what < 0.9:  # rests
            x, y = middle + int(rng.integers(-5, 6)), int(d.y)
            if chance() < 0.5: d.ink[y - int(rng.integers(0, 8)):y + int(rng.integers(1, 8)), x - 6:x + 7] = 1
            else: cv2.polylines(d.ink, [np.array([[x - 3, y - 20], [x + 4, y - 9], [x - 3, y], [x + 5, y + 10], [x - 3, y + 11], [x + 1, y + 20]]) + rng.integers(-1, 2, (6, 2))], False, 1, int(rng.integers(2, 5)))
    curves = chance()
    if curves < (0.3 if kind == NOTHING else 0.12):  # slurs, and the arrows of bent strings
        x, y = middle + int(rng.integers(-22, 23)), int(d.y + rng.integers(-4, 12))
        cv2.ellipse(d.ink, (x, y), (int(rng.integers(8, 32)), int(rng.integers(4, 26))), 0, 0, float(rng.choice([90, 180])), 1, int(rng.integers(1, 3)))

    # the string itself, also through the signs, and the ones above and below with their own
    thick, shade, through = int(rng.integers(1, 4)), rng.uniform(0.2, 1), chance() < 0.5
    for string in (-SPACE, 0, SPACE):
        y, mask = round(24 + string + rng.uniform(-1, 1)) - thick // 2, np.ones(60, bool)
        if not string and not through:
            for a, b in spans: mask[max(0, a - int(rng.integers(1, 4))):b + int(rng.integers(1, 4))] = False
        for row in range(max(0, y), min(48, y + thick)): d.ink[row, mask] = np.maximum(d.ink[row, mask], shade)
        if string and chance() < (0.7 if kind == NOTHING else 0.4):
            sign, x = int(rng.integers(11)), middle + rng.uniform(-9, 9)
            d.put(sign, x, d.y + string)
            if chance() < 0.4: d.put(int(rng.integers(10)), x + rng.choice([-1, 1]) * (d.width(sign) + 2), d.y + string)
    if chance() < 0.25: d.ink[:max(0, int(d.y - d.height / 2 - rng.integers(1, 4))), middle:middle + 2] = 1

    ink = d.ink
    if chance() < 0.5:  # held at an angle
        lean, turn = rng.uniform(-0.12, 0.12), rng.uniform(-0.05, 0.05)
        ink = cv2.warpAffine(ink, np.float32([[1, lean, -24 * lean], [turn, 1, -30 * turn]]), (60, 48))
    if chance() < 0.5:
        size = rng.uniform(0.5, 1)
        ink = cv2.resize(cv2.resize(ink, None, fx=size, fy=size, interpolation=cv2.INTER_AREA), (60, 48), interpolation=cv2.INTER_LINEAR)
    ink = cv2.GaussianBlur(ink, (0, 0), 0.4 + 2.2 * rng.random() ** 1.5)  # photos can be far from sharp
    ink = np.clip(ink * rng.uniform(0.75, 1.2) + rng.normal(0, 0.03, ink.shape) + rng.uniform(-0.02, 0.08), 0, 1)
    return ink[12:12 + HEIGHT, 20:20 + WIDTH].astype(np.float32), kind


def examples(job):
    seed, count, families = job
    rng, fonts = np.random.default_rng(seed), glyphs(families)
    drawn = [example(rng, fonts) for _ in range(count)]
    return np.stack([ink for ink, _ in drawn]), np.array([kind for _, kind in drawn])


# The network: convolution 5x5, pooling, convolution 3x3, pooling, two dense layers. app/src/frets/network.ts does the same forwards.
def convolve(x, weights, bias):
    k, (n, _, h, w) = weights.shape[2], x.shape
    patches = np.lib.stride_tricks.sliding_window_view(x, (k, k), (2, 3)).transpose(0, 2, 3, 1, 4, 5).reshape(n, (h - k + 1) * (w - k + 1), -1)
    return (patches @ weights.reshape(len(weights), -1).T + bias).transpose(0, 2, 1).reshape(n, -1, h - k + 1, w - k + 1), patches


def halve(x):
    n, c, h, w = x.shape
    cells = x.reshape(n, c, h // 2, 2, w // 2, 2).transpose(0, 1, 2, 4, 3, 5).reshape(n, c, h // 2, w // 2, 4)
    best = cells.argmax(-1)[..., None]
    return np.take_along_axis(cells, best, -1)[..., 0], best


def double(gradient, best, shape):
    n, c, h, w = shape
    cells = np.zeros((*gradient.shape, 4), np.float32)
    np.put_along_axis(cells, best, gradient[..., None], -1)
    return cells.reshape(n, c, h // 2, w // 2, 2, 2).transpose(0, 1, 2, 4, 3, 5).reshape(shape)


def start(rng):
    normal = lambda shape, inputs: rng.normal(0, np.sqrt(2 / inputs), shape).astype(np.float32)
    zero = lambda n: np.zeros(n, np.float32)
    flat = C2 * 4 * 3
    return [normal((C1, 1, 5, 5), 25), zero(C1), normal((C2, C1, 3, 3), 9 * C1), zero(C2), normal((HIDDEN, flat), flat), zero(HIDDEN), normal((12, HIDDEN), HIDDEN), zero(12)]


def forward(p, x):
    a, patches1 = convolve(x[:, None] - 0.3, p[0], p[1])
    small1, best1 = halve(np.maximum(a, 0))
    b, patches2 = convolve(small1, p[2], p[3])
    small2, best2 = halve(np.maximum(b, 0))
    flat = small2.reshape(len(x), -1)
    c = flat @ p[4].T + p[5]
    hidden = np.maximum(c, 0)
    return hidden @ p[6].T + p[7], (a, patches1, small1, best1, b, patches2, small2, best2, flat, c, hidden)


def gradients(p, x, kinds):
    scores, (a, patches1, small1, best1, b, patches2, small2, best2, flat, c, hidden) = forward(p, x)
    error = np.exp(scores - scores.max(1, keepdims=True))
    error /= error.sum(1, keepdims=True)
    error[np.arange(len(kinds)), kinds] -= 1
    error /= len(kinds)
    dc = (error @ p[6]) * (c > 0)
    db = double((dc @ p[4]).reshape(small2.shape), best2, b.shape) * (b > 0)
    n, maps, h, w = db.shape
    rows = db.reshape(n, maps, -1).transpose(0, 2, 1)
    back, dsmall = (rows @ p[2].reshape(maps, -1)).reshape(n, h, w, C1, 3, 3), np.zeros(small1.shape, np.float32)
    for i in range(3):
        for j in range(3): dsmall[:, :, i:i + h, j:j + w] += back[..., i, j].transpose(0, 3, 1, 2)
    da = double(dsmall, best1, a.shape) * (a > 0)
    rows1 = da.reshape(n, C1, -1).transpose(0, 2, 1)
    return [np.tensordot(rows1, patches1, ((0, 1), (0, 1))).reshape(p[0].shape), rows1.sum((0, 1)),
            np.tensordot(rows, patches2, ((0, 1), (0, 1))).reshape(p[2].shape), rows.sum((0, 1)), dc.T @ flat, dc.sum(0), error.T @ hidden, error.sum(0)]


def right(p, x, kinds): return np.concatenate([forward(p, x[i:i + 500])[0].argmax(1) for i in range(0, len(x), 500)]) == kinds


def main():
    began, count = time.time(), int(sys.argv[1]) * 1000 if len(sys.argv) > 1 else 120_000
    learned = [family for family in FAMILIES if family not in HELD_OUT]
    with Pool(8) as team:
        parts = team.map(examples, [(SEED + i, count // 16, learned) for i in range(16)])
        x_new, kinds_new = examples((999, 6000, HELD_OUT))
    x, kinds = (np.concatenate(part) for part in zip(*parts))
    print(f"{len(x)} drawn in {time.time() - began:.0f} s", flush=True)
    rng = np.random.default_rng(SEED)
    p, step = start(rng), 0
    mean, square = [0 * q for q in p], [0 * q for q in p]
    for epoch in range(9):
        order, rate = rng.permutation(len(x)), 2e-3 * 0.55 ** max(0, epoch - 2)
        for i in range(0, len(x) - 127, 128):
            step += 1
            for q, g in enumerate(gradients(p, x[order[i:i + 128]], kinds[order[i:i + 128]])):
                mean[q], square[q] = 0.9 * mean[q] + 0.1 * g, 0.999 * square[q] + 0.001 * g * g
                p[q] = (p[q] - rate * mean[q] / (1 - 0.9 ** step) / (np.sqrt(square[q] / (1 - 0.999 ** step)) + 1e-7)).astype(np.float32)
        print(f"round {epoch + 1}: {right(p, x_new, kinds_new).mean():.4f} right with new fonts, {time.time() - began:.0f} s", flush=True)

    scales = [np.abs(q).max() / 127 for q in p]
    small = [np.round(q / scale).astype(np.int8) for q, scale in zip(p, scales)]
    hits = right([(q * scale).astype(np.float32) for q, scale in zip(small, scales)], x_new, kinds_new)
    print(f"stored small: {hits.mean():.4f} right; numbers and X {hits[kinds_new != NOTHING].mean():.4f}, nothing {hits[kinds_new == NOTHING].mean():.4f}")
    text = base64.b64encode(np.array(scales, "<f4").tobytes() + b"".join(q.tobytes() for q in small)).decode()
    target = Path(__file__).resolve().parents[2] / "app/src/frets/weights.ts"
    target.parent.mkdir(exist_ok=True)
    target.write_text(f"// Made by tools/frets/train.py. Eight scales, then the weights as signed bytes, in the order of network.ts.\nexport const WEIGHTS = \"{text}\";\n")


if __name__ == "__main__": main()
