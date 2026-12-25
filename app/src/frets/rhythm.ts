// How long the numbers of a tab staff last: from the stems, beams, dots and rests that are printed with them.
import {TICKS} from "../score/types.ts";
import {columnsOf, type Fret} from "./numbers.ts";
import {SPACE, type TabStaff} from "./staves.ts";

const DARK = 0.45, THIN = 0.28;  // from this much ink a pixel counts, and one of a thin stem, which blur makes pale
const NEAR = 7;  // columns that a stem can be beside the middle of its number
const STEM = {near: [14, 26], far: [31, 44]}, BEAMS = [14, 66];  // rows away from the outer string
const SHORTEST = TICKS / 16;

/** `at` and `length` in ticks from the start of the bar. `tied`: it isn't struck again. */
export interface TabNote { frets: Fret[]; at: number; length: number; tied: boolean }
/** `fits`: the lengths fill the bar. `rests`: with the column where they stand, if it does. */
export interface TabBar { notes: TabNote[]; rests: TabRest[]; fits: boolean }
export interface TabRest { x: number; at: number; length: number }

/** One way to read a sign: how long it then lasts, null if it isn't one, and how far that is from what is seen. */
interface Reading { length: number | null; cost: number }
interface Sign { x: number; frets?: Fret[]; readings: Reading[] }
type Away = (x: number, away: number) => number;  // the ink so many rows above or below the outer string

/** `edges`: where the bars start and the last one ends, as fractions of the picture's width. `lengths`: how long each should be, in ticks.
 * `stems`: how many of the `chords` have one. Without them, the lengths mean nothing. */
export function rhythmOf(staff: TabStaff, frets: Fret[], edges: number[], lengths: number[]): {bars: TabBar[]; stems: number; chords: number} {
  const chords = columnsOf(frets, ({x}) => x), {ink, width, strings} = staff;
  const above: Away = (x, away) => ink[(Math.round(strings[0][x]) - away) * width + x] ?? 0, below: Away = (x, away) => ink[(Math.round(strings[5][x]) + away) * width + x] ?? 0;
  const [upper, lower] = [above, below].map(away => chords.map(chord => stemAt(away, middleOf(chord), width))), up = count(upper) >= count(lower);
  const stems = up ? upper : lower, away = up ? above : below;
  const struck = chords.map((chord, i): Sign => {
    const stem = stems[i], x = middleOf(chord);
    if (!stem) return {x, frets: chord, readings: [{length: 4 * TICKS, cost: 0}, {length: 2 * TICKS, cost: 1}, {length: 3 * TICKS, cost: 1}, {length: null, cost: 2}]};
    const plain = stem.half ? 2 * TICKS : TICKS / 2 ** beamsAt(away, stem.x), dotted = isDotted(staff, away, stem.x, chord);
    return {x, frets: chord, readings: [{length: dotted ? plain * 1.5 : plain, cost: 0}, {length: dotted ? plain : plain * 1.5, cost: 3}]};
  });
  const signs = [...struck, ...restsOn(staff, chords)].sort((a, b) => a.x - b.x), start = staff.xOf(0), one = staff.xOf(1) - start;
  let before: TabNote | undefined;
  const bars = lengths.map((length, bar) => {
    const [from, to] = [edges[bar], edges[bar + 1]].map(x => (x - start) / one);
    const found = barOf(staff, signs.filter(({x}) => x >= from && x < to), length, before), last = found.notes.at(-1);
    before = last && {...last, at: last.at - length};
    return found;
  });
  return {bars, stems: count(stems), chords: chords.length};
}

const count = (all: unknown[]) => all.filter(Boolean).length;
const middleOf = (chord: Fret[]) => chord.reduce((sum, {x}) => sum + x, 0) / chord.length;

/** What part of the rows from `from` to `to` is dark at a column, or beside it. */
function share(away: Away, x: number, [from, to]: number[]): number {
  let dark = 0;
  for (let row = from; row <= to; row++) if (Math.max(away(x - 1, row), away(x, row), away(x + 1, row)) > THIN) dark++;
  return dark / (to - from + 1);
}

/** `half`: only the outer part of the stem is there. */
function stemAt(away: Away, middle: number, width: number): {x: number; half: boolean} | null {
  let best = 0, x = 0;
  for (let column = Math.max(1, Math.round(middle) - NEAR); column <= Math.min(width - 2, middle + NEAR); column++) {
    const seen = share(away, column, STEM.far) + share(away, column, STEM.near) / 2 - Math.abs(column - middle) / 100;
    if (seen > best) [best, x] = [seen, column];
  }
  return share(away, x, STEM.far) > 0.8 ? {x, half: share(away, x, STEM.near) < 0.5} : null;
}

/** How many beams or flags the stem has, on the side where there are more. What is beyond the stem's end belongs to something else. */
function beamsAt(away: Away, x: number): number {
  let end = STEM.near[1];
  while (end < BEAMS[1] && [1, 2].some(more => [-1, 0, 1].some(side => away(x + side, end + more) > THIN))) end++;
  return Math.max(...[-7, 3].map(side => {
    let beams = 0, on = false, turn = 0;  // turn: the darkest in a beam, or the lightest since the last one
    for (let row = BEAMS[0]; row <= end; row++) {
      const [, ink] = Array.from({length: 5}, (_, column) => away(x + side + column, row)).sort((a, b) => a - b);  // one column may be lighter
      if (on ? ink < DARK || ink < 0.65 * turn : ink > DARK && ink > 1.4 * turn) {  // in a blurred picture it isn't white between two beams
        on = !on;
        turn = ink;
        if (on) beams++;
      } else turn = on ? Math.max(turn, ink) : Math.min(turn, ink);
    }
    return Math.min(beams, 3);
  }));
}

/** A dot stands beside the stem's inner end, or beside the number. */
function isDotted({ink, width, strings}: TabStaff, away: Away, stem: number, chord: Fret[]): boolean {
  if (hasSpot(17, 24, (column, row) => away(stem + 3 + column, 3 + row))) return true;
  return chord.some(({string, fret, x}) => {
    const right = Math.round(x) + (typeof fret === "number" && fret > 9 ? 10 : 5), top = Math.round(strings[string - 1][Math.min(right, width - 1)]) - 17;
    return hasSpot(18, 15, (column, row) => ink[(top + row) * width + right + column] ?? 0);
  });
}

/** Whether there is a small round spot that doesn't touch the edge. */
function hasSpot(width: number, height: number, inkAt: (column: number, row: number) => number): boolean {
  const open = new Set<number>();
  for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) if (inkAt(column, row) > DARK) open.add(row * width + column);
  while (open.size) {
    const [first] = open, spot = [first];
    open.delete(first);
    for (const at of spot) for (const next of [at - width, at + width, ...(at % width ? [at - 1] : []), ...(at % width < width - 1 ? [at + 1] : [])]) {
      if (open.delete(next)) spot.push(next);
    }
    const columns = spot.map(at => at % width), rows = spot.map(at => Math.floor(at / width));
    const [left, right, top, bottom] = [Math.min(...columns), Math.max(...columns), Math.min(...rows), Math.max(...rows)], w = right - left + 1, h = bottom - top + 1;
    if (left > 0 && top > 0 && right < width - 1 && bottom < height - 1 && w >= 3 && w <= 8 && h >= 3 && h <= 8 && Math.abs(w - h) <= 2 && spot.length > 0.6 * w * h) return true;
  }
  return false;
}

/** Rests stand on the inner strings, where no number is, and no repeat sign. Whether a tall one is short or long only the bar tells. */
function restsOn(staff: TabStaff, chords: Fret[][]): Sign[] {
  const {ink, width, strings, bars} = staff;
  /** The dark rows of a column between a string and the next one. */
  const darkIn = (x: number, string: number) => {
    const first = Math.round(strings[string][x]) + 3, last = Math.round(strings[string + 1][x]) - 3;
    return Array.from({length: Math.max(0, last - first + 1)}, (_, i) => first + i).filter(row => ink[row * width + x] > DARK);
  };
  const lines = Array.from({length: width}, (_, x) => x).filter(x => [0, 1, 2, 3, 4].every(string => darkIn(x, string).length > 0.7 * (strings[string + 1][x] - strings[string][x] - 6)));
  const taken = [...chords.map(chord => [middleOf(chord), 14]), ...bars.map(x => [x, 8]), ...lines.map(x => [x, 4])], signs: Sign[] = [];
  let from = -1, top = 0, bottom = 0;
  for (let x = Math.round(3.6 * SPACE); x < width - 8; x++) {
    const inner = taken.some(([at, around]) => Math.abs(at - x) < around) ? [[], [], []] : [1, 2, 3].map(string => darkIn(x, string));
    const rows = inner[0].length && !inner[1].length && inner[2].length ? [] : inner.flat();  // the two dots of a repeat sign
    if (rows.length >= 5) {
      if (from < 0) [from, top, bottom] = [x, rows[0], rows.at(-1)!];
      [top, bottom] = [Math.min(top, rows[0]), Math.max(bottom, rows.at(-1)!)];
    } else if (from >= 0) {
      const wide = x - from, high = bottom - top;
      if (wide >= 4 && wide <= 26 && !(high < 16 && isCurve(staff, chords, (from + x) / 2))) signs.push({x: (from + x) / 2, readings: restReadings(wide, high)});
      from = -1;
    }
  }
  return signs;
}

function restReadings(wide: number, high: number): Reading[] {
  const lengths = high < 16 && wide > 10 ? [2, 4, 3] : high > 38 ? [1, 0.25, 1.5, 0.125] : [0.5, 0.25, 0.75, 1];
  return [...lengths.map((length, i) => ({length: length * TICKS, cost: i ? 0.5 + i / 2 : 0})), {length: null, cost: 2.5}];
}

/** Reads the signs of a bar so that they fill it, if there is just one best way. `before`: the last chord of the bar before, seen from this one. */
function barOf(staff: TabStaff, signs: Sign[], length: number, before?: TabNote): TabBar {
  if (!signs.some(({frets}) => frets)) return {notes: [], rests: [], fits: true};
  let ways = new Map([[0, {cost: 0, count: 1, picked: [] as Reading[]}]]);  // by the time that is filled
  for (const {readings} of signs) {
    const next: typeof ways = new Map();
    for (const [at, way] of ways) for (const reading of readings) {
      const end = at + (reading.length ?? 0), cost = way.cost + reading.cost, known = next.get(end);
      if (end > length || end % SHORTEST) continue;
      if (!known || cost < known.cost) next.set(end, {cost, count: way.count, picked: [...way.picked, reading]});
      else if (cost === known.cost) known.count += way.count;
    }
    ways = next;
  }
  const full = ways.get(length), fits = full !== undefined && full.count === 1 && full.cost < 6;
  const picked = fits ? full.picked : signs.map(({readings: [first]}) => first);
  const notes: TabNote[] = [], rests: TabRest[] = [];
  let at = 0;
  signs.forEach(({x, frets}, i) => {
    const {length} = picked[i];
    if (length === null) return;
    if (frets) notes.push({frets, at, length, tied: isTied(staff, notes.at(-1) ?? before, frets, at)});
    else if (fits) rests.push({x, at, length});
    at += length;
  });
  return {notes, rests, fits};
}

/** Whether what is here ties the chords beside it. */
function isCurve(staff: TabStaff, chords: Fret[][], x: number): boolean {
  const after = chords.findIndex(chord => middleOf(chord) > x);
  return after > 0 && tieBetween(staff, chords[after - 1], chords[after]);
}

const isTied = (staff: TabStaff, before: TabNote | undefined, frets: Fret[], at: number) =>
  before !== undefined && before.at + before.length === at && tieBetween(staff, before.frets, frets);

/** The same numbers again, with a curve between them. */
function tieBetween({ink, width, strings}: TabStaff, before: Fret[], frets: Fret[]): boolean {
  const names = (all: Fret[]) => all.map(({string, fret}) => `${string} ${fret}`).join();
  if (names(before) !== names(frets)) return false;
  return frets.some(({string, fret, x}, i) => {
    const from = before[i].x, number = Math.max((x - from) / 4, typeof fret === "number" && fret > 9 ? 16 : 9);
    return [1, -1].some(side => {
      let curved = 0, all = 0;
      for (let column = Math.round(from + number); column <= x - number; column++, all++) {
        for (let away = 4; away < 14; away++) if (ink[(Math.round(strings[string - 1][column]) + side * away) * width + column] > DARK) { curved++; break; }
      }
      return all > 0 && curved > 0.8 * all;
    });
  });
}
