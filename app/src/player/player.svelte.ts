// Plays the piece: plans one step after the other a little ahead, and moves the place along.
import {untrack} from "svelte";
import {busy} from "../busy.ts";
import type {Gap, Practice} from "../practice/practice.svelte.ts";
import type {Place, Spot} from "../timeline/spots.ts";
import type {Step} from "../timeline/steps.ts";
import type {Output} from "./audio.ts";
import {stayAwake} from "./awake.ts";
import {onward, pausesIn, planFrom, strikeStep, untilJump} from "./plan.ts";

const EARLY = 0.06;  // seconds a step is planned ahead, so that a late timer doesn't shift it
const PATIENCE = 1000;  // milliseconds to wait for the sound

export class Player {
  #p: Practice;
  #out: Output;
  #silent = $state(false);
  #missing = $state(false);
  #wanted = false;  // whether the sound was asked for already
  #halt = $state.raw<{step: Spot; end: Spot} | null>(null);  // where it paused because the next page is missing
  #run = 0;  // counts what the user starts and stops, to drop what still waited for the sound
  #at = 0;  // when the next plan begins
  // the settings of what was planned last
  #tempo = 0;
  #loop: Practice["loop"] = null;
  #order?: Practice["order"];
  #here?: Spot;  // the step the player went to last; undefined while it doesn't play
  #timer?: ReturnType<typeof setTimeout>;
  #pauses: ReturnType<typeof setTimeout>[] = [];  // one for each pause until the next plan
  #letSleep = () => {};
  #ended = () => {};
  #stopEffects: () => void;

  constructor(p: Practice, out: Output) {
    this.#p = p;
    this.#out = out;
    this.#stopEffects = $effect.root(() => {
      $effect(() => out.volume(p.sound, p.metronome));
      $effect(() => {
        out.use(p.soundId);
        this.#missing = false;
        if (this.#wanted) untrack(() => void this.load());
      });
      $effect(() => {
        void p.index;
        untrack(() => this.#follow());
      });
    });
    document.addEventListener("visibilitychange", this.#pauseHidden);
  }

  get playing() { return this.#p.playing; }
  /** Playing without sound, because the browser doesn't give any. */
  get silent() { return this.#silent; }

  /** The recordings of the chosen sound couldn't be loaded, so there are only simple tones. */
  get soundMissing() { return this.#missing; }

  /** Fetches the chosen sound, and from then on each one that is chosen. */
  async load() {
    this.#wanted = true;
    const sound = this.#p.soundId, there = await this.#out.load();
    if (sound === this.#p.soundId) this.#missing = !there;
  }

  /** The page for which it paused, as that isn't ready, unless someone went elsewhere since. */
  get gap(): Gap | undefined {
    const end = this.#halt && this.#p.placeOf(this.#halt.end);
    return end ? this.#p.gapAfter(end.bar) : undefined;
  }
  get waiting() { return this.gap !== undefined; }

  async play() {
    if (this.playing || !this.#start()) return;
    if (this.#missing) void this.load();  // once more
    const run = ++this.#run;
    this.#p.playing = true;
    this.#letSleep = stayAwake();
    this.#ended = busy();
    const heard = await this.#answer(() => { if (run === this.#run) this.#silent = false; });
    if (run !== this.#run) return;
    this.#silent = !heard;
    const start = this.#start();
    if (!start) return this.pause();
    this.#begin(start);
  }

  pause() {
    if (!this.playing) return;
    this.#run++;
    this.#p.playing = this.#silent = false;
    this.#here = undefined;
    this.#p.pauseAt(null);
    this.#stopTimers();
    this.#out.silence();
    this.#out.idle();
    this.#letSleep();
    this.#ended();
  }

  /** Pauses, and ends the sound of a step struck by hand too. */
  hush() {
    this.pause();
    this.#run++;
    this.#out.silence();
    this.#out.idle();
  }

  /** Sounds the current step once. */
  async strike() {
    if (this.playing || !this.#p.step) return;
    const run = ++this.#run;
    const heard = await this.#answer();
    if (run !== this.#run) return;
    if (heard && this.#p.step) {
      const at = this.#out.now();
      for (const note of strikeStep(this.#p, this.#p.index)) this.#out.note(note, at + note.at);
    }
    this.#out.idle();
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
    this.#halt = null;
    const before = this.#p.step;
    move();
    if (this.#p.step !== before || this.#p.loop) void this.strike();  // at either end of the piece nothing moves
  }

  /** Whether the sound is ready within a second. `ready` is called also if that takes longer. */
  async #answer(ready = () => {}) {
    if (!this.#wanted) void this.load();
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

  /** The current step; the first one instead at the end of the piece or outside the loop. After a pause for a missing page that page, once it is there. */
  #start(): Place | undefined {
    const end = this.#halt && this.#p.placeOf(this.#halt.end), after = end && onward(this.#p, end);
    if (after) return after;
    const {step, steps, loop, timeline: {bars}} = this.#p;
    return !loop && step === steps.at(-1) && !bars.at(-1)?.gap ? steps[0] : this.#inside(step);
  }

  #inside(step: Step | undefined) {
    return step && this.#inLoop(step) ? step : this.#p.steps.find(this.#inLoop);
  }

  /** When the user goes elsewhere while it plays, it goes on from there at once. */
  #follow() {
    const {index, step} = this.#p;
    if (!this.#here && this.#halt && index !== this.#p.indexOf(this.#halt.step)) this.#halt = null;
    if (!this.#here || index === this.#p.indexOf(this.#here)) return;  // it was the player, or other hands, pages or another order
    this.#stopTimers();
    this.#out.silence();
    const place = this.#inside(step);
    if (place) this.#begin(place);
    else this.pause();
  }

  #begin(place: Place) {
    this.#halt = null;
    this.#at = this.#out.now() + EARLY;
    this.#remember();
    this.#plan(place, true);
  }

  /** Goes on where the last plan ended. The user may have changed anything since, and pages may have joined. */
  #goOn(last: {end: Spot; next: Spot | null}) {
    const p = this.#p, out = this.#out, end = p.placeOf(last.end), expected = last.next && p.placeOf(last.next);
    const place = end && onward(p, end);
    if (!place) {
      this.pause();
      if (end && p.step && p.timeline.bars[end.bar].gap) this.#halt = {step: p.spotOf(p.step), end: last.end};
      return;
    }
    if (p.tempo !== this.#tempo) out.stretch(this.#at, this.#tempo / p.tempo);  // the notes that ring on
    // without an expected place the piece ended there, until a page joined
    const jump = expected ? place.bar !== expected.bar || place.from !== expected.from : place.from !== end.from;
    if (jump) out.silence();
    this.#at = Math.max(this.#at, out.now());  // after a long halt go on from now, instead of catching up
    if (p.loop !== this.#loop || p.order !== this.#order) out.cut(this.#at + untilJump(p, place));  // it may jump sooner now
    this.#remember();
    this.#plan(place, jump || !expected);
  }

  #stopTimers() {
    for (const timer of [this.#timer, ...this.#pauses.splice(0)]) clearTimeout(timer);
  }

  #remember() {
    ({tempo: this.#tempo, loop: this.#loop, order: this.#order} = this.#p);
  }

  /** Plans what comes from `place` on. `first`: nothing was planned to lead there. */
  #plan(place: Place, first: boolean) {
    const p = this.#p, out = this.#out, plan = planFrom(p, place, first);
    if (plan.step !== null) {
      this.#here = p.spotOf(p.steps[plan.step]);
      p.select(plan.step);
    }
    for (const note of plan.notes) out.note(note, this.#at + note.at);
    for (const click of plan.clicks) out.click(click.first, this.#at + click.at);
    this.#pauses = pausesIn(p, place, plan).map(({at, place}) => {
      const spot = p.spotOf(place);
      return setTimeout(() => p.pauseAt(spot), (this.#at + at - EARLY - out.now()) * 1000);
    });
    this.#at += plan.seconds;
    const last = {end: p.spotOf(plan.end), next: plan.next && p.spotOf(plan.next)};
    this.#timer = setTimeout(() => this.#goOn(last), (this.#at - EARLY - out.now()) * 1000);
  }
}
