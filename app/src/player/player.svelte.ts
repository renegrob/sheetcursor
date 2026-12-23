// Plays the piece: plans one step after the other a little ahead, and moves the place along.
import type {Practice} from "../practice/practice.svelte.ts";
import {untrack} from "svelte";
import {samePlace, type Step} from "../timeline/steps.ts";
import type {Output} from "./audio.ts";
import {stayAwake} from "./awake.ts";
import {planFrom, strikeStep, type Place} from "./plan.ts";

const EARLY = 0.06;  // seconds a step is planned ahead, so that a late timer doesn't shift it
const PATIENCE = 1000;  // milliseconds to wait for the sound

export class Player {
  #p: Practice;
  #out: Output;
  #playing = $state(false);
  #silent = $state(false);
  #run = 0;  // counts the starts, to tell a start that was paused while it waited for the sound
  #at = 0;  // when the next plan begins
  #here?: Step;  // the step the player went to last; undefined while it doesn't play
  #timer?: ReturnType<typeof setTimeout>;
  #letSleep = () => {};
  #stopEffects: () => void;

  constructor(p: Practice, out: Output) {
    this.#p = p;
    this.#out = out;
    this.#stopEffects = $effect.root(() => {
      $effect(() => out.volume(p.sound, p.metronome));
      $effect(() => {
        void p.index;
        untrack(() => this.#follow());
      });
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
    this.#begin(start);
  }

  pause() {
    if (!this.#playing) return;
    this.#playing = false;
    this.#here = undefined;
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
    return !loop && step === steps.at(-1) ? steps[0] : this.#inside(step);
  }

  #inside(step: Step | undefined) {
    return step && this.#inLoop(step) ? step : this.#p.steps.find(this.#inLoop);
  }

  /** When the user goes elsewhere while it plays, it goes on from there at once. */
  #follow() {
    const {index, steps, step} = this.#p;
    if (!this.#here || index === samePlace(steps, this.#here)) return;  // it was the player, or other hands or another order
    clearTimeout(this.#timer);
    this.#out.silence();
    const place = this.#inside(step);
    if (place) this.#begin(place);
    else this.pause();
  }

  #begin(step: Step) {
    this.#at = this.#out.now() + EARLY;
    this.#goOn(step, true);
  }

  /** Plans what comes from `place` on, and calls itself again shortly before that ends. */
  #goOn(place: Place, first = false) {
    const p = this.#p, out = this.#out, plan = planFrom(p, place, first);
    if (!plan) return this.pause();
    if (plan.step !== null) {
      this.#here = p.steps[plan.step];
      p.select(plan.step);
    }
    this.#at = Math.max(this.#at, out.now());  // after a long halt go on from now, instead of catching up
    for (const note of plan.notes) out.note(note, this.#at + note.at);
    for (const click of plan.clicks) out.click(click.first, this.#at + click.at);
    this.#at += plan.seconds;
    this.#timer = setTimeout(() => this.#goOn(plan.end), (this.#at - EARLY - out.now()) * 1000);
  }
}
