// Playing along: the place waits until the user has pressed the right keys on a MIDI keyboard. The app plays the rest.
import {untrack} from "svelte";
import {busy} from "../busy.ts";
import {sounding} from "../instruments/instruments.ts";
import type {KeyEvent} from "../midi/messages.ts";
import {Midi} from "../midi/midi.svelte.ts";
import type {Output} from "../player/audio.ts";
import {stayAwake} from "../player/awake.ts";
import {soundsUntil, type Playable} from "../player/plan.ts";
import {tiny} from "../practice/phone.ts";
import type {Practice} from "../practice/practice.svelte.ts";
import type {Row} from "../score/types.ts";
import type {Settings} from "../settings/settings.svelte.ts";
import {english} from "../text/english.ts";
import type {Place} from "../timeline/spots.ts";
import {stepsOf, type Step} from "../timeline/steps.ts";
import {askedOf, StepCheck, type Asked, type Played} from "./step.ts";

export interface Message { text: string; values?: {page: number} }  // English, for t()

const LATE = 200;  // ms: a key that waited longer for the sound, and is up again, no longer sounds

export class PlayAlong {
  #p: Practice;
  #midi: Midi;
  #out: Output;
  #settings: Settings;
  #isChecked: (page: string) => boolean;
  #on = $state(false);
  #played = $state.raw<Played | null>(null);
  #finished = $state(false);  // the step was played, and none could follow
  #check: StepCheck | null = null;
  #checking: string | null = null;  // what the check is for
  #letGo = () => {};
  #waiting: Promise<void> = Promise.resolve();  // for the sound, so that all comes in its order
  #stretch = 0;  // counts what the app plays from step to step, to drop what still waits
  #planned = false;  // there may be some of it still to come
  #down = new Set<number>();  // the user's keys
  #pressed = $state.raw<number[]>([]);
  #sounding = new Set<number>();  // those of them that sound in the app, also through the pedal
  #stopEffects: () => void;

  /** `isChecked`: whether someone has compared the page with this id with the paper. */
  constructor(practice: Practice, midi: Midi, out: Output, settings: Settings, isChecked: (page: string) => boolean) {
    this.#p = practice;
    this.#midi = midi;
    this.#out = out;
    this.#settings = settings;
    this.#isChecked = isChecked;
    this.#stopEffects = $effect.root(() => {
      $effect(() => { if (this.#on && (practice.correcting || !this.possible)) untrack(() => { this.on = false; }); });
      $effect(() => {
        void this.#wanted;
        untrack(() => this.#follow());
      });
      $effect(() => {
        void this.#others;  // with another tempo, loop or hand, what is planned no longer fits
        untrack(() => this.#drop());
      });
    });
  }

  /** The browser can do it, the piano is shown, and there is room for the button. */
  get possible(): boolean { return Midi.possible && !tiny.current && this.#p.instrument.hands && this.#p.instrumentShown; }

  get on() { return this.#on; }
  set on(on) {
    if (on === this.#on || on && (!this.possible || this.#p.correcting)) return;
    this.#on = on;
    this.#letGo();
    this.#letGo = () => {};
    if (!on) {
      this.#stop();
      return;
    }
    const ends = [this.#midi.listen(event => this.#hear(event)), stayAwake(), busy(), () => this.#midi.close()];
    this.#letGo = () => { for (const end of ends) end(); };
    this.#sound(() => {});  // at once, while the browser still sees the click
    void this.#midi.start();
  }
  #stop() {
    this.#drop();
    [this.#check, this.#checking, this.#played, this.#finished] = [null, null, null, false];
    this.#down.clear();
    this.#pressed = [];
    this.#lift();
    if (!this.#p.playing) this.#sound(() => this.#out.idle());  // the player says so itself
  }

  /** The hands that the user plays. */
  get mine(): Row[] { return this.#p.rows.filter(row => !row.startsWith("V")); }

  /** Whether there is a hand that the user doesn't play. */
  get hasOther(): boolean { return this.#p.hands !== "both" && this.#p.timeline.notes.some(({row}) => row === this.#otherHand); }
  get #otherHand(): Row { return this.#p.hands === "right" ? "L" : "R"; }
  /** What the app plays: the other hand, unless that is switched off, and the voices that are shown. */
  readonly #others: Playable = $derived.by(() => {
    const {timeline, order, loop, tempo, pedalSpans, instrument, rows} = this.#p;
    const others = [...(this.hasOther && this.#settings.others ? [this.#otherHand] : []), ...rows.filter(row => row.startsWith("V"))];
    return {timeline, order, loop, tempo, pedalSpans, instrument, steps: stepsOf(timeline, loop ? "printed" : order, others)};
  });

  /** At the step that is shown. Null while nothing is checked. */
  get played() { return this.#played; }

  /** The keys that were down at the last press, from low to high. */
  get pressed() { return this.#pressed; }

  get message(): Message | null {
    if (!this.#on) return null;
    const {state} = this.#midi, {step} = this.#p;
    if (state === "asking") return {text: english("Allow the access to MIDI devices in the browser's question.")};
    if (state === "refused") return {text: english("The browser doesn't let SheetCursor hear your keyboard. You can change that in its settings for this site.")};
    if (state === "none") return {text: english("No MIDI keyboard found. Connect it and switch it on.")};
    if (this.#finished) {
      const next = this.#next();
      if (next === null) return {text: this.#p.loop ? english("In the repeated passage there is nothing for you to play.") : english("You have reached the end.")};
      if (typeof next === "object") return {text: english("Page {page} isn't ready yet. Once it is, you can play on."), values: next};
    }
    return step && !this.#isChecked(this.#pageOf(step)) ? {text: english("This page isn't checked yet, so a right key can count as wrong.")} : null;
  }

  /** To be called when the piece is closed. */
  close() {
    this.on = false;
    this.#stopEffects();
  }

  #pageOf({bar}: Step) { return this.#p.piece.pages[this.#p.timeline.bars[bar].page].id; }
  #askedAt(step: Step): Asked { return askedOf(step, this.mine, note => sounding(note, this.#p.instrument)); }

  /** What is to be checked now. Another page before it changes nothing. */
  get #wanted(): string | null {
    const {step, playing} = this.#p;
    if (!this.#on || playing || !step) return null;
    const {notes, allowed} = this.#askedAt(step);
    return JSON.stringify([this.#p.spotOf(step), this.mine, [...notes], [...allowed]]);
  }

  /** Begins anew if something else is to be checked by now. */
  #follow() {
    if (this.#wanted === this.#checking) return;
    if (this.#checking !== null) this.#drop();
    this.#begin();
  }
  #begin() {
    this.#checking = this.#wanted;
    this.#finished = false;
    this.#check = this.#checking === null ? null : new StepCheck(this.#askedAt(this.#p.step!), this.#midi.pedal);
    this.#show();
  }
  #show() { this.#played = this.#check && this.#askedAt(this.#p.step!).notes.size ? this.#check.played : null; }

  #hear(event: KeyEvent) {
    this.#follow();  // the screen may still have to
    this.#sing(event);
    if (!this.#check) return;
    // from a pause, or from the last step before a page that was missing, a key belongs to what follows
    if (event.kind === "down" && (this.#finished || !this.#askedAt(this.#p.step!).notes.size)) {
      if (!this.#goOn()) {
        this.#finished = true;
        return;
      }
    }
    this.#check.hear(event);
    this.#show();
    if (!this.#check.done || this.#finished) return;
    this.#accompany();
    if (!this.#goOn()) this.#finished = true;
  }

  /** Lets the user's own key sound, if that is wanted. */
  #sing(event: KeyEvent) {
    if (event.kind === "down") {
      this.#down.add(event.midi);
      this.#pressed = [...this.#down].sort((a, b) => a - b);
      if (!this.#settings.ownSound) return;
      this.#sounding.add(event.midi);
      const at = performance.now();
      this.#sound(() => { if (this.#sounding.has(event.midi) || performance.now() - at < LATE) this.#out.press(event.midi); });
    } else {
      if (event.kind === "up") this.#down.delete(event.midi);
      if (!this.#midi.pedal) this.#lift();
    }
  }
  /** Ends the keys that nothing holds any more. */
  #lift() {
    for (const midi of this.#sounding.difference(this.#down)) {
      this.#sounding.delete(midi);
      this.#sound(() => this.#out.release(midi));
    }
  }

  /** Plays the rest, from the step that was just played to the next one of the user. */
  #accompany() {
    this.#drop();
    const {steps, step} = this.#p, next = this.#next(), until: Place | null = typeof next === "number" ? steps[next] : null;
    const sounds = this.#others.steps.length ? soundsUntil(this.#others, step!, until) : [], stretch = this.#stretch, from = this.#out.now();
    this.#planned = sounds.length > 0;
    this.#sound(() => {
      if (stretch === this.#stretch) for (const sound of sounds) this.#out.note(sound, from + sound.at);
    });
  }
  #drop() {
    this.#stretch++;
    if (this.#planned) this.#out.drop();
    this.#planned = false;
  }
  #sound(work: () => void) { this.#waiting = this.#waiting.then(() => this.#out.ready()).then(work).catch(() => {}); }  // without sound it goes on in silence

  /** To the next step with something to play, if there is one. */
  #goOn(): boolean {
    const next = this.#next();
    if (typeof next !== "number") return false;
    this.#p.select(next);
    this.#begin();
    return true;
  }

  /** The index of the next step with something to play, around a loop too. The page, if one is missing before it, and null at the end. */
  #next(): number | {page: number} | null {
    const {steps, index, loop, timeline: {bars}} = this.#p, asks = (step: Step) => this.#askedAt(step).notes.size > 0;
    if (loop) {
      const inside = [...steps.keys()].filter(i => steps[i].bar >= loop.from && steps[i].bar <= loop.to && asks(steps[i]));
      return inside.find(i => i > index) ?? inside[0] ?? null;
    }
    const next = steps.findIndex((step, i) => i > index && asks(step)), here = steps[index].bar;
    for (let bar = here; bar < (next < 0 ? bars.length : steps[next].bar); bar++) {
      const gap = this.#p.gapAfter(bar);
      if (gap) return {page: gap.number};
    }
    return next < 0 ? null : next;
  }
}
