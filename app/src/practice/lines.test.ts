import {expect, test} from "vitest";
import {linesFrom} from "./lines.ts";

// Two square pages with three lines each. A line is shown with half the space to its neighbours: 0.3 of the page, 0.27 at its ends.
const page = {width: 1000, height: 1000, systems: [0.05, 0.35, 0.65].map(top => ({top, bottom: top + 0.24, bars: [0, 1]}))};
const line = (page: number, line: number) => ({page, top: [0.05, 0.35, 0.65][line], bottom: [0.05, 0.35, 0.65][line] + 0.24});
const from = (current: ReturnType<typeof line>, height: number, width = 100) => linesFrom([page, page], current, width, height);

test("the current line comes first, then those that fit as a whole, also from the next page", () => {
  expect(from(line(0, 1), 85).lines.map(({page, top}) => [page, top])).toEqual([[0, 0.35], [0, 0.65]]);
  expect(from(line(0, 1), 95).lines.map(({page, top}) => [page, top])).toEqual([[0, 0.35], [0, 0.65], [1, 0.05]]);
  expect(from(line(1, 2), 500).lines).toHaveLength(1);  // the last of the piece
});

test("the lines of a page are one part, and the parts are as high as the lines", () => {
  const {parts, lines, height} = from(line(0, 1), 95);
  expect(parts.map(part => part.page)).toEqual([0, 1]);
  expect(parts[0].top).toBeCloseTo(0.32);
  expect(height).toBeCloseTo(parts.reduce((sum, {top, bottom}) => sum + (bottom - top) * 100, 0));
  expect(lines[0].y).toBe(0);
  expect(lines[2].y).toBeCloseTo((parts[0].bottom - parts[0].top) * 100);
});

test("a line that is too high stands alone, as before the size is known", () => {
  expect(from(line(0, 0), 10).lines).toHaveLength(1);
  expect(from(line(0, 0), 0, 0).lines).toHaveLength(1);
});
