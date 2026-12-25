// Finds the staves of tablature on a picture and straightens them. homr doesn't read them, but it sees their bar lines, and those are
// five of their wide spaces high.
import type {RawScan} from "../scanner/protocol.ts";

export const SPACE = 24, ABOVE = 4 * SPACE, ROWS = 13 * SPACE;  // rows of a straightened staff: from string to string, above the first one, and in all
const LEAST = 6, MOST = 9.5;  // how high its bar lines are, in spaces of a staff with notes
const APART = 3;  // spaces: bar lines whose tops are nearer belong to the same staff
const DARK = 0.55;  // the part of the paper's light that ink takes at least to count as black
const SHIFT = 30, BLOCK = 100;  // rows by which homr's edges can be wrong, and columns that are moved together
const BEND = 0.15;  // how much darker the strings have to be for each row that a part is moved against the one before
const FAINT = 0.08;  // how much more ink a string has at least than the paper beside it
const REACH = 8, EVERY = 30, AROUND = 45, SLACK = 3, THIN = 4;  // rows and columns when each string is followed by itself

/** `top` and `bottom` of its strings are fractions of the picture's height. `ink`: ROWS rows of `width` columns, from 0 to 1.
 * `strings`: the row of each string at each column, the thin one first. `bars`: the columns of the system's bar lines. */
export interface TabStaff {
  system: number;
  top: number;
  bottom: number;
  ink: Float32Array;
  width: number;
  strings: Float32Array[];
  bars: number[];
  xOf(column: number): number;  // as a fraction of the picture's width
}

type Picture = Pick<ImageData, "data" | "width" | "height">;
type BarLine = RawScan["barLines"][number];

const isHigh = ({unit}: RawScan["systems"][number], {top, bottom}: BarLine) => bottom - top > LEAST * unit && bottom - top < MOST * unit;

/** Whether the picture is worth a look. A single high bar line is an accident. */
export const mayHaveTab = ({systems, barLines}: RawScan) => systems.some((system, index) =>
  groups(barLines.filter(line => line.system === index && isHigh(system, line)), line => line.top, APART * system.unit).some(lines => lines.length > 1));

/** From the top of the page down. */
export function tabStaves(raw: RawScan, picture: Picture): TabStaff[] {
  const scale = picture.width / raw.width, inkAt = inkOf(picture);
  return raw.systems.flatMap((system, index) => {
    const mine = raw.barLines.filter(line => line.system === index), upper = (x: number) => between(system.edge.map(([[x, y]]) => [x, y]), x);
    const high = mine.filter(line => isHigh(system, line));
    const staves = groups(high, line => line.top - upper(line.x), APART * system.unit);
    const bars = groups(mine, line => line.x, 2 * system.unit).map(lines => middle(lines.map(({x}) => x)));
    return staves.flatMap(lines => straightened(lines, upper, [system.edge[0][0][0], system.edge.at(-1)![0][0]], bars, scale, inkAt, picture, index) ?? []);
  });
}

function straightened(lines: BarLine[], upper: (x: number) => number, [left, end]: [number, number], bars: number[], scale: number,
  inkAt: (x: number, y: number) => number, picture: Picture, system: number): TabStaff | null {
  const right = Math.max(end, ...bars.map(x => x + 4)), offset = trend(lines.map(({x, top}) => [x, top - upper(x)])), height = middle(lines.map(({top, bottom}) => bottom - top));
  const pixel = height / 5 / SPACE, width = Math.round((right - left) / pixel);  // of the scan, for one row or column
  const xAt = (column: number) => left + column * pixel, topAt = Float32Array.from({length: width}, (_, column) => upper(xAt(column)) + offset(xAt(column)));
  const sample = () => {
    const ink = new Float32Array(ROWS * width);
    for (let column = 0; column < width; column++) {
      for (let row = 0; row < ROWS; row++) ink[row * width + column] = inkAt(xAt(column) * scale, (topAt[column] + (row - ABOVE) * pixel) * scale);
    }
    return ink;
  };

  const moved = shifts(sample(), width);
  topAt.forEach((top, column) => { topAt[column] = top + between(moved, column) * pixel; });

  const ink = sample(), strings = followed(ink, width);
  if (!strings.every((rows, string) => isLine(ink, width, rows, strings[string + 1]))) return null;
  const middleRow = topAt[width >> 1];
  return {system, ink, width, strings, bars: bars.map(x => (x - left) / pixel), xOf: column => xAt(column) * scale / picture.width,
    top: middleRow * scale / picture.height, bottom: (middleRow + height) * scale / picture.height};
}

/** By how many rows the staff is lower than expected, for places along it. Each part alone could take another line for a string, so all are chosen together. */
function shifts(ink: Float32Array, width: number): [number, number][] {
  const blocks = Math.max(1, Math.round(width / BLOCK)), count = 2 * SHIFT + 1, froms: number[][] = [], middles: number[] = [];
  let best = Array<number>(count).fill(0);
  for (let block = 0; block < blocks; block++) {
    const from = Math.floor(width * block / blocks), to = Math.floor(width * (block + 1) / blocks), dark = darkness(ink, width, from, to), before = best;
    const came = before.map((_, shift) => before.reduce((good, sum, i) => sum - BEND * Math.abs(i - shift) > before[good] - BEND * Math.abs(good - shift) ? i : good, shift));
    best = came.map((from, shift) => {
      let sum = before[from] - BEND * Math.abs(from - shift);
      for (let string = 0; string < 6; string++) for (let near = -1; near <= 1; near++) sum += dark[ABOVE + string * SPACE + shift - SHIFT + near];
      return sum;
    });
    froms.push(came);
    middles.push((from + to) / 2);
  }
  let shift = best.indexOf(Math.max(...best));
  const moved: [number, number][] = [];
  for (let block = blocks - 1; block >= 0; block--) {
    moved.unshift([middles[block], shift - SHIFT]);
    shift = froms[block][shift];
  }
  return moved;
}

/** How dark each row is on average between two columns. */
function darkness(ink: Float32Array, width: number, from: number, to: number): Float32Array {
  return Float32Array.from({length: ROWS}, (_, row) => {
    let sum = 0;
    for (let column = from; column < to; column++) sum += ink[row * width + column];
    return sum / (to - from);
  });
}

/** The row of each string at each column. Where numbers hide a string, it isn't seen, or it seems to be at their feet: far from where the others are. */
function followed(ink: Float32Array, width: number): Float32Array[] {
  const places: number[] = [];
  for (let at = AROUND; at < width - EVERY / 2; at += EVERY) places.push(at);
  const away = Array.from({length: 6}, (_, string) => places.map(at => awayAt(ink, width, ABOVE + string * SPACE, at)));
  const together = places.map((_, i) => away.flatMap(own => own[i] ?? [])).map(seen => seen.length ? middle(seen) : 0);
  return away.map((own, string) => {
    const found = own.flatMap((row, i): [number, number][] => row !== null && Math.abs(row - together[i]) <= SLACK ? [[places[i], row]] : []);
    const steady = found.map(([at], i): [number, number] => [at, middle(found.slice(Math.max(0, i - 2), i + 3).map(([, row]) => row))]);
    return Float32Array.from({length: width}, (_, column) => ABOVE + string * SPACE + (steady.length ? between(steady, column) : 0));
  });
}

/** How many rows below the expected one the darkest is around a column, or null if none is a line. */
function awayAt(ink: Float32Array, width: number, expected: number, at: number): number | null {
  const from = Math.max(0, at - AROUND), to = Math.min(width, at + AROUND);
  const dark = Array.from({length: 2 * REACH + 1}, (_, i) => {
    let count = 0;
    for (let column = from; column < to; column++) {
      const here = (expected - REACH + i) * width + column;
      if (ink[here] > Math.max(ink[here - THIN * width], ink[here + THIN * width]) + FAINT) count++;  // a thin line, not the strokes of a number
    }
    return count / (to - from);
  });
  const best = dark.map((share, i) => share + ((dark[i - 1] ?? 0) + (dark[i + 1] ?? 0)) / 2 - 0.02 * Math.abs(i - REACH)), row = best.indexOf(Math.max(...best));
  return dark[row] > 0.35 ? row - REACH : null;
}

/** Whether there is a line along these rows, darker than the middle to the next one. */
function isLine(ink: Float32Array, width: number, rows: Float32Array, next: Float32Array = rows.map(row => row + SPACE)): boolean {
  let dark = 0;
  rows.forEach((row, column) => {
    const at = Math.round(row), half = Math.round((row + next[column]) / 2);
    if (Math.max(ink[(at - 1) * width + column], ink[at * width + column], ink[(at + 1) * width + column]) > ink[half * width + column] + FAINT) dark++;
  });
  return dark > width / 2;
}

/** Ink at a point of the picture, from 0 to 1. The paper's own light is taken away, as a photo is darker in places. */
function inkOf({data, width, height}: Picture): (x: number, y: number) => number {
  const CELL = 32, across = Math.ceil(width / CELL), down = Math.ceil(height / CELL), paper = new Float32Array(across * down);
  const light = (x: number, y: number) => { const at = 4 * (y * width + x); return 0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2]; };
  for (let y = 0; y < height; y += 3) for (let x = 0; x < width; x += 3) {
    const cell = Math.floor(y / CELL) * across + Math.floor(x / CELL);
    paper[cell] = Math.max(paper[cell], light(x, y));
  }
  const within = (value: number, most: number) => Math.min(Math.max(value, 0), most);
  const blend = (get: (x: number, y: number) => number, x: number, y: number, right: number, bottom: number) => {
    const x0 = within(Math.floor(x), right), y0 = within(Math.floor(y), bottom), x1 = Math.min(x0 + 1, right), y1 = Math.min(y0 + 1, bottom);
    const dx = within(x - x0, 1), dy = within(y - y0, 1);
    return (get(x0, y0) * (1 - dx) + get(x1, y0) * dx) * (1 - dy) + (get(x0, y1) * (1 - dx) + get(x1, y1) * dx) * dy;
  };
  const cellAt = (x: number, y: number) => paper[y * across + x];
  return (x, y) => {
    const white = blend(cellAt, x / CELL - 0.5, y / CELL - 0.5, across - 1, down - 1) || 1;
    return within((1 - blend(light, x, y, width - 1, height - 1) / white) / DARK, 1);
  };
}

/** Sorted by `place`, and together where one follows the other within `apart`. */
function groups<T>(all: T[], place: (one: T) => number, apart: number): T[][] {
  const found: T[][] = [];
  for (const one of all.toSorted((a, b) => place(a) - place(b))) {
    const last = found.at(-1);
    if (last && place(one) - place(last.at(-1)!) < apart) last.push(one);
    else found.push([one]);
  }
  return found;
}

const middle = (numbers: number[]) => numbers.toSorted((a, b) => a - b)[numbers.length >> 1];

/** The height at `x` of the line through points in order, level beyond both ends. */
function between(points: [number, number][], x: number): number {
  const next = points.findIndex(([at]) => at >= x);
  if (next <= 0) return points.at(next)![1];
  const [[x0, y0], [x1, y1]] = [points[next - 1], points[next]];
  return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
}

/** The straight line that fits points best; level through one, or through points that stand close together. */
function trend(points: [number, number][]): (x: number) => number {
  const mean = (at: 0 | 1) => points.reduce((sum, point) => sum + point[at], 0) / points.length, [x0, y0] = [mean(0), mean(1)];
  const spread = points.reduce((sum, [x]) => sum + (x - x0) ** 2, 0), slope = spread > 100 ? points.reduce((sum, [x, y]) => sum + (x - x0) * (y - y0), 0) / spread : 0;
  return x => y0 + slope * (x - x0);
}
