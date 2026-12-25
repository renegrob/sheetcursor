// The moments of a piece where a shown note or a pause starts: what stepping goes through, and what playing follows.
import type {Row} from "../score/types.ts";
import type {Pause} from "./pauses.ts";
import type {Timeline, TimedNote} from "./timeline.ts";

export type Order = "printed" | "repeats";
export interface Step { at: number; bar: number; pass: number; from: number; struck: TimedNote[]; held: TimedNote[]; grace: TimedNote[]; x: number }
// struck: empty on a pause; at: time in the chosen order; from: time as printed; pass: how often this bar came before

export function stepsOf(t: Timeline, order: Order, rows: Row[], pauses: Pause[] = []): Step[] {
  const perBar = () => t.bars.map((): TimedNote[] => []);
  const inBar = perBar(), graces = perBar(), late = perBar();  // late: grace notes at a bar's end, which lead into the next one
  for (const note of t.notes) {
    if (!rows.includes(note.row)) continue;
    const {start, length} = t.bars[note.bar];
    const list = note.graceTo === undefined ? inBar : note.start < start + length ? graces : late;
    list[note.bar].push(note);
  }

  const silent = Map.groupBy(pauses, pause => pause.bar);
  const steps: Step[] = [], passes = t.bars.map(() => 0);
  let at = 0, previous = -1, sounding: TimedNote[] = [];
  for (const index of order === "repeats" ? t.repeated : t.bars.keys()) {
    const onward = index === previous + 1;
    if (!onward) sounding = [];  // after a jump nothing is held on
    let before = onward ? late[previous] ?? [] : [];
    previous = index;
    const bar = t.bars[index], pass = passes[index]++;
    const pausesHere = new Map(silent.get(index)?.map(({from, x}) => [from, x]));
    for (const from of [...new Set([...inBar[index].map(n => n.start), ...pausesHere.keys()])].sort((a, b) => a - b)) {
      const pause = pausesHere.get(from);
      if (pause !== undefined) {
        steps.push({at: at + from - bar.start, bar: index, pass, from, struck: [], held: [], grace: [], x: pause});
        continue;
      }
      const struck = inBar[index].filter(n => n.start === from);
      sounding = sounding.filter(n => n.end > from);
      const grace = [...before, ...graces[index].filter(n => n.start === from)];
      before = [];
      steps.push({at: at + from - bar.start, bar: index, pass, from, struck, held: sounding, grace, x: struck[0].x!});
      sounding = [...sounding, ...struck];
    }
    at += bar.length;
  }
  return steps;
}

/** The index of the step at the printed time of `old` or the next one after it, else of the last one; 0 without `old`. */
export function samePlace(steps: Step[], old: Pick<Step, "from" | "pass"> | null | undefined): number {
  if (!old || !steps.length) return 0;
  const next = Math.min(...steps.filter(s => s.from >= old.from).map(s => s.from));
  if (next === Infinity) return steps.length - 1;
  const samePass = steps.findIndex(s => s.from === next && s.pass === old.pass);
  return samePass >= 0 ? samePass : steps.findIndex(s => s.from === next);
}
