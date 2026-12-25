// Whether the keys of a step have been pressed. The step waits for that.
import type {KeyEvent} from "../midi/messages.ts";
import type {Row} from "../score/types.ts";
import type {Step} from "../timeline/steps.ts";
import type {TimedNote} from "../timeline/timeline.ts";

/** MIDI numbers. `allowed`: may be pressed or not: grace notes, and those that are held on. */
export interface Asked { notes: ReadonlySet<number>; allowed: ReadonlySet<number> }
/** MIDI numbers. `wrong`: in the order played; `wrongNow`: those that are still down. */
export interface Played { right: ReadonlySet<number>; missed: ReadonlySet<number>; wrong: readonly number[]; wrongNow: ReadonlySet<number> }

/** `mine`: the rows that the user plays. `sounds`: the key of a note. */
export function askedOf({struck, held, grace}: Step, mine: Row[], sounds: (note: TimedNote) => number): Asked {
  const keys = (notes: TimedNote[]) => new Set(notes.filter(note => mine.includes(note.row)).map(sounds));
  return {notes: keys(struck), allowed: keys([...grace, ...held])};
}

export class StepCheck {
  #asked: Asked;
  #pedal: boolean;
  #down = new Set<number>();  // right keys, pressed since the check began
  #sounding = new Set<number>();  // those, and what the pedal holds of them
  #wrong: number[] = [];
  #wrongNow = new Set<number>();

  constructor(asked: Asked, pedal = false) {
    this.#asked = asked;
    this.#pedal = pedal;
  }

  hear(event: KeyEvent) {
    if (event.kind === "pedal") {
      this.#pedal = event.down;
      if (!event.down) this.#sounding = new Set(this.#down);
    } else if (event.kind === "up") {
      this.#down.delete(event.midi);
      this.#wrongNow.delete(event.midi);
      if (!this.#pedal) this.#sounding.delete(event.midi);
    } else if (this.#asked.notes.has(event.midi)) {
      this.#down.add(event.midi);
      this.#sounding.add(event.midi);
    } else if (!this.#asked.allowed.has(event.midi)) {
      this.#wrong.push(event.midi);
      this.#wrongNow.add(event.midi);
    }
  }

  get played(): Played { return {right: new Set(this.#sounding), missed: new Set(), wrong: [...this.#wrong], wrongNow: new Set(this.#wrongNow)}; }

  /** All notes sound together, and no wrong key is down: so pressing everything doesn't help. */
  get done(): boolean { return this.#asked.notes.size > 0 && !this.#wrongNow.size && this.#asked.notes.isSubsetOf(this.#sounding); }
}
