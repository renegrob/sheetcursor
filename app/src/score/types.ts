// The notes of one page, as read from its MusicXML. Times are in ticks, places are fractions of the picture's width or height.
export const TICKS = 10080;  // per quarter note

export type Row = "R" | "L" | `V${number}`;  // V1 is the first voice

export interface Note {
  id: number;
  source: number;  // which <note> of the scan it is, from 0. It stays when the app reads the scan better
  bar: number;
  at: number;  // from the start of the bar
  length: number;
  part: number;  // index in PageScore.parts
  staff: number;  // within the part, from 1
  voice: number;  // each has its own time; the staves of a part can use the same numbers
  step: "C" | "D" | "E" | "F" | "G" | "A" | "B";
  alter: number;
  octave: number;
  tieStart: boolean;
  tieStop: boolean;
  // Only on grace notes: `at` of the note it leads to. At the end of a bar, both are the bar's length, the next one's start.
  graceTo?: number;
  x: number | null;
  // What the user has set: the hand that plays it, whatever its staff, and the string of the neck, 0 is the thickest.
  hand?: "R" | "L";
  string?: number;
  unsure?: true;  // it is often read wrong where it stands
  muted?: true;  // an X in tablature: struck, but without a pitch. Its own is that of the open string
}

/** `guessed`: it isn't printed, homr took it from the lengths of the bars. */
export interface Meter { beats: number; beatType: number; guessed?: true }

/** `at`, `part` and `staff` as in a note. `octave`: how many octaves higher (or lower, below 0) it sounds than written. */
export interface Clef { at: number; part: number; staff: number; sign: "G" | "F" | "C"; line: number; octave: number }

/** `at`, `part`, `staff` and `x` as in a note. */
export interface Rest { bar: number; at: number; part: number; staff: number; x: number | null }

export interface Bar {
  source: number;  // which <measure> of its part in the scan it is, from 0
  length: number;  // 0 where nothing is written: joinPages() takes the time signature in force
  ends: {part: number; staff: number; voice: number; end: number}[];  // of the voices that have something in it
  meter: Meter | null;  // only where it is printed or guessed
  repeatStart: boolean;
  repeatEnd: number;  // times to play, 0 = no repeat
  endings: number[];
  key: number | null;  // sharps, or flats below 0; only where it is printed
  clefs: Clef[];  // only where they are printed
  right?: true;  // the user says so, whatever its length
}

/** `parts`: how many staves each part has. Only the whole piece tells which hand or voice a part is. `tab`: there is tablature.
 * `lines`: from this part on, each is a line of tablature with a rhythm of its own. `rests`: the printed ones. */
export interface PageScore { bars: Bar[]; notes: Note[]; pedal: {bar: number; at: number; down: boolean}[]; parts: number[]; tab?: true; lines?: number; rests?: Rest[] }

/** n+1 bar lines for the n bars of a system. `lines`: where its tablature is, for each line of the page that has a part, or null where it is missing. */
export interface Layout {
  width: number;
  height: number;
  systems: {top: number; bottom: number; bars: number[]; staves?: {top: number; bottom: number}[]; lines?: ({top: number; bottom: number} | null)[]}[];  // `staves`: from the top, if known. They can overlap
  steps?: Record<number, number>[];  // for each bar: where the notes that start at a time stand, if known better than from the XML
  tab?: true;  // the picture has tablature that isn't in the XML
  strings?: {bar: number; x: number; string: number; fret: number}[];  // where tablature says that the notes above it are played; 0 is the thickest string
  far?: {bar: number; at: number; part: number; staff: number; low: boolean}[];  // steps with a head that has more than five ledger lines, below or above the staff
}

export class ScoreError extends Error {
  override name = "ScoreError";
  /** `text` is marked with english(), and shown to people through t() with the values. */
  constructor(readonly text: string, readonly values: Record<string, number> = {}) { super(text); }
}
