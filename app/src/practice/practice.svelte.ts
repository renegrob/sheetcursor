// The state of the practice screen, and what the controls do.
import {readPage} from "../score/read.ts";
import {TICKS, type Layout, type Row} from "../score/types.ts";
import type {PieceSettings, Settings} from "../settings/settings.svelte.ts";
import {tempoUnit} from "../timeline/beats.ts";
import {defaultRule, pedalSpans, type PedalRule} from "../timeline/pedal.ts";
import {samePlace, stepsOf, type Order, type Step} from "../timeline/steps.ts";
import {joinPages, type TimedNote, type Timeline} from "../timeline/timeline.ts";

export interface Piece {
  id: string;
  title: string;
  composer?: string;
  tempo: number;  // quarter notes per minute
  pages: {picture: string; xml: string; layout: Layout}[];
}
export type Hands = "both" | "right" | "left";

const HANDS: Hands[] = ["both", "right", "left"];

/** The lines of a page with their bar lines, and with the bars of the page on each: from `from` to before `to`. */
function linesOf(layout: Layout) {
  let count = 0;
  return layout.systems.map(({top, bottom, bars}) => ({top, bottom, from: count, to: count += bars.length - 1, edges: bars}));
}

export class Practice {
  readonly piece: Piece;
  readonly timeline: Timeline;
  readonly hasVoice: boolean;
  readonly hasPiano: boolean;
  #settings: Settings;
  #rows: Row[];  // all that the piece has: R, L, then the voices

  hands = $state<Hands>("both");
  #piano = $state(true);
  voice = $state(false);
  #loop = $state<{from: number; to: number} | null>(null);
  sound = $state(true);
  metronome = $state(false);
  #pedal = $state(true);
  #pedalRule = $state<PedalRule>("harmony");
  #tempo = $state(100);
  readonly slowest: number;  // of the slider, in quarters
  #trying = false;
  #triedOrder = $state<Order>();
  // The step last gone to. It stays while the shown steps change, so that changing back returns to it.
  #chosen = $state.raw<Step>();
  #moves = $state(0);

  readonly rows: Row[] = $derived.by(() => this.#rows.filter(row => {
    if (row.startsWith("V")) return this.voice;
    return !this.piano || this.hands === "both" || row === (this.hands === "right" ? "R" : "L");
  }));
  readonly steps: Step[] = $derived.by(() => stepsOf(this.timeline, this.loop ? "printed" : this.order, this.rows));
  readonly index: number = $derived.by(() => samePlace(this.steps, this.#chosen));
  /** From when to when the sustain pedal is down, in printed time. */
  readonly pedalSpans: [number, number][] = $derived.by(() => this.pedal ? pedalSpans(this.timeline, this.pedalRule) : []);

  constructor(piece: Piece, settings: Settings) {
    this.piece = piece;
    this.#settings = settings;
    this.timeline = joinPages(piece.pages.map(page => readPage(page.xml, page.layout)));
    this.#rows = [...new Set(this.timeline.notes.map(note => note.row))]
      .sort((a, b) => "RLV".indexOf(a[0]) - "RLV".indexOf(b[0]) || a.localeCompare(b, "en", {numeric: true}));
    this.hasVoice = this.#rows.some(row => row.startsWith("V"));
    this.hasPiano = this.#rows.some(row => !row.startsWith("V"));
    this.voice = !this.hasPiano;  // else the screen would be empty

    const saved = settings.forPiece(piece.id);
    const unit = tempoUnit(this.timeline.bars[0]?.meter ?? {beats: 4, beatType: 4}).ticks / TICKS;  // in quarters
    const fastest = 200 * unit;  // as on the slider
    this.slowest = 30 * unit;
    this.#tempo = Math.min(Math.max(saved.tempo ?? (piece.tempo || 100), this.slowest), fastest);
    this.#pedal = saved.pedal ?? true;
    const marked = this.timeline.pedal !== null;
    this.#pedalRule = saved.pedalRule && (marked || saved.pedalRule !== "sheet") ? saved.pedalRule : defaultRule(this.timeline);
  }

  get order() { return this.#triedOrder ?? this.#settings.order; }
  set order(order: Order) {
    if (this.#trying) this.#triedOrder = order;
    else this.#settings.order = order;
  }
  /** Whether the names, the choice of hands and the keyboard are shown. Never without a part for the piano. */
  get piano() { return this.#piano && this.hasPiano; }
  set piano(piano) { this.#piano = piano; }
  /** Bar indexes, both included; kept in order and within the piece. */
  get loop() { return this.#loop; }
  set loop(loop) {
    const within = (bar: number) => Math.min(Math.max(bar, 0), this.timeline.bars.length - 1);
    this.#loop = loop && {from: within(Math.min(loop.from, loop.to)), to: within(Math.max(loop.from, loop.to))};
  }
  get tempo() { return this.#tempo; }
  set tempo(tempo) { this.#tempo = tempo; this.#save({tempo}); }
  get pedal() { return this.#pedal; }
  set pedal(pedal) { this.#pedal = pedal; this.#save({pedal}); }
  get pedalRule() { return this.#pedalRule; }
  set pedalRule(pedalRule) { this.#pedalRule = pedalRule; this.#save({pedalRule}); }

  #save(values: PieceSettings) {
    if (!this.#trying) this.#settings.savePiece(this.piece.id, values);
  }

  /** From now on nothing is saved, until the returned function puts everything back as it is now. */
  tryOut(): () => void {
    const {hands, piano, voice, loop, tempo, sound, metronome, pedal, pedalRule} = this, chosen = this.#chosen;
    this.#trying = true;
    return () => {
      Object.assign(this, {hands, piano, voice, loop, tempo, sound, metronome, pedal, pedalRule});
      this.#chosen = chosen;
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
    if (step) this.#chosen = step;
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
