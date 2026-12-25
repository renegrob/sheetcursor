// The pages of a piece as one stretch of time: bars and notes one after the other, ties joined, pedal marks as spans, and
// each part as a hand or a voice.
import {midi} from "../score/read.ts";
import {TICKS, type Bar, type Clef, type Meter, type Note, type PageScore, type Row} from "../score/types.ts";
import {playingOrder} from "./repeats.ts";

/** `printed`: the bar as it is on its page. `gap`: the page after it is missing. */
export interface TimedBar { start: number; length: number; number: number; page: number; barOnPage: number; meter: Meter; printed: Bar; gap?: true }
/** `bar`: index in the piece. `clefOctave`: how many octaves higher (or lower, below 0) its clef makes it than such a note looks; its own octave has that in it.
 * `lowered`: it is another line's, but written for the instrument. `sources`: all printed notes that it is made of, more than one if they are tied. `page`: its index. */
export interface TimedNote extends Note { row: Row; start: number; end: number; struck: boolean; clefOctave?: number; lowered?: boolean; sources: {page: number; source: number}[] }
/** `rests`: the printed ones. `repeated`: bar indexes in playing order. `rows`: of each page, part and staff. */
export interface Timeline { bars: TimedBar[]; notes: TimedNote[]; rests: TimedRest[]; pedal: [number, number][] | null; repeated: number[]; rows: Row[][][] }

export interface TimedRest { row: Row; bar: number; start: number; x: number | null }

interface Mark { time: number; down: boolean }

/** `gaps`: the indexes of the pages before which another one is missing, or how many pages there are for one at the end.
 * `line`: the one that the instrument plays: 1 for the lowest staff with notes, 0 for the one above it and so on, and from 2 on for tablature. Without it,
 * tablature is left out. */
export function joinPages(scores: PageScore[], gaps: number[] = [], {line = null}: {line?: number | null} = {}): Timeline {
  const pages = line === null ? scores.map(withoutLines) : scores;
  const bars: TimedBar[] = [], notes: TimedNote[] = [], rests: TimedRest[] = [], marks: Mark[] = [];
  const tied = new Map<string, TimedNote[]>();  // by row and pitch: the notes that are tied on; voices may share a pitch
  let inForce: Meter | null = null, start = 0, number = 1;
  const rows = rowsOf(pages, line), own = line !== null && line !== 1 && areSingle(pages) ? lastPart(pages) : -1;
  pages.forEach((page, p) => {
    if (gaps.includes(p)) markGap();
    const first = bars.length;
    page.bars.forEach((bar, barOnPage) => {
      if (bar.meter && !(bar.meter.guessed && inForce)) inForce = bar.meter;
      const meter: Meter = inForce ?? {beats: 4, beatType: 4};
      // a short first bar is an upbeat: number 0, so that the numbers match the printed ones
      const full = meter.beats * 4 * TICKS / meter.beatType, printed = page.lines === undefined ? bar : ofLine(bar, line!, page.lines, full);
      const length = printed.length || full;
      if (!bars.length && length < full) number = 0;
      bars.push({start, length, number: number++, page: p, barOnPage, meter, printed});
      start += length;
    });
    const clefs = page.bars.flatMap(({clefs}, bar) => clefs.map(clef => ({...clef, bar}))).sort((a, b) => a.bar - b.bar || a.at - b.at);
    for (const note of page.lines === undefined ? page.notes : page.notes.flatMap(note => within(note, bars[first + note.bar].length))) {
      const row = rows[p][note.part][note.staff - 1];
      join(note, p, note.hand && !row.startsWith("V") ? note.hand : row, first + note.bar, clefOctave(clefs, note), note.part === own && row.startsWith("V"));
    }
    for (const {part, staff, bar, at, x} of page.rests ?? []) rests.push({row: rows[p][part][staff - 1], bar: first + bar, start: bars[first + bar].start + at, x});
    for (const mark of page.pedal) marks.push({time: bars[first + mark.bar].start + mark.at, down: mark.down});
  });
  if (gaps.includes(pages.length)) markGap();
  const pedal = spans(marks, start);
  return {bars, notes, rests, pedal: pedal.length ? pedal : null, repeated: playingOrder(bars.map(bar => bar.printed)), rows};

  function markGap() {
    if (bars.length) bars.at(-1)!.gap = true;
    tied.clear();
  }

  /** A note that is tied to the one before makes that one longer. */
  function join(note: Note, page: number, row: Row, bar: number, clefOctave: number, lowered: boolean) {
    const from = bars[bar].start + note.at, end = from + note.length, key = `${row} ${midi(note)}`;
    const open = tied.get(key) ?? [];
    let found = note.tieStop ? open.findIndex(n => n.end === from) : -1;
    // Over a page break it may have ended too early: when its bar was read too short, and another staff's was not.
    if (found < 0 && note.tieStop && from === bars[bar].start && bars[bar].barOnPage === 0 && bar > 0) {
      found = open.findLastIndex(n => n.end > bars[bar - 1].start);
    }
    if (found >= 0) {
      const before = open[found];
      before.end = end;
      before.length = end - before.start;
      before.sources.push({page, source: note.source});
      if (note.unsure) before.unsure = true;
      if (!note.tieStart) open.splice(found, 1);
      return;
    }
    const timed = {...note, row, id: notes.length, bar, start: from, end, struck: true, sources: [{page, source: note.source}], ...(clefOctave && {clefOctave}), ...(lowered && {lowered})};
    notes.push(timed);
    if (note.tieStart && note.graceTo === undefined) tied.set(key, [...open, timed]);
  }
}

/** The page without its lines of tablature. */
function withoutLines({lines, ...page}: PageScore): PageScore {
  if (lines === undefined) return page;
  const isLeft = ({part}: {part: number}) => part < lines;
  return {...page, notes: page.notes.filter(isLeft), rests: page.rests?.filter(isLeft), parts: page.parts.slice(0, lines), bars: page.bars.map(bar => {
    const ends = bar.ends.filter(isLeft);
    return {...bar, ends, length: longest(ends), clefs: bar.clefs.filter(isLeft)};
  })};
}

const longest = (ends: Bar["ends"]) => Math.max(0, ...ends.map(({end}) => end));

/** The bar as it is for one line: only its own lengths count, unless the notes fill the bar and they don't. `lines`: the first part with tablature. */
function ofLine(bar: Bar, line: number, lines: number, full: number): Bar {
  const isOwn = ({part}: {part: number}) => line < 2 ? part < lines : part === lines + line - 2;
  const ends = bar.ends.filter(isOwn), own = longest(ends), others = longest(bar.ends.filter(end => !isOwn(end) && end.part < lines));
  return {...bar, ends, length: own !== full && others === full ? full : own || others};
}

/** What another line has beyond the end of the bar is cut. */
const within = (note: Note, length: number): Note[] =>
  note.at + note.length <= length ? [note] : note.at < length ? [{...note, length: length - note.at}] : [];

/** Of the clef in force at a note of the page. `clefs`: in order. */
const clefOctave = (clefs: (Clef & {bar: number})[], {part, staff, bar, at}: Note) =>
  clefs.findLast(clef => clef.part === part && clef.staff === staff && (clef.bar < bar || clef.bar === bar && clef.at <= at))?.octave ?? 0;

/** For each page and part the row of each staff, from the staves of the parts of each page. */
function rowsOf(scores: Pick<PageScore, "parts" | "tab" | "lines" | "notes">[], line: number | null): Row[][][] {
  const pages = scores.map(({parts, lines}) => parts.slice(0, lines)), notes = rowsOfNotes(scores, pages, line);
  if (scores.every(({lines}) => lines === undefined)) return notes;
  const staves = stavesOf(scores);  // the voices are numbered as the lines are
  return scores.map(({parts, lines}, p) => {
    let voices = 0;
    const above = line !== null && line < 2 ? notes[p] : pages[p].map(count => Array.from({length: count}, (): Row => `V${++voices}`));
    return [...above, ...parts.slice(lines ?? parts.length).map((_, i): Row[] => [i + 2 === line ? "R" : `V${staves + i + 1}`])];
  });
}

/** How many staves of a system have notes, without the tablature. An empty one at the end is one that was only taken for a staff. */
export function stavesOf(scores: Pick<PageScore, "parts" | "lines" | "notes">[]): number {
  const last = lastPart(scores);
  return Math.max(0, ...scores.map(({parts, lines}) => parts.slice(0, lines).slice(0, last + 1).reduce((sum, count) => sum + count, 0)));
}
/** Whether no part has a pair of staves. */
export const areSingle = (scores: Pick<PageScore, "parts" | "lines">[]) => scores.every(({parts, lines}) => parts.slice(0, lines).every(staves => staves === 1));
const lastPart = (scores: Pick<PageScore, "lines" | "notes">[]) =>
  scores.reduce((last, {notes, lines = Infinity}) => notes.reduce((last, {part}) => part < lines ? Math.max(last, part) : last, last), -1);

function rowsOfNotes(scores: Pick<PageScore, "parts" | "tab" | "lines" | "notes">[], pages: number[][], line: number | null): Row[][][] {
  if ((line !== null || scores.some(page => page.tab)) && areSingle(scores)) {  // what has tablature isn't sung
    const last = lastPart(scores);
    return pages.map(parts => parts.map((_, i) => [i === Math.min(parts.length - 1, last < 0 ? Infinity : last) + Math.min(line ?? 1, 1) - 1 ? "R" : `V${i + 1}`]));
  }
  const voiceAndPiano = pages.map(parts => parts.includes(1) && parts.some(staves => staves > 1));
  const onlyVoices = pages.every(parts => parts.every(staves => staves === 1)) && pages.some(parts => parts.length > 1);
  return pages.map((parts, p) => {
    // A page's only staff is the right hand, but the voice where the voice goes on after it, or where all are voices.
    const between = voiceAndPiano.indexOf(true) < p && voiceAndPiano.lastIndexOf(true) > p;
    const alone = parts.length === 1 && !between && !onlyVoices;
    let voices = 0;
    return parts.map(staves => staves > 1 ? ["R", ...Array<Row>(staves - 1).fill("L")] : [alone ? "R" : `V${++voices}`]);
  });
}

/** A mark that is never lifted lasts to the end; a lifting without a mark before it means nothing. */
function spans(marks: Mark[], end: number) {
  const spans: [number, number][] = [];
  let from: number | null = null;
  for (const {time, down} of marks) {
    if (down) from ??= time;
    else if (from !== null) {
      spans.push([from, time]);
      from = null;
    }
  }
  if (from !== null) spans.push([from, end]);
  return spans;
}
