// The instruments as data. The rest of the app asks these records, and never which instrument it is.
import {midi} from "../score/read.ts";
import type {PageScore} from "../score/types.ts";
import {english} from "../text/english.ts";
import type {TimedNote} from "../timeline/timeline.ts";

export type InstrumentId = "piano" | "guitar";
export type SoundId = "upright" | "clean" | "crunch";
/** The texts are in English, for t(). `row`: the name of the row of notes where there is none for each hand.
 * `sounds`: the first is the default. `lower`: how many semitones lower than written it sounds.
 * `hands`: a row for each, to choose from. `view`: what shows where the notes are. `strum`: the strings of a chord sound one after the other. */
export interface Instrument {
  id: InstrumentId;
  name: string;
  row: string;
  toggle: string;  // what the button does that shows and hides it
  icon: "piano" | "guitar";
  view: "keyboard" | "neck";
  sounds: SoundId[];
  lower: number;
  hands: boolean;
  pedal: boolean;
  strum: boolean;
}

export const INSTRUMENTS: Record<InstrumentId, Instrument> = {
  piano: {
    id: "piano", name: english("Piano"), row: english("Piano"), toggle: english("Show or hide the piano: notes, hands and keyboard (K)"),
    icon: "piano", view: "keyboard", sounds: ["upright"], lower: 0, hands: true, pedal: true, strum: false,
  },
  guitar: {
    id: "guitar", name: english("Electric guitar"), row: english("Guitar"), toggle: english("Show or hide the guitar: notes and neck (K)"),
    icon: "guitar", view: "neck", sounds: ["clean", "crunch"], lower: 12, hands: false, pedal: false, strum: true,
  },
};

/** What a note sounds like, as a MIDI number. The instrument may sound lower than written, a voice doesn't.
 * Under a clef with a small 8 below, a note has already been read as low as it sounds. */
export const sounding = (note: TimedNote, {lower}: Pick<Instrument, "lower">) =>
  midi(note) - (note.row.startsWith("V") && !note.lowered ? 0 : Math.max(0, lower + 12 * Math.min(0, note.clefOctave ?? 0)));

/** What the pages are most likely for: tablature tells of a guitar, unless there are staves for two hands. Nothing else proves anything. */
export const guess = (pages: Pick<PageScore, "parts" | "tab">[]): InstrumentId =>
  pages.some(page => page.tab) && !pages.some(page => page.parts.some(staves => staves > 1)) ? "guitar" : "piano";

/** `program`: its number in MIDI files, from 0. */
export const SOUNDS: Record<SoundId, {name: string; program: number}> = {
  upright: {name: english("Upright piano"), program: 0},
  clean: {name: english("Clean"), program: 27},
  crunch: {name: english("Crunch"), program: 29},
};
