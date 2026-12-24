// Judges a picture of a page before it is read: is it sharp, large and bright enough?

export type Verdict = "good" | "small" | "unsure" | "patchy" | "blurred" | "dark" | "empty";

export interface Sharpness {
  width: number;
  print: number;  // how many tiles have print in them
  detail: number;  // how many separate edges fit across the page, so it falls with blur and with too few pixels alike
  weak: number;  // the same for the worst tenth of the tiles
  contrast: number;  // between paper and ink
  light: number;  // of the paper, up to 255
}

const LIMIT = {blurred: 330, unsure: 450, patchy: 280, dark: 80, pale: 45};
const NARROW = 800;  // pixels: a page reduced to fewer keeps sharp edges, but its notes are tiny

/** Counts of the values 0 to 255. */
class Counts {
  #counts = new Uint32Array(256);
  #size = 0;

  add(value: number) {
    this.#counts[value]++;
    this.#size++;
  }

  /** The value that this share of all values lies below. */
  at(share: number): number {
    const place = Math.min(this.#size - 1, Math.floor(share * this.#size));
    let value = 0;
    for (let below = this.#counts[0]; below <= place; below += this.#counts[value]) value++;
    return value;
  }
}

const at = (values: number[], share: number) =>
  values.length ? values.toSorted((a, b) => a - b)[Math.min(values.length - 1, Math.floor(share * values.length))] : 0;

/** Looks at small tiles. The grain of the emptiest ones is taken off, or it would pass for sharpness. */
export function measure(grey: Uint8Array, width: number, height: number): Sharpness {
  const side = Math.max(24, Math.round(width / 28));
  const printed: {edge: number; contrast: number}[] = [], light: number[] = [], grain: number[] = [];
  for (let top = 1; top + side < height; top += side) for (let left = 1; left + side < width; left += side) {
    const values = new Counts(), edges = new Counts();
    for (let y = top; y < top + side; y++) for (let x = left; x < left + side; x++) {
      const i = y * width + x, value = grey[i];
      values.add(value);
      edges.add(Math.max(Math.abs(value - grey[i - 1]), Math.abs(value - grey[i - width])));
    }
    const paper = values.at(0.9), contrast = paper - values.at(0.02);
    light.push(paper);
    grain.push(edges.at(0.5));
    if (contrast > 0.2 * paper) printed.push({edge: edges.at(0.985), contrast});
  }
  const noise = 2.6 * at(grain, 0.1), sharp = printed.map(({edge, contrast}) => Math.max(0, edge - noise) / contrast);
  return {
    width, print: printed.length, light: at(light, 0.5), contrast: at(printed.map(tile => tile.contrast), 0.5),
    detail: Math.round(at(sharp, 0.5) * width), weak: Math.round(at(sharp, 0.1) * width),
  };
}

/** small: sharp, but with few pixels. unsure: a bit soft. patchy: blurred in places. */
export function judge({width, print, detail, weak, contrast, light}: Sharpness): Verdict {
  if (light < LIMIT.dark) return "dark";
  if (print < 4) return "empty";
  if (contrast < LIMIT.pale) return "dark";
  if (detail < LIMIT.unsure && detail > 0.5 * width) return "small";
  if (detail < LIMIT.blurred) return "blurred";
  if (weak < LIMIT.patchy) return "patchy";
  if (detail < LIMIT.unsure) return "unsure";
  return width < NARROW ? "small" : "good";
}
