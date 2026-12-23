// The beat: where the metronome clicks, and the note the tempo is given in.
import {TICKS, type Meter} from "../score/types.ts";
import type {TimedBar} from "./timeline.ts";

/** 6/8, 9/8, 12/8 and the like are counted in threes. */
export function beatTicks({beats, beatType}: Meter): number {
  const unit = 4 * TICKS / beatType;
  return beatType >= 8 && beats > 3 && beats % 3 === 0 ? 3 * unit : unit;
}

/** The note of "♩ = 72": never shorter than a quarter or longer than a half. */
export function tempoUnit(m: Meter): {ticks: number; note: "half" | "quarter" | "dotted-quarter"} {
  const beat = beatTicks(m);
  if (beat === 1.5 * TICKS) return {ticks: beat, note: "dotted-quarter"};
  return beat >= 2 * TICKS ? {ticks: 2 * TICKS, note: "half"} : {ticks: TICKS, note: "quarter"};
}

/** Every bar counts anew from its start, but an upbeat towards its end, so that it leads into the next bar. */
export function clicksOf(bars: TimedBar[]): {at: number; first: boolean}[] {
  return bars.flatMap(({start, length, number, meter}) => {
    const beat = beatTicks(meter), upbeat = number === 0, before = upbeat ? length % beat : 0;
    return Array.from({length: Math.ceil((length - before) / beat)}, (_, i) =>
      ({at: start + before + i * beat, first: i === 0 && !upbeat}));
  });
}
