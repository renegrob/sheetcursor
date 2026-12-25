// The keys of the drawn piano.
import {midi} from "../score/read.ts";
import type {Pitch} from "../text/names.ts";

export interface Key { midi: number; black: boolean; left: number; width: number }  // left and width: fractions of the keyboard

const BLACK = [1, 3, 6, 8, 10];
const BLACK_WIDTH = 0.64;  // of a white key

/** Whole octaves from C to C that have all the notes, with `more` on each side. */
export function keysFor(notes: Pitch[], more = 0): Key[] {
  if (!notes.length) return [];
  const played = notes.map(midi);
  const lowest = Math.floor(Math.min(...played) / 12) * 12, highest = Math.ceil((Math.max(...played) + 1) / 12) * 12;
  const first = Math.max(lowest - 12 * more, Math.min(lowest, 12)), last = Math.min(highest + 12 * more, Math.max(highest, 108));
  const width = 1 / ((last - first) / 12 * 7 + 1);
  let whites = 0;
  return Array.from({length: last - first + 1}, (_, i) => {
    const black = BLACK.includes(i % 12);
    return black ?
      {midi: first + i, black, left: (whites - BLACK_WIDTH / 2) * width, width: BLACK_WIDTH * width} :
      {midi: first + i, black, left: whites++ * width, width};
  });
}
