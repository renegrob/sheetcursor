// The moments of a piece where a shown note starts: what stepping goes through, and what playing follows.
import type {Row} from "../score/types.ts";
import type {Timeline, TimedNote} from "./timeline.ts";

export type Order = "printed" | "repeats";
export interface Step { at: number; bar: number; pass: number; from: number; struck: TimedNote[]; held: TimedNote[]; grace: TimedNote[]; x: number }
// at: time in the chosen order; from: time as printed; pass: how often this bar came before

export function stepsOf(t: Timeline, order: Order, rows: Row[]): Step[] {
  const inBar = t.bars.map((): TimedNote[] => []), graces: TimedNote[] = [];
  for (const note of t.notes) {
    if (rows.includes(note.row)) (note.graceTo === undefined ? inBar[note.bar] : graces).push(note);
  }

  const steps: Step[] = [], passes = t.bars.map(() => 0);
  let at = 0, previous = -1, sounding: TimedNote[] = [];
  for (const index of order === "repeats" ? t.repeated : t.bars.keys()) {
    if (index !== previous + 1) sounding = [];  // after a jump nothing is held on
    previous = index;
    const bar = t.bars[index], pass = passes[index]++;
    for (const from of new Set(inBar[index].map(n => n.start))) {
      const struck = inBar[index].filter(n => n.start === from);
      sounding = sounding.filter(n => n.end > from);
      // by time in the piece: a grace note at the end of a bar leads to the next one
      const grace = graces.filter(n => n.start === from);
      steps.push({at: at + from - bar.start, bar: index, pass, from, struck, held: sounding, grace, x: struck[0].x!});
      sounding = [...sounding, ...struck];
    }
    at += bar.length;
  }
  return steps;
}

/** The index of the step at the printed time of `old` or the next one after it, 0 if there is none. */
export function samePlace(steps: Step[], old: Step | undefined): number {
  if (!old) return 0;
  const next = Math.min(...steps.filter(s => s.from >= old.from).map(s => s.from));
  const samePass = steps.findIndex(s => s.from === next && s.pass === old.pass);
  return samePass >= 0 ? samePass : Math.max(0, steps.findIndex(s => s.from === next));
}
