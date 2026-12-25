// The user's choices, kept in the browser. Where that is blocked they last for the visit.
import {INSTRUMENTS, type InstrumentId, type SoundId} from "../instruments/instruments.ts";
import type {PedalRule} from "../timeline/pedal.ts";
import type {Order} from "../timeline/steps.ts";

const KEY = "sheetcursor-settings";
const LANGUAGES = ["auto", "en", "de", "fr", "it"] as const;
const NAMES = ["auto", "plain", "german", "solfege"] as const;
const ORDERS = ["printed", "repeats"] as const;
const RULES = ["sheet", "harmony", "bar", "bass"] as const;

export interface PieceSettings { tempo?: number; pedal?: boolean; pedalRule?: PedalRule; instrument?: InstrumentId; sounds?: Partial<Record<InstrumentId, SoundId>>; line?: number; lines?: number[] }

const oneOf = <T>(value: unknown, allowed: readonly T[]) => allowed.includes(value as T) ? value as T : undefined;

/** Only the values that are sound; a damaged one counts as missing. */
export function soundPiece(saved: any): PieceSettings {
  const tempo = Number.isFinite(saved?.tempo) && saved.tempo > 0 ? saved.tempo as number : undefined;
  const pedal = typeof saved?.pedal === "boolean" ? saved.pedal : undefined;
  const pedalRule = oneOf(saved?.pedalRule, RULES);
  const instrument = oneOf(saved?.instrument, Object.keys(INSTRUMENTS) as InstrumentId[]);
  const sounds = Object.fromEntries(Object.values(INSTRUMENTS).flatMap(({id, sounds}) => {
    const sound = oneOf(saved?.sounds?.[id], sounds);
    return sound ? [[id, sound]] : [];
  }));
  const isLine = (line: any) => Number.isInteger(line) && Math.abs(line) <= 20;
  const line = isLine(saved?.line) ? saved.line as number : undefined, lines = Array.isArray(saved?.lines) && saved.lines.every(isLine) ? saved.lines as number[] : undefined;
  return {...(line !== undefined && {line}), ...(lines && {lines}), ...(tempo !== undefined && {tempo}), ...(pedal !== undefined && {pedal}), ...(pedalRule && {pedalRule}),
    ...(instrument && {instrument}), ...(Object.keys(sounds).length && {sounds})};
}

export class Settings {
  #storage: Storage | undefined;
  #language = $state<typeof LANGUAGES[number]>("auto");
  #names = $state<typeof NAMES[number]>("auto");
  #order = $state<Order>("repeats");
  #welcomed = $state(false);
  #backupSuggested = $state(0);
  #others = $state(true);
  #ownSound = $state(false);
  #ownNames = $state(false);
  #pieces: Record<string, PieceSettings> = {};

  #seen: string | null = null;  // what was stored when it was last read

  constructor(storage?: Storage) {
    try {
      this.#storage = storage ?? localStorage;  // even to name it can throw
    } catch {
      return;  // blocked
    }
    this.#read();
    addEventListener("storage", () => this.#read());  // another tab has changed something
  }

  /** Takes over what other tabs have stored. If that is nothing new, all stays, also what found no room here. */
  #read() {
    try {
      const stored = this.#storage?.getItem(KEY) ?? null;
      if (stored === null || stored === this.#seen) return;
      this.#seen = stored;
      const saved = JSON.parse(stored);
      this.#language = oneOf(saved?.language, LANGUAGES) ?? "auto";
      this.#names = oneOf(saved?.names, NAMES) ?? "auto";
      // `order` is from older versions, which stored "printed" with any other setting, chosen or not
      this.#order = oneOf(saved?.playingOrder, ORDERS) ?? "repeats";
      this.#welcomed = saved?.welcomed === true;
      this.#backupSuggested = Number.isFinite(saved?.backupSuggested) ? saved.backupSuggested : 0;
      this.#others = saved?.others !== false;
      this.#ownSound = saved?.ownSound === true;
      this.#ownNames = saved?.ownNames === true;
      this.#pieces = Object.fromEntries(Object.entries(saved?.pieces ?? {}).map(([id, piece]) => [id, soundPiece(piece)]));
    } catch {
      // blocked or not JSON: as if nothing was saved
    }
  }

  get language() { return this.#language; }
  set language(value) { this.#change(() => { this.#language = value; }); }
  get names() { return this.#names; }
  set names(value) { this.#change(() => { this.#names = value; }); }
  get order() { return this.#order; }
  set order(value) { this.#change(() => { this.#order = value; }); }
  /** Whether the tour was started, or its offer closed. */
  get welcomed() { return this.#welcomed; }
  set welcomed(value) { this.#change(() => { this.#welcomed = value; }); }

  /** When a suggestion to make a backup was closed. */
  get backupSuggested() { return this.#backupSuggested; }
  set backupSuggested(value) { this.#change(() => { this.#backupSuggested = value; }); }

  /** While the user plays along, the app plays the other hand. */
  get others() { return this.#others; }
  set others(value) { this.#change(() => { this.#others = value; }); }
  /** What the user plays on a MIDI keyboard sounds in the app. */
  get ownSound() { return this.#ownSound; }
  set ownSound(value) { this.#change(() => { this.#ownSound = value; }); }
  /** Whether the names of the user's own keys are shown. */
  get ownNames() { return this.#ownNames; }
  set ownNames(value) { this.#change(() => { this.#ownNames = value; }); }

  forPiece(id: string): PieceSettings {
    this.#read();
    return {...this.#pieces[id]};
  }

  savePiece(id: string, values: PieceSettings) {
    this.#change(() => { this.#pieces[id] = {...this.#pieces[id], ...values}; });
  }

  removePiece(id: string) {
    this.#read();
    if (id in this.#pieces) this.#change(() => { delete this.#pieces[id]; });
  }

  /** Changes what is stored by now, so that nothing of another tab is lost. */
  #change(work: () => void) {
    this.#read();
    work();
    const all = JSON.stringify({language: this.#language, names: this.#names, playingOrder: this.#order, welcomed: this.#welcomed,
      backupSuggested: this.#backupSuggested, others: this.#others, ownSound: this.#ownSound, ownNames: this.#ownNames, pieces: this.#pieces});
    try {
      this.#storage?.setItem(KEY, all);
      this.#seen = all;
    } catch {
      // blocked or full
    }
  }
}
