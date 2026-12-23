// Plays the piece: plans one step after the other a little ahead, and moves the place along.
import {untrack} from "svelte";
import type {Practice} from "../practice/practice.svelte.ts";
import {samePlace, type Step} from "../timeline/steps.ts";
import type {Output} from "./audio.ts";
import {stayAwake} from "./awake.ts";
import {onward, planFrom, strikeStep, untilJump, type Place, type Plan} from "./plan.ts";

const EARLY = 0.06;  // seconds a step is planned ahead, so that a late timer doesn't shift it
const PATIENCE = 1000;  // milliseconds to wait for the sound

export class Player {
  #p: Practice;
  #out: Output;
  #playing = $state(false);
  #silent = $state(false);
  #run = 0;  // counts what the user starts and stops, to drop what still waited for the sound
  #at = 0;  // when the next plan begins
  // the settings of what was planned last
  #tempo = 0;
  #loop: Practice["loop"] = null;
  #order?: Practice["order"];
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
    const heard = await this.#answer(() => { if (run === this.#run) this.#silent = false; });
    if (run !== this.#run) return;
    this.#silent = !heard;
    const start = this.#start();
    if (!start) return this.pause();
    this.#begin(start);
  }

  pause() {
    if (!this.#playing) return;
    this.#run++;
    this.#playing = this.#silent = false;
    this.#here = undefined;
    clearTimeout(this.#timer);
    this.#out.silence();
    this.#letSleep();
  }

  /** Pauses, and ends the sound of a step struck by hand too. */
  hush() {
    this.pause();
    this.#run++;
    this.#out.silence();
  }

  /** Sounds the current step once. */
  async strike() {
    if (this.#playing || !this.#p.step) return;
    const run = ++this.#run;
    if (!await this.#answer() || run !== this.#run || !this.#p.step) return;
    const at = this.#out.now();
    for (const note of strikeStep(this.#p, this.#p.index)) this.#out.note(note, at + note.at);
  }

  forward() { this.#stepTo(() => this.#p.forward()); }
  back() { this.#stepTo(() => this.#p.back()); }

  /** To be called when the piece is closed. */
  close() {
    this.pause();
    this.#stopEffects();
    this.#out.close();
    document.removeEventListener("visibilitychange", this.#pauseHidden);
  }

  // browsers slow down hidden pages, and the beat would stumble
  #pauseHidden = () => { if (document.visibilityState === "hidden") this.pause(); };

  #stepTo(move: () => void) {
    this.pause();
    const before = this.#p.step;
    move();
    if (this.#p.step !== before || this.#p.loop) void this.strike();  // at either end of the piece nothing moves
  }

  /** Whether the sound is ready within a second. `ready` is called also if that takes longer. */
  async #answer(ready = () => {}) {
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<boolean>(done => { timer = setTimeout(() => done(false), PATIENCE); });
    const answered = this.#out.ready().then(() => { ready(); return true; }, () => false);
    const heard = await Promise.race([answered, late]);
    clearTimeout(timer!);
    return heard;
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
    this.#remember();
    this.#plan(step, true);
  }

  /** Goes on where the last plan ended. The user may have changed anything since. */
  #goOn(last: Plan) {
    const p = this.#p, out = this.#out, place = onward(p, last.end);
    if (!place) return this.pause();
    if (p.tempo !== this.#tempo) out.stretch(this.#at, this.#tempo / p.tempo);  // the notes that ring on
    const jump = place.bar !== last.next?.bar || place.from !== last.next.from;
    if (jump) out.silence();
    this.#at = Math.max(this.#at, out.now());  // after a long halt go on from now, instead of catching up
    if (p.loop !== this.#loop || p.order !== this.#order) out.cut(this.#at + untilJump(p, place));  // it may jump sooner now
    this.#remember();
    this.#plan(place, jump);
  }

  #remember() {
    ({tempo: this.#tempo, loop: this.#loop, order: this.#order} = this.#p);
  }

  /** Plans what comes from `place` on. `first`: nothing was planned to lead there. */
  #plan(place: Place, first: boolean) {
    const p = this.#p, out = this.#out, plan = planFrom(p, place, first);
    if (plan.step !== null) {
      this.#here = p.steps[plan.step];
      p.select(plan.step);
    }
    for (const note of plan.notes) out.note(note, this.#at + note.at);
    for (const click of plan.clicks) out.click(click.first, this.#at + click.at);
    this.#at += plan.seconds;
    this.#timer = setTimeout(() => this.#goOn(plan), (this.#at - EARLY - out.now()) * 1000);
  }
}
