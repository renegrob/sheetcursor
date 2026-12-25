// The instruments as data. The rest of the app asks these records, and never which instrument it is.
import type {PageScore} from "../score/types.ts";

export type InstrumentId = "piano" | "guitar";
export type SoundId = "upright" | "clean" | "crunch";
/** `sounds`: the first is the default. `lower`: how many semitones lower than written it sounds. `hands`: a row for each, to choose from. */
export interface Instrument { id: InstrumentId; sounds: readonly SoundId[]; lower: number; hands: boolean; pedal: boolean }

export const INSTRUMENTS: Record<InstrumentId, Instrument> = {
  piano: {id: "piano", sounds: ["upright"], lower: 0, hands: true, pedal: true},
  guitar: {id: "guitar", sounds: ["clean", "crunch"], lower: 12, hands: false, pedal: false},
};

/** What the pages are most likely for: tablature tells of a guitar, unless there are staves for two hands. Nothing else proves anything. */
export const guess = (pages: Pick<PageScore, "parts" | "tab">[]): InstrumentId =>
  pages.some(page => page.tab) && !pages.some(page => page.parts.some(staves => staves > 1)) ? "guitar" : "piano";
