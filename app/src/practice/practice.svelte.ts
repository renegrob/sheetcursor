// The state of the practice screen, and what the controls do.
import {guess, INSTRUMENTS, type Instrument, type InstrumentId, type SoundId} from "../instruments/instruments.ts";
import type {Edit} from "../score/correct.ts";
import {readPage} from "../score/read.ts";
import {TICKS, type Bar, type Layout, type Note, type PageScore, type Row} from "../score/types.ts";
import type {PieceSettings, Settings} from "../settings/settings.svelte.ts";
import {tempoUnit} from "../timeline/beats.ts";
import {defaultRule, pedalSpans, type PedalRule} from "../timeline/pedal.ts";
import {pausesOf, type Pause} from "../timeline/pauses.ts";
import {nearestSpot, placeOf, spotOf, type Place, type Spot} from "../timeline/spots.ts";
import {samePlace, stepsOf, type Order, type Step} from "../timeline/steps.ts";
import {areSingle, joinPages, stavesOf, type TimedNote, type Timeline} from "../timeline/timeline.ts";

/** `line`: 1 has the notes, those above it 0 and below, and those from 2 on are tablature. `number`: counted on the page. */
interface Choice { line: number; number: number; tab: boolean }
export interface Line extends Choice { on: boolean; neck: boolean }

export interface Piece {
  id: string;
  title: string;
  composer?: string;
  tempo: number;  // quarter notes per minute
  pages: Page[];
  gaps?: Gap[];
}
/** `number`: of the page in the whole piece, if some are left out. `edits`: what the user has corrected. */
export interface Page { id: string; number?: number; picture: string; xml: string; layout: Layout; edits?: Edit[] }
/** A page that can't be practised yet. `before`: the index of the page that it stands before, or how many there are at the end. */
export interface Gap { id: string; number: number; before: number }
/** A bar on the picture of its page, as fractions of it. */
export interface BarBox { page: number; top: number; bottom: number; left: number; right: number }
export type Hands = "both" | "right" | "left";

const HANDS: Hands[] = ["both", "right", "left"];

/** The lines of a page with their bar lines, and with the bars of the page on each: from `from` to before `to`. */
function linesOf(layout: Layout) {
  let count = 0;
  return layout.systems.map(({top, bottom, bars, staves, lines = []}) => ({top, bottom, staves, lines, from: count, to: count += bars.length - 1, edges: bars}));
}

export class Practice {
  #piece = $state.raw() as Piece;
  #pages = $state.raw<PageScore[]>([]);
  readonly #timeline: Timeline = $derived.by(() => joinPages(this.#pages, this.#piece.gaps?.map(gap => gap.before), {line: this.instrument.hands ? null : this.played}));
  #settings: Settings;
  #scores = new WeakMap<Page, PageScore>();  // so that only a new page is read when it joins
  #scans = new WeakMap<Layout, PageScore>();  // corrected pages as they were read
  readonly #ids: string[] = $derived.by(() => this.#piece.pages.map(page => page.id));
  readonly #rows: Row[] = $derived.by(() => [...new Set(this.#timeline.notes.map(note => note.row))]  // all: R, L, then the voices
    .sort((a, b) => "RLV".indexOf(a[0]) - "RLV".indexOf(b[0]) || a.localeCompare(b, "en", {numeric: true})));
  readonly hasVoice: boolean = $derived.by(() => this.#rows.some(row => row.startsWith("V")));
  readonly hasInstrument: boolean = $derived.by(() => this.#rows.some(row => !row.startsWith("V")));

  hands = $state<Hands>("both");
  #shown = $state(true);
  voice = $state(false);
  correcting = $state(false);  // the steps then go along the page, unless it plays
  playing = $state(false);  // set by the player
  #loop = $state.raw<{from: Spot; to: Spot} | null>(null);
  sound = $state(true);
  metronome = $state(false);
  #pedal = $state(true);
  #pedalRule = $state<PedalRule>("harmony");
  #tempo = $state(100);
  #instrument = $state<InstrumentId>("piano");
  #played = $state<number>();
  #on = $state.raw<number[]>([]);  // the lines that are shown and heard, also without the one on the neck
  /** The lines to choose from, empty where there is no choice. */
  readonly choices: Choice[] = $derived.by(() => {
    if (this.instrument.hands) return [];
    const staves = stavesOf(this.#pages), notes = !this.#hasNotes ? 0 : areSingle(this.#pages) ? staves : 1;
    const all = Array.from({length: notes + this.#tabs}, (_, i) => ({line: i + 2 - notes, number: i + 1 + staves - notes, tab: i >= notes}));
    return this.#tabs && all.length > 1 ? all : [];
  });
  readonly #tabs: number = $derived.by(() => Math.max(0, ...this.#pages.map(({parts, lines = parts.length}) => parts.length - lines)));
  readonly #hasNotes: boolean = $derived.by(() => this.#pages.some(({notes, lines = Infinity}) => notes.some(({part}) => part < lines)));
  #sounds = $state.raw<PieceSettings["sounds"]>({});  // chosen for each instrument
  readonly #unit: number = $derived.by(() => tempoUnit(this.#timeline.bars[0]?.meter ?? {beats: 4, beatType: 4}).ticks / TICKS);  // in quarters
  readonly slowest: number = $derived.by(() => 30 * this.#unit);  // of the slider, in quarters
  #trying = false;
  #triedOrder = $state<Order>();
  // The step last gone to. It stays while the shown steps change, so that changing back returns to it.
  #chosen = $state.raw<Spot>();
  #moves = $state(0);
  #pause = $state.raw<Spot | null>(null);  // the one that the player has reached

  readonly rows: Row[] = $derived.by(() => this.#rows.filter(row => {
    if (row.startsWith("V")) return this.lines.length ? !!this.#lineOfVoice(row)?.on : this.voice;
    return !this.instrumentShown || !this.instrument.hands || this.hands === "both" || row === (this.hands === "right" ? "R" : "L");
  }));
  readonly steps: Step[] = $derived.by(() => stepsOf(this.timeline, this.loop || this.correcting && !this.playing ? "printed" : this.order, this.rows));
  readonly index: number = $derived.by(() => this.#chosen ? this.indexOf(this.#chosen) : 0);
  /** Where nothing shown sounds. */
  readonly pauses: Pause[] = $derived.by(() => pausesOf(this.timeline, this.rows, bar => this.boxOf(bar)));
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
    this.#played = saved.line;
    this.#on = saved.lines ?? [];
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
      const score = this.#scores.get(page) ?? readPage(page.xml, page.layout, page.edits);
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
    const chosen = this.#chosen ?? (step && this.spotOf(step)), loop = this.#loop, tabs = this.#tabs;
    this.#join({...this.#piece, pages, gaps});
    if (!tabs && this.#tabs && !this.#settings.forPiece(this.piece.id).instrument) this.#instrument = guess(this.#pages);  // its tablature was read just now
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
  /** The line that the instrument plays, by its number in `choices`. One that was chosen before may still have to be read. */
  get played(): number { return this.choices.find(({line}) => line === this.#played)?.line ?? (this.#hasNotes || !this.#tabs ? 1 : 2); }
  /** It is then on too, and so are those that were. */
  set played(line) { this.#setLines(line, [...this.#linesOn(), line]); }
  /** The choices, with those that are shown and heard. One of these is on the neck. */
  readonly lines: Line[] = $derived.by(() => this.choices.map(choice => {
    const neck = choice.line === this.played;
    return {...choice, neck, on: neck || this.#on.includes(choice.line)};
  }));
  /** Switches a line on or off. The last one stays on, and if the one on the neck goes, another one takes its place. */
  toggleLine(line: number) {
    const on = this.#linesOn(), left = on.filter(other => other !== line);
    if (left.length) this.#setLines(line === this.played ? left[0] : this.played, left.length < on.length ? left : [...on, line]);
  }
  #linesOn() { return this.lines.filter(({on}) => on).map(({line}) => line); }
  #setLines(line: number, on: number[]) {
    this.#played = line;
    this.#on = [...new Set(on)].sort((a, b) => a - b);
    this.#save({line, lines: this.#on});
  }
  /** The line of a voice. Where the instrument can't play each staff by itself, those above belong to the first line. */
  #lineOfVoice(row: Row) { return this.lines.find(({number}) => number >= Number(row.slice(1))); }
  get soundId(): SoundId { return this.#sounds?.[this.#instrument] ?? this.instrument.sounds[0]; }
  set soundId(sound) { this.#sounds = {...this.#sounds, [this.#instrument]: sound}; this.#save({sounds: this.#sounds}); }

  #save(values: PieceSettings) {
    if (!this.#trying) this.#settings.savePiece(this.piece.id, values);
  }

  get trying() { return this.#trying; }
  /** From now on nothing is saved, until the returned function puts everything back as it is now. */
  tryOut(): () => void {
    const {hands, instrumentShown, voice, tempo, sound, metronome, pedal, pedalRule} = this, chosen = this.#chosen, loop = this.#loop;
    const instrument = this.#instrument, sounds = this.#sounds, played = this.#played, on = this.#on;
    this.#trying = true;
    return () => {
      Object.assign(this, {hands, instrumentShown, voice, tempo, sound, metronome, pedal, pedalRule});
      this.#instrument = instrument;
      this.#sounds = sounds;
      this.#played = played;
      this.#on = on;
      this.#chosen = chosen;
      this.#loop = loop;
      this.#triedOrder = undefined;
      this.#trying = false;
    };
  }

  get step(): Step | undefined {
    return this.steps[this.index];
  }
  /** What the screen shows: the current step, or while it plays the pause after it, where nothing is struck. */
  readonly here: Step | undefined = $derived.by(() => {
    const {step} = this, place = this.#pause && this.placeOf(this.#pause), pause = place && this.pauses.find(({bar, from}) => bar === place.bar && from === place.from);
    return step && pause ? {...step, ...pause, pass: place.pass, struck: [], held: [], grace: []} : step;
  });
  /** The player has reached a pause, or null when it is over. */
  pauseAt(spot: Spot | null) { this.#pause = spot; }

  /** The printed number of the bar, and which of its steps this is, from 1, or null on a pause. */
  get place(): {bar: number; step: number | null} | null {
    const {steps, index, here} = this, step = steps[index];
    if (!step || !here) return null;
    if (here !== step) return {bar: this.timeline.bars[here.bar].number, step: null};
    const first = steps.findIndex(other => other.bar === step.bar && other.pass === step.pass);
    return {bar: this.timeline.bars[step.bar].number, step: index - first + 1};
  }

  /** The page that is missing right after this bar. */
  gapAfter(bar: number): Gap | undefined {
    const {page, gap} = this.timeline.bars[bar];
    return gap && this.piece.gaps?.find(({before}) => before === page + 1);
  }

  /** The notes and bars of a page as they are printed, or corrected. */
  notesOn(page: number): Note[] { return this.#pages[page].notes; }
  printed(page: number, source: number): Note | undefined { return this.notesOn(page).find(note => note.source === source); }
  printedBar(page: number, bar: number): Bar { return this.#pages[page].bars[bar]; }

  /** The line a bar is on, with its page: of its system the part that the instrument plays, or the notes where that is missing. */
  #lineWith({page, barOnPage}: Timeline["bars"][number]) {
    const line = linesOf(this.piece.pages[page].layout).find(line => barOnPage < line.to)!;
    return {page, ...line, ...(!this.instrument.hands && line.lines[this.played - 2])};
  }

  /** The line of the sheet with the current place. Where lines are switched on and off, from the first band to the last. */
  get line(): {page: number; top: number; bottom: number} | null {
    const {bands} = this;
    return !this.here ? null : !this.lines.length ? this.lineOf(this.here.bar) : {...this.lineOf(this.here.bar), top: bands[0].top, bottom: bands.at(-1)!.bottom};
  }

  /** Where each of `lines` stands at the current place. One that isn't there is left out. Staves of notes share the space above
   * the first line of tablature, also with one below them that only tells their places. */
  get linePlaces(): (Line & {top: number; bottom: number})[] {
    if (!this.here) return [];
    const {page, barOnPage} = this.timeline.bars[this.here.bar], {top, bottom, lines} = linesOf(this.piece.pages[page].layout).find(line => barOnPage < line.to)!;
    const staves = this.lines.filter(({tab}) => !tab).length, end = Math.min(bottom, ...lines.flatMap(line => line ? [line.top] : [])), each = (end - top) / staves;
    return this.lines.flatMap((line, i) => {
      const place = line.tab ? lines[line.line - 2] : {top: top + i * each, bottom: i === staves - 1 ? end : top + (i + 1) * each};
      return place ? [{...line, top: place.top, bottom: place.bottom}] : [];
    });
  }

  /** Each staff at the current place, and whether its row is shown. Empty if nobody knows where they are. */
  get #staffPlaces(): {on: boolean; top: number; bottom: number}[] {
    const {page, barOnPage} = this.timeline.bars[this.here!.bar], rows = this.timeline.rows[page].flat();
    const {staves} = linesOf(this.piece.pages[page].layout).find(line => barOnPage < line.to)!;
    return staves?.length === rows.length ? staves.map((staff, i) => ({...staff, on: this.rows.includes(rows[i])})) : [];
  }

  /** Where the band is: on each line or staff that is on, in one piece where they follow each other. */
  get bands(): {top: number; bottom: number}[] {
    if (!this.here) return [];
    const bands: {top: number; bottom: number}[] = [];
    let before = false;
    for (const {on, top, bottom} of this.lines.length ? this.linePlaces : this.#staffPlaces) {
      if (on && before) bands.at(-1)!.bottom = bottom;
      else if (on) bands.push({top, bottom});
      before = on;
    }
    return bands.length ? bands : [this.lineOf(this.here.bar)];
  }

  /** The notes that sound on that line. */
  get lineNotes(): TimedNote[] {
    if (!this.here) return [];
    const {bars, notes} = this.timeline, {page, from, to} = this.#lineWith(bars[this.here.bar]);
    const onLine = bars.filter(bar => bar.page === page && bar.barOnPage >= from && bar.barOnPage < to);
    const start = onLine[0].start, last = onLine.at(-1)!, end = last.start + last.length;
    return notes.filter(note => note.start < end && note.end > start);
  }

  lineOf(bar: number): {page: number; top: number; bottom: number} {
    const {page, top, bottom} = this.#lineWith(this.timeline.bars[bar]);
    return {page, top, bottom};
  }

  /** Where the bars of the loop are on the sheet. */
  get loopPlaces(): BarBox[] {
    return this.loop ? this.timeline.bars.slice(this.loop.from, this.loop.to + 1).map(bar => this.#boxOf(bar)) : [];
  }
  boxOf(bar: number): BarBox { return this.#boxOf(this.timeline.bars[bar]); }
  #boxOf(bar: Timeline["bars"][number]): BarBox {
    const {page, top, bottom, from, edges} = this.#lineWith(bar), onLine = bar.barOnPage - from;
    return {page, top, bottom, left: edges[onLine], right: edges[onLine + 1]};
  }

  /** The repeat signs that the user has changed: where they stand, and how often the passage is played. 1 or 0 times: a start, or none here. */
  readonly changedSigns: {page: number; x: number; top: number; bottom: number; end: boolean; times: number}[] = $derived.by(() =>
    this.timeline.bars.flatMap(({page, barOnPage, printed}, bar) => {
      const {xml, layout, edits} = this.#piece.pages[page];
      if (!edits?.some(({kind}) => kind === "repeat")) return [];
      const scan = this.#scans.get(layout) ?? readPage(xml, layout), {repeatStart, repeatEnd} = scan.bars[barOnPage];
      this.#scans.set(layout, scan);
      const {left, right, top, bottom} = this.boxOf(bar);
      return [
        ...(printed.repeatStart !== repeatStart ? [{page, x: left, top, bottom, end: false, times: printed.repeatStart ? 1 : 0}] : []),
        ...(printed.repeatEnd !== repeatEnd ? [{page, x: right, top, bottom, end: true, times: printed.repeatEnd}] : []),
      ];
    }));

  select(index: number) {
    const step = this.steps[index];
    if (!step) return;
    this.#chosen = this.spotOf(step);
    this.#pause = null;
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

  /** The bars of the piece on the line nearest to a point of a page's picture, from `first` to before `end`, and where their edges are. */
  #barsAt(page: number, y: number) {
    const {bars} = this.timeline, away = ({top, bottom, lines}: ReturnType<typeof linesOf>[number]) => Math.min(...[{top, bottom}, ...lines].map(line => line ? Math.max(line.top - y, y - line.bottom, 0) : 1));
    const line = linesOf(this.piece.pages[page].layout).reduce((best, next) => away(next) < away(best) ? next : best);
    const before = bars.filter(bar => bar.page < page).length, onPage = bars.filter(bar => bar.page === page).length;
    return {first: before + Math.min(line.from, onPage), end: before + Math.min(line.to, onPage), edges: line.edges};  // a line can have no bars
  }

  /** The bar at a point of a page's picture, x and y from 0 to 1. */
  barAt(page: number, x: number, y: number): number | null {
    if (!this.piece.pages[page]) return null;
    const {first, end, edges} = this.#barsAt(page, y);
    return first < end ? Math.min(first + Math.max(edges.findLastIndex(edge => edge <= x), 0), end - 1) : null;
  }

  /** To the step at a point of a page's picture, x and y from 0 to 1. */
  goTo(page: number, x: number, y: number) {
    if (!this.piece.pages[page]) return;
    const {steps} = this, {first, end} = this.#barsAt(page, y), printed = steps.filter(step => step.pass === 0);
    const here = printed.filter(step => step.bar >= first && step.bar < end);
    const step = here.length ?
      here.reduce((best, next) => Math.abs(next.x - x) < Math.abs(best.x - x) ? next : best) :
      printed.find(step => step.bar >= end) ?? printed.findLast(step => step.bar < first);
    if (step) this.select(steps.indexOf(step));
  }

  /** To the first step of a bar, or the next one after it. `source`: as in Bar. */
  goToBar(page: number, source: number) {
    const bar = this.timeline.bars.findIndex(bar => bar.page === page && bar.printed.source === source);
    const step = this.steps.findIndex(step => step.bar >= bar && step.pass === 0);
    if (bar >= 0 && step >= 0 && this.step?.bar !== bar) this.select(step);
  }

  /** To where a note starts, the first time through a repeat if it isn't here. Its row is shown if it wasn't. */
  goToNote({id, row}: TimedNote) {
    if (!this.rows.includes(row)) {
      const line = row.startsWith("V") && this.#lineOfVoice(row);
      if (line) this.toggleLine(line.line);
      else if (row.startsWith("V")) this.voice = true;
      else [this.hands, this.instrumentShown] = ["both", true];
    }
    const {steps, step} = this, starts = ({struck, grace}: Step) => [...struck, ...grace].some(note => note.id === id);
    const here = steps.findIndex(other => other.pass === step?.pass && starts(other));
    this.select(here >= 0 ? here : steps.findIndex(starts));
  }

  toggleLoop() {
    const bar = this.step?.bar ?? 0;
    this.loop = this.loop ? null : {from: bar, to: Math.min(bar + 1, this.timeline.bars.length - 1)};
  }

  nextHands() {
    this.hands = HANDS[(HANDS.indexOf(this.hands) + 1) % HANDS.length];
  }
}
