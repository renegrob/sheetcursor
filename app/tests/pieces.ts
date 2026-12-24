// Music for the unit tests: the built-in example, and made-up pages with times in quarter notes.
import {commands} from "vitest/browser";
import {readPage} from "../src/score/read.ts";
import {TICKS, type Bar, type Note, type PageScore, type Row} from "../src/score/types.ts";

/** Für Elise. What the app ships in public/ can't be imported, only read. */
export async function elisePage() {
  const file = (name: string) => commands.readFile(`public/pieces/fuer-elise/${name}`);
  return readPage(await file("page-1.musicxml"), JSON.parse(await file("page-1.layout.json")));
}

export const bar = (quarters = 4, more: Partial<Bar> = {}): Bar =>
  ({length: quarters * TICKS, ends: [], meter: null, repeatStart: false, repeatEnd: 0, endings: [], key: null, clefs: [], ...more});

/** `pitch` is like "C4". `row` is what page() makes of its part and staff. */
export const note = (bar: number, at: number, length: number, pitch = "C4", row: Row = "R", more: Partial<Note> = {}): Note & {row: Row} =>
  ({id: 0, bar, at: at * TICKS, length: length * TICKS, row, part: Number(row.slice(1)), staff: row === "L" ? 2 : 1, step: pitch[0] as Note["step"],
    alter: 0, octave: Number(pitch.slice(1)), tieStart: false, tieStop: false, x: 0.5, ...more});

/** `parts`: the staves of each part; without it a piano and two voices. */
export const page = (bars: Bar[], notes: Note[] = [], pedal: PageScore["pedal"] = [], parts = [2, 1, 1]): PageScore =>
  ({bars, notes, pedal, parts});
