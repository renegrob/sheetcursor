import {expect, test} from "vitest";
import {scans} from "../../tests/scans.ts";
import type {RawScan} from "./protocol.ts";
import {doubts} from "./quality.ts";

test.each(Object.entries(scans))("%s was read well", (_, raw) => {
  expect(doubts(raw)).toBeNull();
});

const system = (staves: number): RawScan["systems"][number] => ({edge: [], unit: 10, staves});

/** A piano page in 4/4 with these lengths of its bars, in quarters: [right, left], or one for both. */
function page(bars: (number | [number, number])[], systems = [system(2)]): RawScan {
  const rest = (staff: number, length: number) => `<note><rest/><duration>${length}</duration><staff>${staff}</staff></note>`;
  const measures = bars.map(bar => Array.isArray(bar) ? bar : [bar, bar]).map(([right, left], i) =>
    `<measure>${i < systems.length ? `<print new-system="yes"/>` : ""}${i ? "" : `<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>`}${
      rest(1, right)}<backup><duration>${right}</duration></backup>${rest(2, left)}</measure>`);
  return {xml: `<score-partwise><part id="P1">${measures.join("")}</part></score-partwise>`, width: 100, height: 100, timePrinted: [true], heads: [], barLines: [], sure: null, systems};
}

test("a line with another number of staves is a doubt", () => {
  expect(doubts(page([4, 4], [system(2), system(3)]))).toBe("staves");
  expect(doubts(page([4, 4], [system(3), system(3)]))).toBeNull();
});

test("many bars that don't add up, in either hand, are a doubt", () => {
  expect(doubts(page([4, 5, 5, [4, 3], 4, 4, 4, 4]))).toBe("bars");
  expect(doubts(page([4, 5, 5, 5, 4, 4, 4, 4, 4]))).toBeNull();  // a third is not more than a third
  expect(doubts(page([4, 5, 5, 4]))).toBeNull();  // only two
  expect(doubts(page([1, 5, 5, 4, 3]))).toBeNull();  // the first and the last may be short
});

test("bars that can't be put on the lines are a doubt", () => {
  const unmarked = (raw: RawScan) => ({...raw, xml: raw.xml.replaceAll("new-system", "x")});
  expect(doubts(unmarked(scans.mendelssohn))).toBeNull();  // the places of the notes tell
  expect(doubts(unmarked(page([4, 4, 4], [system(2), system(2)])))).toBe("bars");
});

test("a picture without staves is no doubt", () => {
  expect(doubts({...page([], []), xml: ""})).toBeNull();
});
