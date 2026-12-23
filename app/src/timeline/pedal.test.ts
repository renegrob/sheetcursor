import {beforeAll, describe, expect, test} from "vitest";
import {bar, elisePage, note, page} from "../../tests/pieces.ts";
import {TICKS, type Note} from "../score/types.ts";
import {defaultRule, pedalSpans, type PedalRule} from "./pedal.ts";
import {joinPages, type Timeline} from "./timeline.ts";

const spans = (t: Timeline, rule: PedalRule) => pedalSpans(t, rule).map(([from, to]) => [from / TICKS, to / TICKS]);
const piece = (bars: number, notes: Note[]) => joinPages([page(Array(bars).fill(bar()), notes)]);
const chord = (in_: number, ...pitches: string[]) => pitches.map(p => note(in_, 0, 4, p));

describe("Für Elise", () => {
  let elise: Timeline;
  beforeAll(async () => { elise = joinPages([await elisePage()]); });

  test("has the pedal as marked on the sheet", () => {
    const marked = spans(elise, "sheet");
    expect(defaultRule(elise)).toBe("sheet");
    expect(marked.length).toBe(14);
    expect(marked[0]).toEqual([2, 3.375]);
    expect(marked.at(-1)).toEqual([30.5, 31.875]);
  });

  test("changes with the harmony", () => {
    expect(spans(elise, "harmony").map(s => s[0])).toEqual(
      [0, 2, 3.5, 5, 8, 9.5, 11, 12.5, 14, 15.5, 17, 18.5, 21.5, 24.5, 26, 29, 30.5, 32]);
  });
});

test("a long harmony changes at least every second bar", () => {
  const t = piece(4, [...[0, 1, 2].flatMap(b => chord(b, "C4", "E4", "G4")), ...chord(3, "G4", "B4", "D5")]);
  expect(defaultRule(t)).toBe("harmony");
  expect(spans(t, "harmony")).toEqual([[0, 8], [8, 12], [12, 16]]);
  expect(spans(t, "sheet")).toEqual(spans(t, "harmony"));  // without marks
  expect(spans(t, "bar")).toEqual([[0, 4], [4, 8], [8, 12], [12, 16]]);
});

test("passing notes don't change the harmony", () => {
  const passing = ["C5", "D5", "E5", "C5"];
  const t = piece(2, [0, 1].flatMap(b => [...chord(b, "C3", "E3", "G3"), ...passing.map((p, i) => note(b, i, 1, p))]));
  expect(spans(t, "harmony")).toEqual([[0, 8]]);
});

test("a new bass note changes the pedal, a broken chord going up doesn't", () => {
  const t = piece(1, ["C3", "G3", "B2", "G3"].map((p, i) => note(0, i, 1, p, "L")));
  expect(spans(t, "bass")).toEqual([[0, 2], [2, 4]]);
});

test("voice notes don't count", () => {
  const notes = [...chord(0, "C4", "E4", "G4"), ...chord(1, "G4", "B4", "D5")];
  const voice = [0, 1, 2, 3].map(i => note(0, i, 1, ["F2", "E2"][i % 2], "V1"));
  for (const rule of ["harmony", "bar", "bass"] as const) {
    expect(spans(piece(2, [...notes, ...voice]), rule)).toEqual(spans(piece(2, notes), rule));
  }
});
