import {expect, test} from "vitest";
import {drawTablature, RIGHT, SPACE as PRINTED, WIDTH} from "../../tests/tablature.ts";
import {scans} from "../../tests/scans.ts";
import {ABOVE, mayHaveTab, SPACE, tabStaves, type TabStaff} from "./staves.ts";

const bars = [560, 1040, RIGHT], empty = {signs: []};

/** The part of the third string that is where it is said to be. */
function seen({ink, width, strings}: TabStaff) {
  const line = Array.from({length: width - 80}, (_, x) => ink[Math.round(strings[2][x + 40]) * width + x + 40]);
  return line.filter(ink => ink > 0.4).length / line.length;
}

test("each tab staff of a system is found and straightened, also on a bent page and where homr missed a bar line", () => {
  const {raw, picture, tops} = drawTablature([[empty, {signs: [], missed: [0, 1]}, {signs: [], missed: [2]}], [empty]], bars, {bend: 30});
  const staves = tabStaves(raw, picture);
  expect(staves.map(({system}) => system)).toEqual([0, 0, 0, 1]);
  staves.forEach((staff, i) => {
    expect(staff.top * picture.height).toBeGreaterThan(tops[i] - 5);
    expect(staff.top * picture.height).toBeLessThan(tops[i] + 35);
    staff.strings.forEach((rows, string) => {  // each stays within a pixel of its own row
      const at = Array.from(rows).slice(30, -30).map(row => row - ABOVE - string * SPACE);
      expect(Math.max(...at.map(Math.abs))).toBeLessThanOrEqual(1.6);
    });
    expect(staff.bars.map(column => Math.round(staff.xOf(column) * WIDTH / 10))).toEqual(bars.map(x => Math.round(x / 10)));
    expect(seen(staff)).toBeGreaterThan(0.97);
  });
  expect(PRINTED).not.toBe(SPACE);
});

test("staves with notes are no tablature, not even two joined by their bar lines", () => {
  const {raw, picture} = drawTablature([[]], bars);
  expect(tabStaves(raw, picture)).toEqual([]);
  const joined = {...raw, barLines: raw.barLines.map(line => ({...line, bottom: line.top + 7.5 * 17}))};
  expect(tabStaves(joined, picture)).toEqual([]);
});

test("a stretch that looks as if the staff was one string higher there stays with the rest", () => {
  const {raw, page, tops: [top]} = drawTablature([[empty]], bars), c = page.getContext("2d")!;
  c.fillStyle = "#fff"; c.fillRect(600, top + 5 * PRINTED - 5, 200, 10);
  c.fillStyle = "#000"; c.fillRect(600, top - PRINTED - 2, 200, 4);
  expect(seen(tabStaves(raw, c.getImageData(0, 0, page.width, page.height))[0])).toBeGreaterThan(0.97);
});

test("only a page that can have tablature is worth a look", () => {
  expect(Object.entries(scans).filter(([, raw]) => mayHaveTab(raw)).map(([name]) => name)).toEqual([]);
  expect(mayHaveTab(drawTablature([[empty]], bars).raw)).toBe(true);
});
