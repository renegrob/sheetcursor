// The notes of one page, as read from its MusicXML. Times are in ticks, places are fractions of the picture's width or height.
export const TICKS = 10080;  // per quarter note

export type Row = "R" | "L" | `V${number}`;  // V1 is the first voice

export interface Note {
  id: number;
  bar: number;
  at: number;  // from the start of the bar
  length: number;
  row: Row;
  staff: number;
  step: "C" | "D" | "E" | "F" | "G" | "A" | "B";
  alter: number;
  octave: number;
  tieStart: boolean;
  tieStop: boolean;
  // Only on grace notes: `at` of the note it leads to. At the end of a bar, both are the bar's length, the next one's start.
  graceTo?: number;
  x: number | null;
}

export interface Meter { beats: number; beatType: number }

export interface Bar {
  length: number;
  meter: Meter | null;  // only where it is printed
  repeatStart: boolean;
  repeatEnd: number;  // times to play, 0 = no repeat
  endings: number[];
}

export interface PageScore { bars: Bar[]; notes: Note[]; pedal: {bar: number; at: number; down: boolean}[] }

/** n+1 bar lines for the n bars of a system. */
export interface Layout { width: number; height: number; systems: {top: number; bottom: number; bars: number[]}[] }

export class ScoreError extends Error {
  override name = "ScoreError";
  /** `text` is marked with english(), and shown to people through t() with the values. */
  constructor(readonly text: string, readonly values: Record<string, number> = {}) { super(text); }
}
