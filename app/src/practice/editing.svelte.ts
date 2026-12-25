// Correcting notes: which one is picked, and what the correcting bar, the keys and the instrument do to it.
import {sounding} from "../instruments/instruments.ts";
import type {Edit} from "../score/correct.ts";
import {midi} from "../score/read.ts";
import {TICKS, type Note, type Row} from "../score/types.ts";
import type {Doubt} from "../timeline/doubts.ts";
import type {Step} from "../timeline/steps.ts";
import type {TimedNote} from "../timeline/timeline.ts";
import type {Practice} from "./practice.svelte.ts";

type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type Action = Without<Edit, "when">;
type Pitch = Pick<Note, "step" | "alter" | "octave">;
type Source = TimedNote["sources"][number];
type Picked = Source & {row: Row};
export type Corrected = {id: string; edits: Edit[]}[];

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;
const SHARPS = "FCGDAEB", LOWEST = 12, HIGHEST = 127;  // as MIDI numbers
const SHORT = TICKS / 4;  // a sixteenth: how far a note moves at once

/** With the sign that the key gives this letter. `position`: on the staff, counted from C0. */
function inKey(position: number, fifths: number): Pitch {
  const step = LETTERS[position % 7], order = SHARPS.indexOf(step);
  return {step, octave: Math.floor(position / 7), alter: order < fifths ? 1 : 6 - order < -fifths ? -1 : 0};
}
const positionOf = ({step, octave}: Pitch) => LETTERS.indexOf(step) + 7 * octave;

/** A natural note without a sign, and any other with a sharp, or a flat where the key has flats. */
function spelled(pitch: number, fifths: number): Pitch {
  const alters = [0, fifths < 0 ? -1 : 1];
  return alters.flatMap(alter => LETTERS.map((step): Pitch => ({step, alter, octave: Math.floor(pitch / 12) - 1}))).find(note => midi(note) === pitch)!;
}

export class Editing {
  readonly #p: Practice;
  #change: (pages: Corrected, heard: boolean) => void;
  #on = $state(false);
  /** `id`: of its page, as others may join before that. `from`: when the step starts at which it was picked, counted from the page's start.
   * Later a note that is held on is no longer meant. */
  #picked = $state.raw<{id: string; source: number; row: Row; from?: number} | null>(null);
  #tapped = $state.raw<{bar: number; page: string; index: number; moves: number} | null>(null);  // a bar without notes. `bar`: on its page

  /** `change` shows the pages with these edits at once, and stores them. `heard`: something sounds different now. */
  constructor(practice: Practice, change: (pages: Corrected, heard: boolean) => void) {
    this.#p = practice;
    this.#change = (pages, heard) => { if (!practice.trying) change(pages, heard); };  // the tour only shows it
  }

  get on() { return this.#on; }
  /** Shows the instrument, if there is one: a tap there sets the pitch. */
  set on(on) {
    this.#on = on;
    this.#p.correcting = on;
    this.#tapped = null;
    if (on) this.#p.instrumentShown = true;
  }

  /** The index of a bar without notes that was tapped, until the place changes. */
  readonly emptyBar: number | null = $derived.by(() => {
    const p = this.#p, tapped = this.#tapped;
    if (!tapped || tapped.index !== p.index || tapped.moves !== p.moves) return null;
    const bar = p.timeline.bars.findIndex(({page, barOnPage}) => p.piece.pages[page].id === tapped.page && barOnPage === tapped.bar);
    return bar < 0 || p.steps.some(step => step.bar === bar) ? null : bar;
  });

  /** The picked note. It goes along with the step, in the same row if that has one there. */
  readonly note: TimedNote | null = $derived.by(() => {
    const {step} = this.#p, picked = this.#pickedNow;
    if (!this.on || !step || this.emptyBar !== null) return null;
    const struck = step.struck.toSorted((a, b) => midi(a) - midi(b));
    return [...struck, ...step.grace, ...(this.#picked?.from === this.#onPage(step) ? step.held : [])].find(note => picked && isIn(note, picked)) ??
      struck.find(note => note.row === picked?.row) ?? struck.find(note => note.row === "R") ?? struck[0] ?? null;
  });

  pick(note: TimedNote) { this.#pick({...note.sources[0], row: note.row}, this.#p.step && this.#onPage(this.#p.step)); }

  #pick(picked: Picked | null, from?: number) {
    this.#picked = picked && {id: this.#p.piece.pages[picked.page]?.id ?? "", source: picked.source, row: picked.row, from};
  }
  get #pickedNow(): Picked | null {
    const picked = this.#picked;
    return picked && {page: this.#p.piece.pages.findIndex(({id}) => id === picked.id), source: picked.source, row: picked.row};
  }
  #onPage({bar, from}: Step): number {
    const {bars} = this.#p.timeline;
    return from - bars.find(({page}) => page === bars[bar].page)!.start;
  }

  /** A tap on the sheet. */
  goTo(page: number, x: number, y: number) {
    const bar = this.#p.barAt(page, x, y);
    this.#p.goTo(page, x, y);
    if (bar !== null) this.#tap(bar);
  }

  goToDoubt({bar, note}: Doubt) {
    const p = this.#p, {page, printed} = p.timeline.bars[bar];
    if (note) {
      p.goToNote(note);
      this.pick(note);
    } else p.goToBar(page, printed.source);
    this.#tap(bar);
  }

  #tap(bar: number) {
    const p = this.#p, {page, barOnPage} = p.timeline.bars[bar];
    this.#tapped = p.steps.some(step => step.bar === bar) ? null : {bar: barOnPage, page: p.piece.pages[page].id, index: p.index, moves: p.moves};
  }

  // What the picked note can do. A grace note has no length and time of its own, and a tied one has the length of all its notes.
  readonly #timed: TimedNote | null = $derived.by(() => this.note?.graceTo === undefined ? this.note : null);
  readonly tied: boolean = $derived.by(() => (this.note?.sources.length ?? 0) > 1);
  readonly canSetLength: boolean = $derived.by(() => !!this.#timed && !this.tied);
  readonly canMove: boolean = $derived.by(() => !!this.#timed);
  readonly canMoveEarlier: boolean = $derived.by(() => !!this.#timed && this.#timed.start > this.#earliest(this.#timed));
  readonly canAdd: boolean = $derived.by(() => !!this.#timed || this.emptyBar !== null);
  readonly canSetHand: boolean = $derived.by(() => !!this.note && !this.note.row.startsWith("V") && this.#p.instrument.hands);
  readonly canTie: boolean = $derived.by(() => this.tied || this.#next !== null);
  /** To one more note. */
  readonly canTieOn: boolean = $derived.by(() => this.tied && this.#next !== null);
  /** The note that the picked one can be tied to. */
  readonly #next: TimedNote | null = $derived.by(() => {
    const note = this.#timed;
    return note && (this.#p.timeline.notes.find(next =>
      next.start === note.end && next.row === note.row && midi(next) === midi(note) && next.graceTo === undefined && next !== note) ?? null);
  });

  /** The key in force at a bar, as sharps, or flats below 0. */
  #keyAt(bar: number): number { return this.#p.timeline.bars.slice(0, bar + 1).findLast(({printed}) => printed.key !== null)?.printed.key ?? 0; }

  /** `heard`: the MIDI number of what is to sound. `string`: of the neck, where it was tapped. */
  setPitch(heard: number, string?: number) {
    if (this.emptyBar !== null) return this.#addIn(this.emptyBar, heard);
    const {note} = this;
    if (!note) return;
    const written = heard + midi(note) - sounding(note, this.#p.instrument);
    this.#setPitch(note, written === midi(note) ? note : spelled(written, this.#keyAt(note.bar)), string);
  }

  /** To the next line or space. */
  stepBy(by: 1 | -1) {
    if (this.note) this.#setPitch(this.note, inKey(Math.max(0, positionOf(this.note) + by), this.#keyAt(this.note.bar)));
  }

  setAlter(alter: -1 | 0 | 1) {
    if (this.note) this.#setPitch(this.note, {...this.note, alter});
  }

  #setPitch(note: TimedNote, pitch: Pitch | undefined, string = pitch && midi(pitch) === midi(note) ? note.string : undefined) {
    if (!pitch || midi(pitch) < LOWEST || midi(pitch) > HIGHEST) return;
    const {step, alter, octave} = pitch;
    if (step === note.step && alter === note.alter && octave === note.octave && string === note.string) return;
    this.#apply(note.sources.map(({page, source}) => [page, {kind: "pitch", note: source, step, alter, octave, ...(string !== undefined && {string})}]));
  }

  /** The notes after it move along. */
  setLength(length: number) {
    if (!this.canSetLength || this.note!.length === length) return;
    const [{page, source}] = this.note!.sources;
    this.#apply([[page, {kind: "length", note: source, length}]]);
  }

  /** To the next sixteenth of the bar, or where a note of another row starts, if that is nearer. All that follows in its voice moves along. */
  moveBy(by: 1 | -1) {
    const note = this.#timed;
    if (!note || by < 0 && !this.canMoveEarlier) return;
    const {start} = this.#p.timeline.bars[note.bar], at = note.start - start, grid = (by > 0 ? Math.floor(at / SHORT) + 1 : Math.ceil(at / SHORT) - 1) * SHORT;
    const others = this.#p.timeline.notes.filter(other => other.bar === note.bar && other.row !== note.row).map(other => other.start - start);
    const ahead = [grid, ...others].filter(other => (other - at) * by > 0);
    const to = by > 0 ? Math.min(...ahead) : Math.max(this.#earliest(note) - start, ...ahead);
    const [{page, source}] = note.sources;
    this.#apply([[page, {kind: "move", note: source, by: to - at}]]);
  }

  /** Where the note before it in its voice ends, or the bar begins. */
  #earliest(note: TimedNote): number {
    const {start} = this.#p.timeline.bars[note.bar], [{page, source}] = note.sources, one = this.#p.printed(page, source)!;
    const before = this.#p.notesOn(page).filter(other => isInVoice(one, other) && other.at < one.at);
    return start + Math.max(0, ...before.map(other => other.at + other.length));
  }

  /** `wholeLoop`: for all notes of its row in the bars of the loop. */
  setHand(hand: "R" | "L", wholeLoop = false) {
    const {note} = this, {loop} = this.#p;
    if (!note || !this.canSetHand || note.row === hand) return;
    const notes = wholeLoop && loop ? this.#p.timeline.notes.filter(({row, bar}) => row === note.row && bar >= loop.from && bar <= loop.to) : [note];
    this.#apply([...Map.groupBy(notes.flatMap(({sources}) => sources), ({page}) => page)]
      .map(([page, sources]) => [page, {kind: "hand", notes: sources.map(({source}) => source), hand}]), {...note.sources[0], row: hand});
  }

  /** With the same pitch right after it, also in the next bar. Of a tied note all ties go. */
  toggleTie() {
    const {note} = this;
    if (!note || !this.canTie) return;
    if (this.tied) return this.#apply(note.sources.map(({page, source}) => [page, {kind: "tie", note: source, start: false, stop: false}]));
    this.tieOn();
  }

  /** To the next one, also from a note that is tied already. */
  tieOn() {
    if (!this.note || !this.#next) return;
    const first = this.note.sources.at(-1)!, [second] = this.#next.sources;
    this.#apply([[first.page, {kind: "tie", note: first.source, start: true}], [second.page, {kind: "tie", note: second.source, stop: true}]]);
  }

  remove() {
    if (this.note) this.#apply(this.note.sources.map(({page, source}) => [page, {kind: "delete", note: source}]));
  }

  /** To the chord, two steps higher or where there is no note yet. In a bar without notes a quarter at its start. */
  addAbove() {
    if (this.emptyBar !== null) return this.#addIn(this.emptyBar);
    const note = this.#timed;
    if (!note) return;
    const [{page, source}] = note.sources, one = this.#p.printed(page, source)!, key = this.#keyAt(note.bar);
    const chord = this.#p.notesOn(page).filter(other => isInVoice(one, other) && other.at === one.at).map(midi);
    let position = positionOf(one) + 2;
    while (chord.includes(midi(inKey(position, key)))) position += 2;
    this.#add(page, one.bar, {...one, ...inKey(position, key)});
  }

  /** The same again, right after it. What follows moves by what the rest there is too short. */
  addAfter() {
    const note = this.#timed;
    if (!note) return;
    const {page, source} = note.sources.at(-1)!, one = this.#p.printed(page, source)!, at = one.at + one.length;
    const next = Math.min(...this.#p.notesOn(page).filter(other => isInVoice(one, other) && other.at >= at).map(other => other.at));
    this.#add(page, one.bar, {...one, at}, next === Infinity ? 0 : Math.max(0, one.length - (next - at)));
  }

  #addIn(bar: number, heard?: number) {
    const {timeline: {bars, rows, notes}, instrument, hands} = this.#p, {page, barOnPage, printed} = bars[bar], key = this.#keyAt(bar);
    const has = (row: Row) => rows[page].some(staves => staves.includes(row));
    const lower = heard === undefined ? instrument.lower : midi({step: "C", alter: 0, octave: 4}) - sounding({...notes[0], step: "C", alter: 0, octave: 4, row: "R",
      clefOctave: notes.findLast(note => note.bar <= bar && !note.row.startsWith("V"))?.clefOctave}, instrument);
    const written = heard === undefined ? null : heard + lower;
    const left = has("L") && (hands === "left" || hands === "both" && written !== null && written < 60), row = left ? "L" : has("R") ? "R" : "V1";
    const pitch = written === null ? inKey(left ? 22 : 34, key) : spelled(written, key);  // D3 or B4, on the middle line
    if (!pitch || midi(pitch) < LOWEST || midi(pitch) > HIGHEST) return;
    const part = rows[page].findIndex(staves => staves.includes(row)), staff = rows[page][part].indexOf(row) + 1;
    const voice = printed.ends.find(end => end.part === part && end.staff === staff)?.voice ?? 1;
    this.#add(page, barOnPage, {at: 0, length: TICKS, part, staff, voice, ...pitch});
  }

  /** `bar`: its index on the page. */
  #add(page: number, bar: number, {at, length, part, staff, voice, step, alter, octave, hand}: Pick<Note, "at" | "length" | "part" | "staff" | "voice" | "hand"> & Pitch, push = 0) {
    const {length: read} = this.#p.printedBar(page, bar), full = this.#p.timeline.bars.find(one => one.page === page && one.barOnPage === bar)!.length;
    const added = this.#editsOf(page).flatMap(edit => edit.kind === "add" ? [edit.note.source] : []), source = Math.min(0, ...added) - 1;
    const row = hand ?? this.#p.timeline.rows[page][part][staff - 1];
    this.#apply([[page, {kind: "add", note: {source, at, length, part, staff, voice, step, alter, octave}, bar: this.#p.printedBar(page, bar).source, push, ...(!read && {full})}],
      ...(hand ? [[page, {kind: "hand", notes: [source], hand}] as [number, Action]] : [])], {page, source, row});
  }

  /** The one of these that is looked at: the picked note, or else the bar. */
  doubtOf(doubts: Doubt[]): Doubt | undefined {
    return doubts.find(({note}) => note && note.id === this.note?.id) ?? doubts.find(({bar, note}) => !note && bar === this.bar);
  }

  /** The user has compared it with the paper: the note, or the length of the bar. */
  confirm({bar, note}: Doubt) {
    const {page, printed} = this.#p.timeline.bars[bar];
    if (note) this.#apply(note.sources.map(({page, source}) => [page, {kind: "right", note: source}]), undefined, false);
    else this.#apply([[page, {kind: "right", bar: printed.source}]], undefined, false);
  }

  /** The index of the bar that repeat signs are put at. */
  readonly bar: number | null = $derived.by(() => this.emptyBar ?? this.#p.step?.bar ?? null);

  /** The passage around the place, if a repeat sign ends it. With endings there is no single number of times. Bar indexes, both included. */
  readonly repeat: {from: number; to: number; times: number} | null = $derived.by(() => {
    const bars = this.#p.timeline.bars.map(({printed}) => printed), {bar} = this;
    if (bar === null) return null;
    const to = bars.findIndex(({repeatStart, repeatEnd}, i) => i >= bar && (repeatEnd > 0 || repeatStart && i > bar));
    if (to < 0 || !bars[to].repeatEnd || bars[to].repeatStart && to > bar) return null;
    let from = bar;
    while (from > 0 && !bars[from].repeatStart && !bars[from - 1].repeatEnd && !(bars[from - 1].endings.length && !bars[from].endings.length)) from--;
    return bars.slice(from, to + 1).some(({endings}) => endings.length) ? null : {from, to, times: bars[to].repeatEnd};
  });
  readonly startsHere: boolean = $derived.by(() => this.bar !== null && this.#p.timeline.bars[this.bar].printed.repeatStart);
  readonly endsHere: boolean = $derived.by(() => this.bar !== null && this.#p.timeline.bars[this.bar].printed.repeatEnd > 0);

  setTimes(times: number) { if (this.repeat && this.repeat.times !== times) this.#setRepeat(this.repeat.to, {times}); }
  toggleStart() { if (this.bar !== null) this.#setRepeat(this.bar, {start: !this.startsHere}); }
  toggleEnd() { if (this.bar !== null) this.#setRepeat(this.bar, {times: this.endsHere ? 0 : 2}); }

  #setRepeat(bar: number, values: {start?: boolean; times?: number}) {
    const {page, printed} = this.#p.timeline.bars[bar];
    this.#apply([[page, {kind: "repeat", bar: printed.source, ...values}]], this.#pickedNow, false);
  }

  #editsOf(page: number): Edit[] { return this.#p.piece.pages[page].edits ?? []; }
  readonly #newest: number = $derived.by(() => Math.max(0, ...this.#p.piece.pages.flatMap(({edits = []}) => edits.map(({when}) => when))));
  readonly canUndo: boolean = $derived.by(() => this.#newest > 0);
  /** By the page's id. */
  isCorrected(page: string): boolean { return this.#p.piece.pages.some(({id, edits}) => id === page && !!edits?.length); }

  /** Takes back the last action, also one from an earlier visit, and goes there. */
  undo() {
    if (!this.canUndo) return;
    const {pages} = this.#p.piece, when = this.#newest, page = pages.findIndex(({edits = []}) => edits.some(edit => edit.when === when));
    const undone = this.#editsOf(page).find(edit => edit.when === when)!;
    this.#change(pages.flatMap(({id, edits = []}) =>
      edits.some(edit => edit.when === when) ? [{id, edits: edits.filter(edit => edit.when !== when)}] : []), undone.kind !== "repeat");
    const source = undone.kind === "hand" ? undone.notes[0] : undone.kind === "add" || undone.kind === "repeat" ? undefined : undone.note;
    const bar = "bar" in undone ? undone.bar : undefined;
    if (source !== undefined) this.#show({page, source});
    else if (bar !== undefined) this.#p.goToBar(page, bar);
  }

  /** All corrections of a page go. */
  reset(page: string) { this.#change([{id: page, edits: []}], false); }

  /** One action, on one page or more by their indexes. `then` is the note to pick; without it the same one stays. */
  #apply(actions: [number, Action][], then?: Picked | null, heard = true) {
    const {note} = this, when = Math.max(Date.now(), this.#newest + 1), {pages} = this.#p.piece;
    const picked = then === undefined ? note && {...note.sources[0], row: note.row} : then;
    this.#change([...Map.groupBy(actions, ([page]) => page)].map(([page, own]) =>
      ({id: pages[page].id, edits: [...this.#editsOf(page), ...own.map(([, action]) => ({...action, when}) as Edit)]})), heard);
    this.#pick(picked);
    if (heard && picked) this.#show(picked);
  }

  /** Picks a note and goes to where it starts, if it isn't gone. */
  #show(source: Source) {
    const note = this.#p.timeline.notes.find(note => isIn(note, source));
    if (!note) return;
    this.#p.goToNote(note);
    this.pick(note);
  }
}

const isIn = (note: TimedNote, {page, source}: Source) => note.sources.some(other => other.page === page && other.source === source);
const isInVoice = (a: Note, b: Note) => a.bar === b.bar && a.part === b.part && a.staff === b.staff && a.voice === b.voice && b.graceTo === undefined;
