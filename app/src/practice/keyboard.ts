// The keys of the drawn piano.
import {midi} from "../score/read.ts";
import type {Pitch} from "../text/names.ts";

export interface Key { midi: number; black: boolean; left: number; width: number }  // left and width: fractions of the keyboard

const BLACK = [1, 3, 6, 8, 10];
const BLACK_WIDTH = 0.64;  // of a white key

/** Whole octaves from C to C that have all the notes. */
export function keysFor(notes: Pitch[]): Key[] {
  if (!notes.length) return [];
  const played = notes.map(midi);
  const first = Math.floor(Math.min(...played) / 12) * 12, last = Math.ceil((Math.max(...played) + 1) / 12) * 12;
  const width = 1 / ((last - first) / 12 * 7 + 1);
  let whites = 0;
  return Array.from({length: last - first + 1}, (_, i) => {
    const black = BLACK.includes(i % 12);
    return black ?
      {midi: first + i, black, left: (whites - BLACK_WIDTH / 2) * width, width: BLACK_WIDTH * width} :
      {midi: first + i, black, left: whites++ * width, width};
  });
}
