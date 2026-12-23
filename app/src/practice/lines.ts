// Which lines of the sheet a phone shows.
import type {Layout} from "../score/types.ts";

export interface Line { page: number; top: number; bottom: number }  // top and bottom: fractions of the page
export interface Shown {
  parts: Line[];  // what is shown of each page, one below the other
  lines: (Line & {y: number})[];  // y: pixels from the top of the first part
  height: number;  // of all parts, in pixels
}

const AROUND = 0.03;  // of the page: shown above and below a line, if there is room

/** The line with half the space to its neighbours. */
function withSpace({systems}: Layout, {page, top, bottom}: Line): Line {
  const above = Math.max(0, ...systems.filter(other => other.top < top).map(other => other.bottom));
  const below = Math.min(1, ...systems.filter(other => other.top > top).map(other => other.top));
  return {page, top: top - Math.min(Math.max(top - above, 0) / 2, AROUND), bottom: bottom + Math.min(Math.max(below - bottom, 0) / 2, AROUND)};
}

/** The current line, and as many of the next ones as fit as a whole; `width` and `height` are the room there is. */
export function linesFrom(pages: Layout[], current: Line, width: number, height: number): Shown {
  const all = pages.flatMap(({systems}, page) => systems.map(({top, bottom}) => ({page, top, bottom})));
  const first = all.findIndex(line => line.page === current.page && line.top === current.top);
  let shown: Shown = {parts: [], lines: [], height: 0};
  for (const line of all.slice(first)) {
    const layout = pages[line.page], pageHeight = width * layout.height / layout.width;
    const {top, bottom} = withSpace(layout, line), before = shown.parts.at(-1);
    const joined = before?.page === line.page ? before : undefined;
    const part = {page: line.page, top: joined?.top ?? top, bottom};
    const total = shown.height + (bottom - (joined?.bottom ?? top)) * pageHeight;
    if (before && (!width || total > height)) break;
    const y = shown.height + (joined ? top - joined.bottom : 0) * pageHeight;
    shown = {parts: [...joined ? shown.parts.slice(0, -1) : shown.parts, part], lines: [...shown.lines, {...line, y}], height: total};
  }
  return shown;
}
