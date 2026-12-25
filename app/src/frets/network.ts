// The small network that reads one sign on a string of tablature. tools/frets/train.py makes its weights and draws what it learns from.
import {WEIGHTS} from "./weights.ts";

export const HEIGHT = 24, WIDTH = 20;  // of the window it looks at, in pixels
export const MUTED = 10, NOTHING = 11, CLASSES = 12;  // the classes after the ten digits: an X, and no sign in the middle
const C1 = 16, C2 = 32, HIDDEN = 96, FLAT = C2 * 4 * 3;
const SIZES = [C1 * 25, C1, C2 * C1 * 9, C2, HIDDEN * FLAT, HIDDEN, CLASSES * HIDDEN, CLASSES];

const [W1, B1, W2, B2, W3, B3, W4, B4] = unpacked();

function unpacked(): Float32Array[] {
  const bytes = Uint8Array.from(atob(WEIGHTS), char => char.charCodeAt(0)), scales = new DataView(bytes.buffer);
  let from = 4 * SIZES.length;
  return SIZES.map((size, i) => {
    const scale = scales.getFloat32(4 * i, true), small = new Int8Array(bytes.buffer, from, size);
    from += size;
    return Float32Array.from(small, value => value * scale);
  });
}

/** Of `maps` pictures of `height` by `width`: what a square of weights finds at each place, below 0 as 0. */
function convolve(from: Float32Array, maps: number, height: number, width: number, size: number, weights: Float32Array, bias: Float32Array) {
  const h = height - size + 1, w = width - size + 1, to = new Float32Array(bias.length * h * w);
  let at = 0;
  for (let map = 0; map < bias.length; map++) {
    const first = map * maps * size * size;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sum = bias[map], weight = first;
      for (let m = 0; m < maps; m++) for (let dy = 0; dy < size; dy++) {
        const row = (m * height + y + dy) * width + x;
        for (let dx = 0; dx < size; dx++) sum += from[row + dx] * weights[weight++];
      }
      to[at++] = Math.max(0, sum);
    }
  }
  return to;
}

/** The largest of each four. */
function halve(from: Float32Array, maps: number, height: number, width: number) {
  const h = height / 2, w = width / 2, to = new Float32Array(maps * h * w);
  for (let map = 0; map < maps; map++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const at = (map * height + 2 * y) * width + 2 * x;
    to[(map * h + y) * w + x] = Math.max(from[at], from[at + 1], from[at + width], from[at + width + 1]);
  }
  return to;
}

function dense(from: Float32Array, weights: Float32Array, bias: Float32Array) {
  return bias.map((sum, to) => {
    for (let i = 0, weight = to * from.length; i < from.length; i++) sum += from[i] * weights[weight++];
    return sum;
  });
}

/** How likely each class is. `window`: HEIGHT rows of ink, from 0 to 1. */
export function classify(window: Float32Array): Float32Array {
  const first = halve(convolve(window.map(ink => ink - 0.3), 1, HEIGHT, WIDTH, 5, W1, B1), C1, HEIGHT - 4, WIDTH - 4);
  const second = halve(convolve(first, C1, 10, 8, 3, W2, B2), C2, 8, 6);
  const scores = dense(dense(second, W3, B3).map(sum => Math.max(0, sum)), W4, B4), best = Math.max(...scores);
  const likely = scores.map(score => Math.exp(score - best)), all = likely.reduce((sum, one) => sum + one, 0);
  return likely.map(one => one / all);
}
