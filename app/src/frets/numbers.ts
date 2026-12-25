// The numbers and X on the strings of a straightened tab staff.
import {classify, HEIGHT, MUTED, NOTHING, WIDTH} from "./network.ts";
import {SPACE, type TabStaff} from "./staves.ts";

const CLEF = 3.6 * SPACE;  // columns at the beginning, where "TAB" stands
const LIKELY = 0.55;  // the least for a sign
const NARROW = 6, WIDE = 20;  // columns: signs are at least so far apart, and the two digits of a number at most
const AT_BAR = 7;  // columns around a line across all strings where no number stands

/** `string`: 1 is the thin one. `x`: the column. `sure`: from 0 to 1. */
export interface Fret { string: number; fret: number | "X"; x: number; sure: number }

interface Sign { x: number; kind: number; sure: number }

/** From left to right, and those of a chord from the thin string on. */
export function fretsOn(staff: TabStaff): Fret[] {
  const lines = linesAcross(staff), all = staff.strings.flatMap((_, string) => numbersOf(signsOn(staff, string, lines), string + 1));
  return columnsOf(all, fret => fret.x).flatMap(chord => chord.sort((a, b) => a.string - b.string));
}

/** What stands above each other, from left to right. */
export function columnsOf<T>(all: T[], place: (one: T) => number, apart = 9): T[][] {
  const columns: T[][] = [];
  for (const one of all.toSorted((a, b) => place(a) - place(b))) {
    const last = columns.at(-1);
    if (last && place(one) - place(last[0]) < apart) last.push(one);
    else columns.push([one]);
  }
  return columns;
}

/** For each column whether a bar line or repeat sign is near: ink from the first string to the last. Between the numbers of a chord there is paper. */
function linesAcross({ink, width, strings}: TabStaff): boolean[] {
  const across = Array.from({length: width}, (_, x) => {
    const from = Math.round(strings[0][x]), to = Math.round(strings[5][x]);
    let dark = 0;
    for (let row = from; row <= to; row++) if (Math.max(ink[row * width + x - 1], ink[row * width + x], ink[row * width + x + 1]) > 0.4) dark++;
    return dark > 0.93 * (to - from);
  });
  return across.map((_, x) => across.slice(Math.max(0, x - AT_BAR), x + AT_BAR + 1).includes(true));
}

function signsOn(staff: TabStaff, string: number, lines: boolean[]): Sign[] {
  const {ink, width, strings} = staff, half = WIDTH / 2, rows = strings[string], scores = new Map<number, Float32Array>();
  for (let x = Math.round(CLEF); x < width - half; x++) {
    if (lines[x] || !bothSides(staff, rows, x)) continue;
    const window = new Float32Array(HEIGHT * WIDTH);
    for (let dx = 0; dx < WIDTH; dx++) {
      const column = x - half + dx, top = rows[column] - HEIGHT / 2, whole = Math.floor(top), part = top - whole;
      for (let dy = 0; dy < HEIGHT; dy++) {
        const at = (whole + dy) * width + column;
        window[dy * WIDTH + dx] = ink[at] * (1 - part) + ink[at + width] * part;
      }
    }
    scores.set(x, classify(window));
  }
  // a sign is seen from several columns, a chance likeness only from one
  const signs = [...scores].map(([x, own]): Sign => {
    const near = [scores.get(x - 1), own, scores.get(x + 1)], mean = own.map((_, kind) => near.reduce((sum, one) => sum + (one?.[kind] ?? 0), 0) / 3).slice(0, NOTHING);
    const sure = Math.max(...mean);
    return {x, kind: mean.indexOf(sure), sure};
  }).filter(({sure}) => sure > LIKELY).sort((a, b) => b.sure - a.sure);
  const kept: Sign[] = [];
  for (const sign of signs) if (kept.every(({x}) => Math.abs(x - sign.x) > NARROW)) kept.push(sign);
  return kept.sort((a, b) => a.x - b.x);
}

/** Whether there is ink above and below the string, as with every number and with none of the dashes between them. */
function bothSides({ink, width}: TabStaff, rows: Float32Array, x: number): boolean {
  const middle = Math.round(rows[x]), dark = (row: number) => {
    for (let column = x - 4; column <= x + 4; column++) if (ink[row * width + column] > 0.4) return true;
    return false;
  };
  let above = 0, below = 0;
  for (let away = 3; away < 10; away++) {
    if (dark(middle - away)) above++;
    if (dark(middle + away)) below++;
  }
  return above >= 4 && below >= 4;
}

/** A 1 or 2 and the digit right after it are one number, up to the last fret of any neck. */
function numbersOf(signs: Sign[], string: number): Fret[] {
  const found: Fret[] = [];
  for (let i = 0; i < signs.length; i++) {
    const {x, kind, sure} = signs[i], next = signs[i + 1];
    if ((kind === 1 || kind === 2 && next?.kind <= 4) && next && next.kind < MUTED && next.x - x <= WIDE) {
      found.push({string, fret: 10 * kind + next.kind, x: (x + next.x) / 2, sure: Math.min(sure, next.sure)});
      i++;
    } else found.push({string, fret: kind === MUTED ? "X" : kind, x, sure});
  }
  return found;
}
