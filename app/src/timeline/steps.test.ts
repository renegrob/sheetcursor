import {beforeAll, describe, expect, test} from "vitest";
import {bar, elisePage, note, page} from "../../tests/pieces.ts";
import {TICKS, type Row} from "../score/types.ts";
import {samePlace, stepsOf, type Order, type Step} from "./steps.ts";
import {joinPages, type Timeline} from "./timeline.ts";

const names = (notes: Step["struck"]) => notes.map(n => n.step + n.octave);

describe("Für Elise", () => {
  let elise: Timeline;
  const steps = (...rows: Row[]) => stepsOf(elise, "printed", rows);
  beforeAll(async () => { elise = joinPages([await elisePage()]); });

  test("has a step for every moment a shown note starts", () => {
    expect(steps("R", "L").length).toBe(131);
    expect(steps("R").length).toBe(93);
  });

  test("a step keeps its place on the picture whatever rows are shown", () => {
    const both = new Map(steps("R", "L").map(s => [s.from, s.x]));
    for (const row of ["R", "L"] as const) expect(steps(row).every(s => s.x === both.get(s.from))).toBe(true);
  });

  test("rows without notes have no steps", () => {
    expect(steps("V1")).toEqual([]);
  });

  test("other rows: the same place or the next one", () => {
    const both = steps("R", "L"), left = steps("L");
    const rightOnly = both.find(s => s.from > left[0].from && !left.some(l => l.from === s.from))!;
    const found = samePlace(left, rightOnly);
    expect(left[found].from).toBeGreaterThan(rightOnly.from);
    expect(left[found - 1].from).toBeLessThan(rightOnly.from);
    expect(samePlace(left, left[3])).toBe(3);
    expect(samePlace(left, undefined)).toBe(0);
    expect(samePlace(left, both.at(-1))).toBe(left.length - 1);
    expect(samePlace([], both[3])).toBe(0);
  });
});

test("after a hand's last note the place is its last step, not the start", () => {
  const t = joinPages([page([bar()], [note(0, 0, 1, "C3", "L"), note(0, 1, 1, "D3", "L"), note(0, 3, 1)])]);
  expect(samePlace(stepsOf(t, "printed", ["L"]), stepsOf(t, "printed", ["R"])[0])).toBe(1);
});

test("a note still sounding is held", () => {
  const t = joinPages([page([bar()], [note(0, 0, 4, "C3", "L"), note(0, 0, 1, "E4"), note(0, 1, 1, "G4")])]);
  const steps = stepsOf(t, "printed", ["R", "L"]);
  expect(steps.map(s => [names(s.struck), names(s.held)])).toEqual([[["C3", "E4"], []], [["G4"], ["C3"]]]);
});

const grace = (at: number, pitch: string, in_ = 0) => note(in_, at, 0, pitch, "R", {graceTo: at * TICKS});

test("a grace note comes with its main note, also over a bar line, and adds no step", () => {
  const t = joinPages([page([bar(), bar()], [
    note(0, 0, 1, "E4"), grace(1, "F4"), note(0, 1, 3, "G4"), grace(4, "A4"), note(1, 0, 4, "B4"),
  ])]);
  expect(stepsOf(t, "printed", ["R"]).map(s => [names(s.struck), names(s.grace)])).toEqual(
    [[["E4"], []], [["G4"], ["F4"]], [["B4"], ["A4"]]]);
});

test("a grace note at a bar's end comes with the next bar's first step, also after a rest there", () => {
  const t = joinPages([page([bar(), bar()], [note(0, 0, 4, "C3", "L"), grace(4, "A4"), note(1, 1, 3, "B4")])]);
  expect(stepsOf(t, "printed", ["R", "L"]).map(s => names(s.grace))).toEqual([[], ["A4"]]);
});

test("a grace note at a bar's end is not carried over a jump", () => {
  // A | ending 1 :| ending 2, and the grace note closes ending 1
  const t = joinPages([page([bar(), bar(4, {endings: [1], repeatEnd: 2}), bar(4, {endings: [2]})],
    [note(0, 0, 4), note(1, 0, 4, "D4"), grace(4, "A4", 1), note(2, 1, 1, "E4")])]);
  const graces = (order: Order) => stepsOf(t, order, ["R"]).map(s => names(s.grace));
  expect(graces("printed")).toEqual([[], [], ["A4"]]);
  expect(graces("repeats")).toEqual([[], [], [], []]);
});

test("the order of the notes doesn't matter", () => {
  const t = joinPages([page([bar()], [note(0, 0, 1, "C4"), note(0, 1, 1, "D4")])]);
  expect(stepsOf({...t, notes: t.notes.toReversed()}, "printed", ["R"]).map(s => names(s.struck))).toEqual([["C4"], ["D4"]]);
});

describe("with repeats", () => {
  // |: C | D :| E, the D tied into E
  const t = joinPages([page([bar(4, {repeatStart: true}), bar(4, {repeatEnd: 2}), bar()], [
    note(0, 0, 4, "C4"), note(1, 0, 4, "D4", "L", {tieStart: true}), note(1, 0, 4, "G4"),
    note(2, 0, 4, "D4", "L", {tieStop: true}), note(2, 1, 1, "E4"),
  ])]);
  const steps = (order: Order) => stepsOf(t, order, ["R", "L"]);

  test("time goes on across the passes, the printed time comes back", () => {
    expect(steps("repeats").map(s => [s.at / TICKS, s.from / TICKS, s.bar, s.pass])).toEqual(
      [[0, 0, 0, 0], [4, 4, 1, 0], [8, 0, 0, 1], [12, 4, 1, 1], [17, 9, 2, 0]]);
  });

  test("a note is held on as far as the music continues in print order", () => {
    expect(steps("repeats").map(s => names(s.held))).toEqual([[], [], [], [], ["D4"]]);
    const jumped = joinPages([page([bar(4, {repeatEnd: 2}), bar()],
      [note(0, 0, 4, "C4", "L", {tieStart: true}), note(1, 0, 4, "C4", "L", {tieStop: true}), note(1, 1, 1, "E4")])]);
    expect(stepsOf(jumped, "repeats", ["R", "L"]).map(s => names(s.held))).toEqual([[], [], ["C4"]]);
  });

  test("changing the order keeps the bar; the same pass if there is one", () => {
    const printed = steps("printed"), repeats = steps("repeats");
    expect(samePlace(printed, repeats[3])).toBe(1);
    expect(samePlace(repeats, printed[1])).toBe(1);
    expect(samePlace(repeats, repeats[3])).toBe(3);
    expect(samePlace(repeats, printed[2])).toBe(4);
  });
});
