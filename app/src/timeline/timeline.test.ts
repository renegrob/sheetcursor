import {expect, test} from "vitest";
import {bar, elisePage, note, page} from "../../tests/pieces.ts";
import {TICKS} from "../score/types.ts";
import {joinPages} from "./timeline.ts";

const three = {beats: 3, beatType: 4}, start = {tieStart: true}, stop = {tieStop: true};

test("pages follow each other, with the time signature in force and every row", () => {
  const t = joinPages([
    page([bar(3, {meter: three}), bar(3)], [note(1, 1, 1)]),
    page([bar(3)], [note(0, 2, 1, "D4"), note(0, 2, 1, "E4", "V1")]),
  ]);
  expect(t.bars.map(b => [b.start / TICKS, b.number, b.page, b.barOnPage])).toEqual([[0, 1, 0, 0], [3, 2, 0, 1], [6, 3, 1, 0]]);
  expect(t.bars.map(b => b.meter)).toEqual([three, three, three]);
  expect(t.notes.map(n => [n.bar, n.row, n.start / TICKS, n.end / TICKS])).toEqual(
    [[1, "R", 4, 5], [2, "R", 8, 9], [2, "V1", 8, 9]]);
  expect(new Set(t.notes.map(n => n.id)).size).toBe(3);
});

test("a short first bar is the upbeat, number 0", async () => {
  expect(joinPages([await elisePage()]).bars.map(b => b.number)).toEqual(Array.from({length: 23}, (_, i) => i));
});

test("without a time signature a bar counts as 4/4", () => {
  const numbers = (first: number) => joinPages([page([bar(first), bar(2)])]).bars.map(b => b.number);
  expect(numbers(3)).toEqual([0, 1]);
  expect(numbers(4)).toEqual([1, 2]);
});

test("a tied chain over a bar line and a page is one note", () => {
  const t = joinPages([
    page([bar(), bar()], [note(0, 3, 1, "C4", "R", start), note(1, 0, 4, "C4", "R", {...start, ...stop})]),
    page([bar()], [note(0, 0, 2, "C4", "R", stop), note(0, 2, 1)]),
  ]);
  expect(t.notes.map(n => [n.start / TICKS, n.end / TICKS, n.length / TICKS, n.struck])).toEqual(
    [[3, 10, 7, true], [10, 11, 1, true]]);
});

test("a tie end that fits no start is a normal note", () => {
  const t = joinPages([page([bar()], [
    note(0, 0, 1, "C4", "R", start), note(0, 1, 1, "D4", "R", stop), note(0, 1, 1, "C4", "L", stop), note(0, 2, 1, "C4", "R", stop),
  ])]);
  expect(t.notes.map(n => n.end / TICKS)).toEqual([1, 2, 2, 3]);
});

test("voices that share a pitch are each tied on", () => {
  const ends = (...notes: Parameters<typeof page>[1] & {}) => joinPages([page([bar(), bar()], notes)]).notes.map(n => n.end / TICKS);
  expect(ends(note(0, 0, 4, "C4", "R", start), note(0, 0, 4, "C4", "R", start),
    note(1, 0, 4, "C4", "R", stop), note(1, 0, 4, "C4", "R", stop))).toEqual([8, 8]);
  expect(ends(note(0, 0, 1, "C4", "R", start), note(0, 0, 4, "C4", "R", start),
    note(0, 1, 1, "C4", "R", stop), note(1, 0, 4, "C4", "R", stop))).toEqual([2, 8]);
});

test("pedal marks become spans", () => {
  const mark = (bar: number, at: number, down: boolean) => ({bar, at: at * TICKS, down});
  const t = joinPages([
    page([bar()], [], [mark(0, 0, false), mark(0, 1, true), mark(0, 2, false), mark(0, 2, true)]),
    page([bar()], [], [mark(0, 1, false), mark(0, 3, true)]),
  ]);
  expect(t.pedal!.map(([from, to]) => [from / TICKS, to / TICKS])).toEqual([[1, 2], [2, 5], [7, 8]]);
  expect(joinPages([page([bar()])]).pedal).toBeNull();
  expect(joinPages([page([bar()], [], [mark(0, 1, false)])]).pedal).toBeNull();  // only a lifting: no marks
});
