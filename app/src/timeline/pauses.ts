// The moments when none of the shown notes sounds: the band stands on them while the piece plays.
import {TICKS, type Row} from "../score/types.ts";
import type {Timeline} from "./timeline.ts";

/** `from`: time as printed. */
export interface Pause { bar: number; from: number; x: number }

const SHORTEST = TICKS / 8;  // a 32nd: less than that is only a note that was read a bit too short

/** One for each printed rest, and one where a silence begins without any. `edges`: where a bar is on the picture. */
export function pausesOf({bars, notes, rests}: Timeline, rows: Row[], edges: (bar: number) => {left: number; right: number}): Pause[] {
  const shown = notes.filter(note => rows.includes(note.row) && note.graceTo === undefined), signs = Map.groupBy(rests.filter(rest => rows.includes(rest.row)), rest => rest.bar);
  return bars.flatMap(({start, length}, bar) => {
    const end = start + length, near = shown.filter(note => note.start < end && note.end > start), own = near.filter(note => note.start >= start).sort((a, b) => a.start - b.start);
    const printed = Map.groupBy(signs.get(bar) ?? [], rest => rest.start), nextOf = (from: number) => own.find(note => note.start >= from);
    const moments = [...new Set([start, ...near.map(note => note.end), ...printed.keys()])].filter(from => from >= start && from < end && !near.some(note => note.start <= from && note.end > from))
      .sort((a, b) => a - b).filter((from, i, all) => Math.min(nextOf(from)?.start ?? end, all[i + 1] ?? end) - from >= SHORTEST);
    const {left, right} = edges(bar), pauses: Pause[] = [];
    moments.forEach((from, i) => {
      const next = nextOf(from), before = Math.max(left, own.findLast(note => note.start < from)?.x ?? left, pauses.at(-1)?.x ?? left), after = next?.x ?? right;
      const seen = (printed.get(from) ?? []).flatMap(({x}) => x === null ? [] : [x]), x = seen.reduce((sum, x) => sum + x, 0) / seen.length;
      const together = moments.slice(i).filter(moment => moment < (next?.start ?? end)).length;  // these share the space
      pauses.push({bar, from, x: x > before && x < after ? x : before + (after - before) / (together + 1)});
    });
    return pauses;
  });
}
