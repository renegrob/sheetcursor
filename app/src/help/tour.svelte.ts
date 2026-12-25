// Goes through the topics of the tour. Each demonstration works the real app, and everything is put back after it.
import type {Player} from "../player/player.svelte.ts";
import type {Editing} from "../practice/editing.svelte.ts";
import type {Practice} from "../practice/practice.svelte.ts";
import {TOPICS, type Topic} from "./topics.ts";

const PRESSED = 400;  // milliseconds a control is drawn as pressed

export interface Ending {
  play?: boolean;  // whether the music plays then; else as before the tour
  keep?: "tempo" | "loop";  // stays as the demonstration left it; the loop only if there was none before
}

export class Tour {
  #all: Topic[];
  #running = $state.raw<Topic[]>([]);  // the topics of the tour that runs; they stay while it does
  #p: Practice;
  #player: Player;
  #editing: Editing;
  #index = $state(-1);  // -1: no tour
  #pressed = $state<string | null>(null);
  #wait?: ReturnType<typeof setTimeout>;
  #release?: ReturnType<typeof setTimeout>;
  #putBack = () => {};
  #played = false;  // the music, when the tour started

  constructor(p: Practice, player: Player, editing: Editing, topics = TOPICS) {
    this.#p = p;
    this.#player = player;
    this.#editing = editing;
    this.#all = topics;
  }

  /** Those that fit the piece and its instrument. */
  get topics(): Topic[] { return this.topic ? this.#running : this.#all.filter(topic => topic.fits?.(this.#p) ?? true); }
  get topic(): Topic | null { return this.#running[this.#index] ?? null; }
  /** The control that is drawn as pressed, as a data-tour name. */
  get pressed() { return this.#pressed; }
  get playing() { return this.#player.playing; }

  /** Starts with a topic, or goes to it during the tour. */
  start(id?: string) {
    if (!this.topic) {
      this.#running = this.topics;
      this.#played = this.#player.playing;
      document.addEventListener("visibilitychange", this.#stopHidden);
    }
    this.#show(Math.max(this.topics.findIndex(topic => topic.id === id), 0));
  }

  next() {
    if (this.#index === this.topics.length - 1) this.stop();
    else if (this.topic) this.#show(this.#index + 1);
  }
  back() { if (this.#index > 0) this.#show(this.#index - 1); }
  replay() { if (this.topic) this.#show(this.#index); }

  /** The demonstration goes no further, but what it did stays until the tour goes on or ends. */
  hold() {
    clearTimeout(this.#wait);  // what the demonstration waits for never comes
    clearTimeout(this.#release);
    this.#pressed = null;
    this.#player.hush();
  }

  stop({play = this.#played, keep}: Ending = {}) {
    if (!this.topic) return;
    const {tempo, loop} = this.#p;
    this.#endDemonstration();
    if (keep === "tempo") this.#p.tempo = tempo;
    if (keep === "loop") this.#p.loop ??= loop;
    this.#index = -1;
    document.removeEventListener("visibilitychange", this.#stopHidden);
    if (play && document.visibilityState === "visible") void this.#player.play();  // a hidden page never plays
  }

  #stopHidden = () => { if (document.visibilityState === "hidden") this.stop(); };

  #show(index: number) {
    this.#endDemonstration();
    this.#index = index;
    const putBack = this.#p.tryOut();
    this.#putBack = () => {
      this.#editing.on = false;
      putBack();
    };
    void this.topic?.show(this.#p, this.#player, this.#waitFor, this.#press, this.#editing);
  }

  #endDemonstration() {
    this.hold();
    this.#putBack();
    this.#putBack = () => {};
  }

  #waitFor = (seconds: number) => new Promise<void>(done => { this.#wait = setTimeout(done, seconds * 1000); });

  #press = (control: string) => {
    clearTimeout(this.#release);
    this.#pressed = control;
    this.#release = setTimeout(() => { this.#pressed = null; }, PRESSED);
  };
}
