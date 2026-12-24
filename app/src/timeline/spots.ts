// Places in a piece that stay what they are while its pages change: named by page and bar instead of by time.
import type {Step} from "./steps.ts";
import type {Timeline} from "./timeline.ts";

export type Place = Pick<Step, "bar" | "pass" | "from">;  // from: as printed; it can be the bar's end

/** `bar`: on its page. `at`: from the start of the bar, or null at its end. */
export interface Spot { page: string; bar: number; at: number | null; pass: number }

/** `pages` are the ids of the timeline's pages. */
export function spotOf({bars}: Timeline, pages: string[], {bar, pass, from}: Place): Spot {
  const {page, barOnPage, start, length} = bars[bar];
  return {page: pages[page], bar: barOnPage, at: from < start + length ? from - start : null, pass};
}

/** Null if the page has gone. Of a page that was read again and has fewer bars, or shorter ones, the nearest start of a bar. */
export function placeOf({bars}: Timeline, pages: string[], {page, bar: wanted, at, pass}: Spot): Place | null {
  const index = pages.indexOf(page);
  const bar = bars.findLastIndex(bar => bar.page === index && bar.barOnPage <= wanted);
  if (bar < 0) return null;
  const {start, length, barOnPage} = bars[bar];
  if (at === null) return {bar, pass, from: start + length};
  return {bar, pass, from: barOnPage === wanted && at < length ? start + at : start};
}

/** The same spot, or if its page is none of the `pages` any more, the start of the next one after it, else the last bar before it. */
export function nearestSpot(spot: Spot, before: string[], pages: string[]): Spot {
  if (pages.includes(spot.page)) return spot;
  const old = before.indexOf(spot.page), left = (id: string) => pages.includes(id);
  const next = before.slice(old + 1).find(left);
  if (next !== undefined) return {page: next, bar: 0, at: 0, pass: 0};
  const last = before.slice(0, old).findLast(left) ?? pages.at(-1) ?? "";
  return {page: last, bar: Infinity, at: 0, pass: 0};
}
