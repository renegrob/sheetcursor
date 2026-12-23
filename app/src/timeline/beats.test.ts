import {expect, test} from "vitest";
import {bar, elisePage, page} from "../../tests/pieces.ts";
import {TICKS, type Meter} from "../score/types.ts";
import {beatTicks, clicksOf, tempoUnit} from "./beats.ts";
import {joinPages} from "./timeline.ts";

const meter = (beats: number, beatType: number): Meter => ({beats, beatType});
/** The clicks of one bar as [quarter, first]. */
const clicks = (beats: number, beatType: number, quarters = beats * 4 / beatType) =>
  clicksOf(joinPages([page([bar(quarters, {meter: meter(beats, beatType)})])]).bars).map(c => [c.at / TICKS, c.first]);

test.each([
  [4, 4, [0, 1, 2, 3]], [6, 8, [0, 1.5]], [3, 8, [0, 0.5, 1]], [2, 2, [0, 2]],
])("%i/%i clicks on its beats, higher on the first", (beats, type, at) => {
  expect(clicks(beats, type)).toEqual(at.map((q, i) => [q, i === 0]));
});

test("an upbeat counts towards its end", () => {
  expect(clicks(3, 8, 0.5)).toEqual([[0, false]]);
  expect(clicks(4, 4, 1.5)).toEqual([[0.5, false]]);
});

test("a short bar later on counts from its start", async () => {
  const {bars} = joinPages([await elisePage()]), last = bars.at(-1)!;
  expect(clicksOf(bars).filter(c => c.at >= last.start).map(c => [(c.at - last.start) / TICKS, c.first]))
    .toEqual([[0, true], [0.5, false]]);
});

test.each([
  [6, 8, 1.5, "dotted-quarter"], [9, 8, 1.5, "dotted-quarter"], [12, 8, 1.5, "dotted-quarter"], [3, 8, 1, "quarter"],
  [6, 16, 1, "quarter"], [4, 4, 1, "quarter"], [2, 2, 2, "half"], [2, 1, 2, "half"],
])("the tempo of %i/%i is given in %s quarters", (beats, type, quarters, note) => {
  expect(tempoUnit(meter(beats, type))).toEqual({ticks: quarters * TICKS, note});
});

test("the metronome's beat may be shorter or longer than the tempo's note", () => {
  expect([meter(3, 8), meter(6, 16), meter(2, 1)].map(m => beatTicks(m) / TICKS)).toEqual([0.5, 0.75, 4]);
});
