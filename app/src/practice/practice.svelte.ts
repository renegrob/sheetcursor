// The state of the practice screen, and what the controls do.
import {guess, INSTRUMENTS, type Instrument, type InstrumentId, type SoundId} from "../instruments/instruments.ts";
import {readPage} from "../score/read.ts";
import {TICKS, type Layout, type PageScore, type Row} from "../score/types.ts";
import type {PieceSettings, Settings} from "../settings/settings.svelte.ts";
import {tempoUnit} from "../timeline/beats.ts";
import {defaultRule, pedalSpans, type PedalRule} from "../timeline/pedal.ts";
import {nearestSpot, placeOf, spotOf, type Place, type Spot} from "../timeline/spots.ts";
import {samePlace, stepsOf, type Order, type Step} from "../timeline/steps.ts";
import {joinPages, type TimedNote, type Timeline} from "../timeline/timeline.ts";

export interface Piece {
  id: string;
  title: string;
  composer?: string;
  tempo: number;  // quarter notes per minute
  pages: Page[];
  gaps?: Gap[];
}
/** `number`: of the page in the whole piece, if some are left out. */
export interface Page { id: string; number?: number; picture: string; xml: string; layout: Layout }
/** A page that can't be practised yet. `before`: the index of the page that it stands before, or how many there are at the end. */
export interface Gap { id: string; number: number; before: number }
export type Hands = "both" | "right" | "left";

const HANDS: Hands[] = ["both", "right", "left"];

/** The lines of a page with their bar lines, and with the bars of the page on each: from `from` to before `to`. */
function linesOf(layout: Layout) {
  let count = 0;
  return layout.systems.map(({top, bottom, bars}) => ({top, bottom, from: count, to: count += bars.length - 1, edges: bars}));
}

export class Practice {
  #piece = $state.raw() as Piece;
  #pages = $state.raw<PageScore[]>([]);
  readonly #timeline: Timeline = $derived.by(() => joinPages(this.#pages, this.#piece.gaps?.map(gap => gap.before), !this.instrument.hands));
  #settings: Settings;
  #scores = new WeakMap<Page, PageScore>();  // so that only a new page is read when it joins
  readonly #ids: string[] = $derived.by(() => this.#piece.pages.map(page => page.id));
  readonly #rows: Row[] = $derived.by(() => [...new Set(this.#timeline.notes.map(note => note.row))]  // all: R, L, then the voices
    .sort((a, b) => "RLV".indexOf(a[0]) - "RLV".indexOf(b[0]) || a.localeCompare(b, "en", {numeric: true})));
  readonly hasVoice: boolean = $derived.by(() => this.#rows.some(row => row.startsWith("V")));
  readonly hasInstrument: boolean = $derived.by(() => this.#rows.some(row => !row.startsWith("V")));

  hands = $state<Hands>("both");
  #shown = $state(true);
  voice = $state(false);
  #loop = $state.raw<{from: Spot; to: Spot} | null>(null);
  sound = $state(true);
  metronome = $state(false);
  #pedal = $state(true);
  #pedalRule = $state<PedalRule>("harmony");
  #tempo = $state(100);
  #instrument = $state<InstrumentId>("piano");
  #sounds = $state.raw<PieceSettings["sounds"]>({});  // chosen for each instrument
  readonly #unit: number = $derived.by(() => tempoUnit(this.#timeline.bars[0]?.meter ?? {beats: 4, beatType: 4}).ticks / TICKS);  // in quarters
  readonly slowest: number = $derived.by(() => 30 * this.#unit);  // of the slider, in quarters
  #trying = false;
  #triedOrder = $state<Order>();
  // The step last gone to. It stays while the shown steps change, so that changing back returns to it.
  #chosen = $state.raw<Spot>();
  #moves = $state(0);

  readonly rows: Row[] = $derived.by(() => this.#rows.filter(row => {
    if (row.startsWith("V")) return this.voice;
    return !this.instrumentShown || !this.instrument.hands || this.hands === "both" || row === (this.hands === "right" ? "R" : "L");
  }));
  readonly steps: Step[] = $derived.by(() => stepsOf(this.timeline, this.loop ? "printed" : this.order, this.rows));
  readonly index: number = $derived.by(() => this.#chosen ? this.indexOf(this.#chosen) : 0);
  readonly #bars: {from: number; to: number} | null = $derived.by(() => {
    const from = this.#loop && this.placeOf(this.#loop.from)?.bar, to = this.#loop && this.placeOf(this.#loop.to)?.bar;
    return from == null || to == null ? null : {from: Math.min(from, to), to: Math.max(from, to)};
  });
  /** From when to when the sustain pedal is down, in printed time. */
  readonly pedalSpans: [number, number][] = $derived.by(() => this.pedal && this.instrument.pedal ? pedalSpans(this.timeline, this.pedalRule) : []);

  constructor(piece: Piece, settings: Settings) {
    this.#settings = settings;
    this.#join(piece);

    const saved = settings.forPiece(piece.id);
    this.#instrument = saved.instrument ?? guess(this.#pages);  // pages that join don't change it
    this.voice = !this.hasInstrument;  // else the screen would be empty
    const fastest = 200 * this.#unit;  // as on the slider
    this.#tempo = Math.min(Math.max(saved.tempo ?? (piece.tempo || 100), this.slowest), fastest);
    this.#pedal = saved.pedal ?? true;
    const marked = this.timeline.pedal !== null;
    this.#sounds = saved.sounds ?? {};
    this.#pedalRule = saved.pedalRule && (marked || saved.pedalRule !== "sheet") ? saved.pedalRule : defaultRule(this.timeline);
  }

  get piece() { return this.#piece; }
  get timeline() { return this.#timeline; }

  #join(piece: Piece) {
    this.#pages = piece.pages.map(page => {
      const score = this.#scores.get(page) ?? readPage(page.xml, page.layout);
      this.#scores.set(page, score);
      return score;
    });
    this.#piece = piece;
  }

  /**
   * Pages were read, read again, moved or deleted. Step and loop stay on their page and bar, or go to the nearest one
   * left, and all that was chosen stays. Those that didn't change should be the same objects as before.
   */
  setPages(pages: Page[], gaps: Gap[] = []) {
    const before = this.#ids, ids = pages.map(page => page.id), {step} = this;
    const page = step && before[this.timeline.bars[step.bar].page];
    const chosen = this.#chosen ?? (step && this.spotOf(step)), loop = this.#loop;
    this.#join({...this.#piece, pages, gaps});
    this.#chosen = chosen && nearestSpot(chosen, before, ids);
    this.#loop = loop && {from: nearestSpot(loop.from, before, ids), to: nearestSpot(loop.to, before, ids)};
    // The staff that counted as a hand can turn out to be the voice. Without it, nothing of the page would be shown.
    const here = page === undefined ? -1 : ids.indexOf(page);
    if (here >= 0 && !this.voice && !this.steps.some(step => this.timeline.bars[step.bar].page === here)) this.voice = true;
  }

  /** A place by its page and bar, for when pages change. */
  spotOf(place: Place): Spot { return spotOf(this.#timeline, this.#ids, place); }
  placeOf(spot: Spot): Place | null { return placeOf(this.#timeline, this.#ids, spot); }
  /** The index of the step at a spot, or of the next one. */
  indexOf(spot: Spot): number { return samePlace(this.steps, this.placeOf(spot)); }

  get order() { return this.#triedOrder ?? this.#settings.order; }
  set order(order: Order) {
    if (this.#trying) this.#triedOrder = order;
    else this.#settings.order = order;
  }
  /** Whether what belongs to the instrument is shown, as names and keyboard. Never without a part for it. */
  get instrumentShown() { return this.#shown && this.hasInstrument; }
  set instrumentShown(shown) { this.#shown = shown; }
  /** Bar indexes, both included; kept in order and within the piece. */
  get loop() { return this.#bars; }
  set loop(loop: {from: number; to: number} | null) {
    const {bars} = this.timeline;
    const at = (bar: number) => {
      const within = Math.min(Math.max(bar, 0), bars.length - 1);
      return this.spotOf({bar: within, pass: 0, from: bars[within].start});
    };
    this.#loop = loop && {from: at(loop.from), to: at(loop.to)};
  }
  get tempo() { return this.#tempo; }
  set tempo(tempo) { this.#tempo = tempo; this.#save({tempo}); }
  get pedal() { return this.#pedal; }
  set pedal(pedal) { this.#pedal = pedal; this.#save({pedal}); }
  get pedalRule() { return this.#pedalRule; }
  set pedalRule(pedalRule) { this.#pedalRule = pedalRule; this.#save({pedalRule}); }

  get instrument(): Instrument { return INSTRUMENTS[this.#instrument]; }
  setInstrument(instrument: InstrumentId) {
    this.#instrument = instrument;
    if (!this.hasInstrument) this.voice = true;  // else the screen would be empty
    this.#save({instrument});
  }
  get soundId(): SoundId { return this.#sounds?.[this.#instrument] ?? this.instrument.sounds[0]; }
  set soundId(sound) { this.#sounds = {...this.#sounds, [this.#instrument]: sound}; this.#save({sounds: this.#sounds}); }

  #save(values: PieceSettings) {
    if (!this.#trying) this.#settings.savePiece(this.piece.id, values);
  }

  /** From now on nothing is saved, until the returned function puts everything back as it is now. */
  tryOut(): () => void {
    const {hands, instrumentShown, voice, tempo, sound, metronome, pedal, pedalRule} = this, chosen = this.#chosen, loop = this.#loop;
    const instrument = this.#instrument, sounds = this.#sounds;
    this.#trying = true;
    return () => {
      Object.assign(this, {hands, instrumentShown, voice, tempo, sound, metronome, pedal, pedalRule});
      this.#instrument = instrument;
      this.#sounds = sounds;
      this.#chosen = chosen;
      this.#loop = loop;
      this.#triedOrder = undefined;
      this.#trying = false;
    };
  }

  get step(): Step | undefined {
    return this.steps[this.index];
  }

  /** The printed number of the bar, and which of its steps this is, from 1. */
  get place(): {bar: number; step: number} | null {
    const {steps, index} = this, step = steps[index];
    if (!step) return null;
    const first = steps.findIndex(other => other.bar === step.bar && other.pass === step.pass);
    return {bar: this.timeline.bars[step.bar].number, step: index - first + 1};
  }

  /** The page that is missing right after this bar. */
  gapAfter(bar: number): Gap | undefined {
    const {page, gap} = this.timeline.bars[bar];
    return gap && this.piece.gaps?.find(({before}) => before === page + 1);
  }

  /** The line a bar is on, with its page. */
  #lineWith({page, barOnPage}: Timeline["bars"][number]) {
    return {page, ...linesOf(this.piece.pages[page].layout).find(line => barOnPage < line.to)!};
  }

  /** The line of the sheet the current step is on. */
  get line(): {page: number; top: number; bottom: number} | null {
    return this.step ? this.lineOf(this.step.bar) : null;
  }

  /** The notes that sound on that line. */
  get lineNotes(): TimedNote[] {
    if (!this.step) return [];
    const {bars, notes} = this.timeline, {page, from, to} = this.#lineWith(bars[this.step.bar]);
    const onLine = bars.filter(bar => bar.page === page && bar.barOnPage >= from && bar.barOnPage < to);
    const start = onLine[0].start, last = onLine.at(-1)!, end = last.start + last.length;
    return notes.filter(note => note.start < end && note.end > start);
  }

  lineOf(bar: number): {page: number; top: number; bottom: number} {
    const {page, top, bottom} = this.#lineWith(this.timeline.bars[bar]);
    return {page, top, bottom};
  }

  /** Where the bars of the loop are on the sheet. */
  get loopPlaces(): {page: number; top: number; bottom: number; left: number; right: number}[] {
    if (!this.loop) return [];
    return this.timeline.bars.slice(this.loop.from, this.loop.to + 1).map(bar => {
      const {page, top, bottom, from, edges} = this.#lineWith(bar), onLine = bar.barOnPage - from;
      return {page, top, bottom, left: edges[onLine], right: edges[onLine + 1]};
    });
  }

  select(index: number) {
    const step = this.steps[index];
    if (step) this.#chosen = this.spotOf(step);
  }

  /** Counts the steps back and forward, also those at either end of the piece that lead nowhere. */
  get moves() { return this.#moves; }

  forward() { this.#move(1); }
  back() { this.#move(-1); }

  #move(by: 1 | -1) {
    this.#moves++;
    const {steps, index} = this;
    if (!this.loop) return this.select(index + by);
    const {from, to} = this.loop;
    const inside = steps.flatMap((step, i) => step.bar >= from && step.bar <= to ? [i] : []);
    if (!inside.length) return;
    const here = inside.indexOf(index);
    const next = here < 0 ? (by > 0 ? 0 : inside.length - 1) : (here + by + inside.length) % inside.length;
    this.select(inside[next]);
  }

  /** To the step at a point of a page's picture, x and y from 0 to 1. */
  goTo(page: number, x: number, y: number) {
    const shown = this.piece.pages[page];
    if (!shown) return;
    const away = (line: {top: number; bottom: number}) => Math.max(line.top - y, y - line.bottom, 0);
    const line = linesOf(shown.layout).reduce((best, next) => away(next) < away(best) ? next : best);

    const {bars} = this.timeline, {steps} = this;
    const before = bars.filter(bar => bar.page < page).length, onPage = bars.filter(bar => bar.page === page).length;
    const first = before + Math.min(line.from, onPage), end = before + Math.min(line.to, onPage);  // a line can have no bars
    const printed = steps.filter(step => step.pass === 0);
    const here = printed.filter(step => step.bar >= first && step.bar < end);
    const step = here.length ?
      here.reduce((best, next) => Math.abs(next.x - x) < Math.abs(best.x - x) ? next : best) :
      printed.find(step => step.bar >= end) ?? printed.findLast(step => step.bar < first);
    if (step) this.select(steps.indexOf(step));
  }

  toggleLoop() {
    const bar = this.step?.bar ?? 0;
    this.loop = this.loop ? null : {from: bar, to: Math.min(bar + 1, this.timeline.bars.length - 1)};
  }

  nextHands() {
    this.hands = HANDS[(HANDS.indexOf(this.hands) + 1) % HANDS.length];
  }
}
