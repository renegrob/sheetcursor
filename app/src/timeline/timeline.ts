// The pages of a piece as one stretch of time: bars and notes one after the other, ties joined, pedal marks as spans, and
// each part as a hand or a voice.
import {midi} from "../score/read.ts";
import {TICKS, type Bar, type Meter, type Note, type PageScore, type Row} from "../score/types.ts";
import {playingOrder} from "./repeats.ts";

/** `printed`: the bar as it is on its page. `gap`: the page after it is missing. */
export interface TimedBar { start: number; length: number; number: number; page: number; barOnPage: number; meter: Meter; printed: Bar; gap?: true }
export interface TimedNote extends Note { row: Row; start: number; end: number; struck: boolean }  // bar: index in the piece
/** `repeated`: bar indexes in playing order. `rows`: of each page, part and staff. */
export interface Timeline { bars: TimedBar[]; notes: TimedNote[]; pedal: [number, number][] | null; repeated: number[]; rows: Row[][][] }

interface Mark { time: number; down: boolean }

/** `gaps`: the indexes of the pages before which another one is missing, or how many pages there are for one at the end. */
export function joinPages(pages: PageScore[], gaps: number[] = []): Timeline {
  const bars: TimedBar[] = [], notes: TimedNote[] = [], marks: Mark[] = [];
  const tied = new Map<string, TimedNote[]>();  // by row and pitch: the notes that are tied on; voices may share a pitch
  let inForce: Meter | null = null, start = 0, number = 1;
  const rows = rowsOf(pages);
  pages.forEach((page, p) => {
    if (gaps.includes(p)) markGap();
    const first = bars.length;
    page.bars.forEach((bar, barOnPage) => {
      if (bar.meter && !(bar.meter.guessed && inForce)) inForce = bar.meter;
      const meter: Meter = inForce ?? {beats: 4, beatType: 4};
      // a short first bar is an upbeat: number 0, so that the numbers match the printed ones
      const full = meter.beats * 4 * TICKS / meter.beatType, length = bar.length || full;
      if (!bars.length && length < full) number = 0;
      bars.push({start, length, number: number++, page: p, barOnPage, meter, printed: bar});
      start += length;
    });
    for (const note of page.notes) join(note, rows[p][note.part][note.staff - 1], first + note.bar);
    for (const mark of page.pedal) marks.push({time: bars[first + mark.bar].start + mark.at, down: mark.down});
  });
  if (gaps.includes(pages.length)) markGap();
  const pedal = spans(marks, start);
  return {bars, notes, pedal: pedal.length ? pedal : null, repeated: playingOrder(bars.map(bar => bar.printed)), rows};

  function markGap() {
    if (bars.length) bars.at(-1)!.gap = true;
    tied.clear();
  }

  /** A note that is tied to the one before makes that one longer. */
  function join(note: Note, row: Row, bar: number) {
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
      if (!note.tieStart) open.splice(found, 1);
      return;
    }
    const timed = {...note, row, id: notes.length, bar, start: from, end, struck: true};
    notes.push(timed);
    if (note.tieStart && note.graceTo === undefined) tied.set(key, [...open, timed]);
  }
}

/** For each page and part the row of each staff, from the staves of the parts of each page. */
function rowsOf(scores: Pick<PageScore, "parts" | "tab">[]): Row[][][] {
  const pages = scores.map(page => page.parts);
  if (scores.some(page => page.tab) && pages.flat().every(staves => staves === 1)) {  // what has tablature isn't sung
    return pages.map(parts => parts.map((_, i) => [i === parts.length - 1 ? "R" : `V${i + 1}`]));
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
