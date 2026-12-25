// Tells when a page was probably not read well.
import {readNotes} from "../score/read.ts";
import {TICKS} from "../score/types.ts";
import {linesAreClear} from "./layout.ts";
import type {RawScan} from "./protocol.ts";
import {withoutTab} from "./tab.ts";

const LEAST = 3;  // bars that don't add up; fewer can happen on any page

/**
 * staves: one was probably missed, which can mix up the whole page. bars: too many don't last as long as the time
 * signature says, or it is unclear on which line they are.
 */
export function doubts(scan: RawScan): "staves" | "bars" | null {
  const raw = withoutTab(scan);
  if (new Set(raw.systems.map(system => system.staves)).size > 1) return "staves";
  if (!raw.systems.length) return null;
  if (!linesAreClear(raw)) return "bars";
  const {bars} = readNotes(raw.xml, raw.width);
  let full = 0;
  const wrong = bars.filter(({ends, meter}, i) => {
    if (meter) full = meter.beats * 4 * TICKS / meter.beatType;
    return full > 0 && i > 0 && i < bars.length - 1 && ends.some(end => end !== full);  // the first and the last may be short
  });
  return wrong.length >= LEAST && wrong.length > bars.length / 3 ? "bars" : null;
}
