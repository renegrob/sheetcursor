// How a key of the keyboard is written as a note.
import {midi} from "../score/read.ts";
import type {Note} from "../score/types.ts";

export type Pitch = Pick<Note, "step" | "alter" | "octave">;
export const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;

/** A natural note without a sign, and any other with a sharp, or a flat where the key has flats. */
export function spelled(pitch: number, fifths: number): Pitch {
  const alters = [0, fifths < 0 ? -1 : 1];
  return alters.flatMap(alter => LETTERS.map((step): Pitch => ({step, alter, octave: Math.floor(pitch / 12) - 1}))).find(note => midi(note) === pitch)!;
}
