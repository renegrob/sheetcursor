// The places where a mistake in the notes is likely.
import {addsUp} from "../score/read.ts";
import type {TimedNote, Timeline} from "./timeline.ts";

/** `bar`: its index in the piece. `note`: one that is often read wrong where it stands, or null if the bar doesn't add up. */
export interface Doubt { bar: number; note: TimedNote | null }

/** In the order of the piece. `checked`: whether someone has compared the page of this index with the paper. */
export function doubtsOf({bars, notes}: Timeline, checked: (page: number) => boolean): Doubt[] {
  const meterFrom = bars.findIndex(({printed}) => printed.meter), last = bars.length - 1;
  const unsure = Map.groupBy(notes.filter(note => note.unsure), note => note.bar);
  return bars.flatMap(({page, meter, printed}, bar): Doubt[] => {
    if (checked(page)) return [];
    const known = meterFrom >= 0 && bar >= meterFrom, wrong = known && bar > 0 && bar < last && !printed.right && !addsUp(printed, meter);  // the first and the last may be short
    return [...(wrong ? [{bar, note: null}] : []), ...(unsure.get(bar) ?? []).sort((a, b) => a.start - b.start).map(note => ({bar, note}))];
  });
}

/** The one after `here`, or after the step that is shown, and after the last one the first. */
export function nextDoubt(doubts: Doubt[], here: Doubt | undefined, step: {bar: number; from: number} | undefined): Doubt | undefined {
  const next = here ? doubts.indexOf(here) + 1 :
    doubts.findIndex(({bar, note}) => !step || bar > step.bar || bar === step.bar && note !== null && note.start > step.from);
  return doubts[next] ?? doubts[0];
}
