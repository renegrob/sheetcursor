// The MIDI keyboards that are connected. The browser asks the user before it gives access.
import {keyEventOf, type KeyEvent} from "./messages.ts";

/** `none`: allowed, but no keyboard is connected. */
export type MidiState = "off" | "asking" | "refused" | "none" | "ready";

const isKeyboard = ({name, state}: MIDIInput) => state === "connected" && !name?.startsWith("Midi Through");  // Linux always has that port

export class Midi {
  #state = $state<MidiState>("off");
  #names = $state.raw<string[]>([]);
  #access?: MIDIAccess;
  #asking?: Promise<void>;
  #keys = new Map<string, Set<number>>();  // that are down, by the id of the keyboard
  #pedals = new Set<string>();  // the keyboards whose pedal is down
  #listeners = new Set<(event: KeyEvent) => void>();

  static get possible(): boolean { return typeof navigator.requestMIDIAccess === "function"; }

  get state() { return this.#state; }
  /** Of the connected keyboards. */
  get names() { return this.#names; }
  get pedal() { return this.#pedals.size > 0; }

  /** Listens to all keyboards, also to those that are connected later. The first time, and after a refusal, the browser asks the user. */
  start(): Promise<void> {
    if (this.#state === "off") this.#state = "asking";
    return this.#asking ??= this.#ask().finally(() => { this.#asking = undefined; });
  }

  async #ask() {
    try {
      this.#state = "asking";
      this.#access ??= await navigator.requestMIDIAccess();
      if (this.#state !== "asking") return;  // closed meanwhile
      this.#access.onstatechange = () => this.#look();
      this.#look();
    } catch {
      if (this.#state === "asking") this.#state = "refused";
    }
  }

  #look() {
    const inputs = [...this.#access!.inputs.values()].filter(isKeyboard);
    for (const input of inputs) {
      input.onmidimessage = ({data, timeStamp}) => {
        const event = data && keyEventOf(data, timeStamp);
        if (event) this.#hear(input.id, event);
      };
    }
    for (const id of new Set([...this.#keys.keys(), ...this.#pedals])) if (!inputs.some(input => input.id === id)) this.#letGo(id);
    this.#names = inputs.map(({name}) => name ?? "");
    this.#state = inputs.length ? "ready" : "none";
  }

  #hear(id: string, event: KeyEvent) {
    if (event.kind === "pedal") {
      const before = this.pedal;
      if (event.down) this.#pedals.add(id);
      else this.#pedals.delete(id);
      if (this.pedal !== before) this.#tell(event);
      return;
    }
    const isDown = () => [...this.#keys.values()].some(keys => keys.has(event.midi)), before = isDown();
    const keys = this.#keys.get(id) ?? new Set();
    this.#keys.set(id, keys);
    if (event.kind === "down") keys.add(event.midi);
    else keys.delete(event.midi);
    if (isDown() !== before) this.#tell(event);  // a keyboard may send a key on two channels
  }

  /** Of a keyboard that has gone nothing more is heard. */
  #letGo(id: string) {
    const time = performance.now();
    for (const midi of [...this.#keys.get(id) ?? []]) this.#hear(id, {kind: "up", midi, time});
    if (this.#pedals.has(id)) this.#hear(id, {kind: "pedal", down: false, time});
    this.#keys.delete(id);
  }

  #tell(event: KeyEvent) { for (const heard of this.#listeners) heard(event); }

  /** Until the returned function is called. */
  listen(heard: (event: KeyEvent) => void): () => void {
    this.#listeners.add(heard);
    return () => { this.#listeners.delete(heard); };
  }

  close() {
    if (this.#access) {
      this.#access.onstatechange = null;
      for (const input of this.#access.inputs.values()) input.onmidimessage = null;
    }
    for (const id of new Set([...this.#keys.keys(), ...this.#pedals])) this.#letGo(id);
    this.#names = [];
    this.#state = "off";
  }
}
