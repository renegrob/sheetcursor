// The user's choices, kept in the browser. Where that is blocked they last for the visit.
import type {PedalRule} from "../timeline/pedal.ts";
import type {Order} from "../timeline/steps.ts";

const KEY = "sheetcursor-settings";
const LANGUAGES = ["auto", "en", "de", "fr", "it"] as const;
const NAMES = ["auto", "plain", "german", "solfege"] as const;
const ORDERS = ["printed", "repeats"] as const;
const RULES = ["sheet", "harmony", "bar", "bass"] as const;

export interface PieceSettings { tempo?: number; pedal?: boolean; pedalRule?: PedalRule }

const oneOf = <T>(value: unknown, allowed: readonly T[]) => allowed.includes(value as T) ? value as T : undefined;

/** Only the values that are sound; a damaged one counts as missing. */
function soundPiece(saved: any): PieceSettings {
  const tempo = Number.isFinite(saved?.tempo) && saved.tempo > 0 ? saved.tempo as number : undefined;
  const pedal = typeof saved?.pedal === "boolean" ? saved.pedal : undefined;
  const pedalRule = oneOf(saved?.pedalRule, RULES);
  return {...(tempo !== undefined && {tempo}), ...(pedal !== undefined && {pedal}), ...(pedalRule && {pedalRule})};
}

export class Settings {
  #storage: Storage | undefined;
  #language = $state<typeof LANGUAGES[number]>("auto");
  #names = $state<typeof NAMES[number]>("auto");
  #order = $state<Order>("printed");
  #welcomed = $state(false);
  #pieces: Record<string, PieceSettings> = {};

  constructor(storage?: Storage) {
    try {
      this.#storage = storage ?? localStorage;  // even to name it can throw
      const saved = JSON.parse(this.#storage.getItem(KEY) ?? "null");
      this.#language = oneOf(saved?.language, LANGUAGES) ?? "auto";
      this.#names = oneOf(saved?.names, NAMES) ?? "auto";
      this.#order = oneOf(saved?.order, ORDERS) ?? "printed";
      this.#welcomed = saved?.welcomed === true;
      this.#pieces = Object.fromEntries(Object.entries(saved?.pieces ?? {}).map(([id, piece]) => [id, soundPiece(piece)]));
    } catch {
      // blocked or not JSON: as if nothing was saved
    }
  }

  get language() { return this.#language; }
  set language(value) { this.#language = value; this.#save(); }
  get names() { return this.#names; }
  set names(value) { this.#names = value; this.#save(); }
  get order() { return this.#order; }
  set order(value) { this.#order = value; this.#save(); }
  /** Whether the tour was started, or its offer closed. */
  get welcomed() { return this.#welcomed; }
  set welcomed(value) { this.#welcomed = value; this.#save(); }

  forPiece(id: string): PieceSettings {
    return {...this.#pieces[id]};
  }

  savePiece(id: string, values: PieceSettings) {
    this.#pieces[id] = {...this.#pieces[id], ...values};
    this.#save();
  }

  #save() {
    try {
      this.#storage?.setItem(KEY, JSON.stringify(
        {language: this.#language, names: this.#names, order: this.#order, welcomed: this.#welcomed, pieces: this.#pieces}));
    } catch {
      // blocked or full
    }
  }
}
