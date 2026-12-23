// The pages of a piece as one stretch of time: bars and notes one after the other, ties joined, pedal marks as spans.
import {midi} from "../score/read.ts";
import {TICKS, type Bar, type Meter, type Note, type PageScore} from "../score/types.ts";
import {playingOrder} from "./repeats.ts";

export interface TimedBar { start: number; length: number; number: number; page: number; barOnPage: number; meter: Meter }
export interface TimedNote extends Note { start: number; end: number; struck: boolean }  // bar: index in the piece
export interface Timeline { bars: TimedBar[]; notes: TimedNote[]; pedal: [number, number][] | null; repeated: number[] }  // repeated: bar indexes in playing order

interface Mark { time: number; down: boolean }

export function joinPages(pages: PageScore[]): Timeline {
  const bars: TimedBar[] = [], notes: TimedNote[] = [], printed: Bar[] = [], marks: Mark[] = [];
  const tied = new Map<string, TimedNote[]>();  // by row and pitch: the notes that are tied on; voices may share a pitch
  let meter: Meter = {beats: 4, beatType: 4}, start = 0, number = 1;
  pages.forEach((page, p) => {
    const first = bars.length;
    page.bars.forEach((bar, barOnPage) => {
      meter = bar.meter ?? meter;
      // a short first bar is an upbeat: number 0, so that the numbers match the printed ones
      if (!bars.length && bar.length < meter.beats * 4 * TICKS / meter.beatType) number = 0;
      bars.push({start, length: bar.length, number: number++, page: p, barOnPage, meter});
      printed.push(bar);
      start += bar.length;
    });
    for (const note of page.notes) join(note, first + note.bar);
    for (const mark of page.pedal) marks.push({time: bars[first + mark.bar].start + mark.at, down: mark.down});
  });
  const pedal = spans(marks, start);
  return {bars, notes, pedal: pedal.length ? pedal : null, repeated: playingOrder(printed)};

  /** A note that is tied to the one before makes that one longer. */
  function join(note: Note, bar: number) {
    const from = bars[bar].start + note.at, end = from + note.length, key = `${note.row} ${midi(note)}`;
    const open = tied.get(key) ?? [];
    const found = note.tieStop ? open.findIndex(n => n.end === from) : -1;
    if (found >= 0) {
      const before = open[found];
      before.end = end;
      before.length = end - before.start;
      if (!note.tieStart) open.splice(found, 1);
      return;
    }
    const timed = {...note, id: notes.length, bar, start: from, end, struck: true};
    notes.push(timed);
    if (note.tieStart && note.graceTo === undefined) tied.set(key, [...open, timed]);
  }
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
