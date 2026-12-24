import {expect, test} from "vitest";
import {placeSteps} from "./places.ts";
import {ScoreError, type Layout, type Note, type PageScore} from "./types.ts";

const layout: Layout = {width: 1000, height: 1000, systems: [
  {top: 0, bottom: 0.5, bars: [0.1, 0.5, 0.9]}, {top: 0.5, bottom: 1, bars: [0.2, 0.8]}]};
const bar = {length: 40320, ends: [], meter: null, repeatStart: false, repeatEnd: 0, endings: [], key: null, clefs: []};
/** One note for each [bar, at, x]. */
const page = (bars: number, ...notes: [number, number, number | null][]): PageScore => ({
  bars: Array(bars).fill(bar), pedal: [], parts: [1],
  notes: notes.map(([bar, at, x], id): Note => ({id, bar, at, length: 10080, part: 0, staff: 1, step: "C", alter: 0,
    octave: 4, tieStart: false, tieStop: false, x})),
});
const places = (p: PageScore) => placeSteps(p, layout).notes.map(n => n.x!.toFixed(3));

test("notes that start together get the middle one of their positions", () => {
  expect(places(page(1, [0, 0, 0.2], [0, 0, 0.35], [0, 0, 0.22]))).toEqual(["0.220", "0.220", "0.220"]);
});

test("grace notes don't move a step, unless it has only them", () => {
  const notes = page(1, [0, 0, 0.2], [0, 0, 0.3], [0, 1, 0.4]);
  notes.notes[0].graceTo = 0;
  notes.notes[2].graceTo = 1;
  expect(places(notes)).toEqual(["0.300", "0.300", "0.400"]);
});

test("a known place counts instead of the positions of the notes", () => {
  const known = placeSteps(page(2, [0, 0, 0.2], [0, 1, 0.3], [1, 1, 0.6]), {...layout, steps: [{1: 0.35}, {0: 0.55}]});
  expect(known.notes.map(n => n.x!.toFixed(3))).toEqual(["0.200", "0.350", "0.600"]);
});

test("a position far off stays in its bar and leaves room for the later steps", () => {
  expect(places(page(1, [0, 0, 0.9], [0, 1, 0.2], [0, 2, 0.3]))).toEqual(["0.494", "0.497", "0.500"]);
  expect(places(page(1, [0, 0, 0.01], [0, 1, null], [0, 2, 0.3]))).toEqual(["0.100", "0.200", "0.300"]);
});

test("positions within a bar always grow; each bar starts anew", () => {
  expect(places(page(3, [0, 0, 0.3], [0, 1, 0.25], [0, 2, 0.3], [1, 0, 0.6], [2, 0, 0.25])))
    .toEqual(["0.300", "0.303", "0.306", "0.600", "0.250"]);
});

test("a start without a position sits evenly between its neighbours or the bar lines", () => {
  expect(places(page(3, [0, 0, 0.2], [0, 1, null], [0, 2, null], [0, 3, 0.35], [1, 0, null], [2, 0, null], [2, 1, 0.6], [2, 2, null])))
    .toEqual(["0.200", "0.250", "0.300", "0.350", "0.700", "0.400", "0.600", "0.700"]);
});

test("more bars than the layout has is an error", () => {
  expect(() => placeSteps(page(4), layout)).toThrow(ScoreError);
});
