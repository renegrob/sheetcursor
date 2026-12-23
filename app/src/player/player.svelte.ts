// Plays the piece: plans one step after the other a little ahead, and moves the place along.
import type {Practice} from "../practice/practice.svelte.ts";
import {samePlace, type Step} from "../timeline/steps.ts";
import type {Output} from "./audio.ts";
import {stayAwake} from "./awake.ts";
import {planFrom, strikeStep} from "./plan.ts";

const EARLY = 0.06;  // seconds a step is planned ahead, so that a late timer doesn't shift it
const PATIENCE = 1000;  // milliseconds to wait for the sound

export class Player {
  #p: Practice;
  #out: Output;
  #playing = $state(false);
  #silent = $state(false);
  #run = 0;  // counts the starts, to tell a start that was paused while it waited for the sound
  #at = 0;  // when the step being planned begins
  #here?: Step;  // the step the player went to last
  #timer?: ReturnType<typeof setTimeout>;
  #letSleep = () => {};
  #stopEffects: () => void;

  constructor(p: Practice, out: Output) {
    this.#p = p;
    this.#out = out;
    this.#stopEffects = $effect.root(() => {
      $effect(() => out.volume(p.sound, p.metronome));
    });
    document.addEventListener("visibilitychange", this.#pauseHidden);
  }

  get playing() { return this.#playing; }
  /** Playing without sound, because the browser doesn't give any. */
  get silent() { return this.#silent; }

  async play() {
    if (this.#playing || !this.#start()) return;
    const run = ++this.#run;
    this.#playing = true;
    this.#letSleep = stayAwake();
    await this.#sound();
    if (!this.#playing || run !== this.#run) return;
    const start = this.#start();
    if (!start) return this.pause();
    this.#at = this.#out.now() + EARLY;
    this.#plan(start, true);
  }

  pause() {
    if (!this.#playing) return;
    this.#playing = false;
    clearTimeout(this.#timer);
    this.#out.silence();
    this.#letSleep();
  }

  /** Sounds the current step once. */
  strike() {
    const {step} = this.#p;
    if (!step) return;
    this.#out.ready().then(() => {
      if (this.#playing || this.#p.step !== step) return;  // the sound came too late
      const at = this.#out.now();
      for (const note of strikeStep(this.#p, this.#p.index)) this.#out.note(note, at + note.at);
    }, () => {});
  }

  forward() { this.#stepTo(() => this.#p.forward()); }
  back() { this.#stepTo(() => this.#p.back()); }

  /** To be called when the piece is closed. */
  close() {
    this.pause();
    this.#stopEffects();
    document.removeEventListener("visibilitychange", this.#pauseHidden);
  }

  // browsers slow down hidden pages, and the beat would stumble
  #pauseHidden = () => { if (document.visibilityState === "hidden") this.pause(); };

  #stepTo(move: () => void) {
    this.pause();
    const before = this.#p.step;
    move();
    if (this.#p.step !== before || this.#p.loop) this.strike();  // at either end of the piece nothing moves
  }

  /** Waits for the sound, but not for long. */
  async #sound() {
    const ready = this.#out.ready().then(() => { this.#silent = false; });
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise((_, fail) => { timer = setTimeout(fail, PATIENCE); });
    try {
      await Promise.race([ready, late]);
    } catch {
      this.#silent = true;
      ready.catch(() => {});  // it may still fail later
    } finally {
      clearTimeout(timer!);
    }
  }

  #inLoop = (step: Step) => {
    const {loop} = this.#p;
    return !loop || (step.bar >= loop.from && step.bar <= loop.to);
  };

  /** The current step; the first one instead at the end of the piece or outside the loop. */
  #start() {
    const {step, steps, loop} = this.#p;
    if (step && this.#inLoop(step) && (loop || step !== steps.at(-1))) return step;
    return steps.find(this.#inLoop);
  }

  /** Plans what sounds from `place` to the next step. `first`: nothing was planned before it. */
  #plan(place: Step, first: boolean) {
    const p = this.#p, index = p.steps.indexOf(place);
    if (index >= 0) {
      p.select(index);
      this.#here = place;
    }
    const {notes, clicks, seconds, next} = planFrom(p, place, first);
    for (const note of notes) this.#out.note(note, this.#at + note.at);
    for (const click of clicks) this.#out.click(click.first, this.#at + click.at);
    this.#at += seconds;
    const following = next === null ? null : p.steps[next];
    this.#timer = setTimeout(() => this.#goOn(following), (this.#at - EARLY - this.#out.now()) * 1000);
  }

  /** `planned` is the step that is due now, null at the end. The user may have changed anything since it was planned. */
  #goOn(planned: Step | null) {
    const {steps, step, loop, index} = this.#p;
    this.#at = Math.max(this.#at, this.#out.now());  // after a long halt go on from now, instead of catching up
    const moved = index !== samePlace(steps, this.#here);
    let place = moved ? step : planned;
    if (moved) this.#out.silence();
    else if (planned) {
      // With other hands there may be no step at this time: then `planned` stays the place from which the beat goes on.
      const same = steps[samePlace(steps, planned)];
      if (same?.from === planned.from) place = same;
    }
    if (loop && !(place && this.#inLoop(place))) place = steps.find(this.#inLoop);
    if (!place || !steps.length) return this.pause();
    this.#plan(place, moved);
  }
}
