import {describe, expect, test} from "vitest";
import {bar, elisePage, note, page} from "../../tests/pieces.ts";
import {correct, type Edit} from "../score/correct.ts";
import {TICKS, type Note} from "../score/types.ts";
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

test("a page without a time signature goes on in the one in force, also in its empty bars", () => {
  const six = {beats: 6, beatType: 8};
  const t = joinPages([page([bar(4), bar(3, {meter: six})]), page([bar(0), bar(3), bar(0, {meter: three})])]);
  expect(t.bars.map(b => [b.start / TICKS, b.length / TICKS, b.meter])).toEqual(
    [[0, 4, {beats: 4, beatType: 4}], [4, 3, six], [7, 3, six], [10, 3, six], [13, 3, three]]);
  expect(joinPages([page([bar(0), bar(0)])]).bars.map(b => [b.length / TICKS, b.number])).toEqual([[4, 1], [4, 2]]);
});

test("each bar has with it what is printed there", () => {
  const signed = bar(0, {key: -2, repeatEnd: 2, endings: [1], clefs: [{at: 0, part: 0, staff: 2, sign: "G", line: 2, octave: 0}]});
  expect(joinPages([page([bar()]), page([signed])]).bars.map(b => b.printed)).toEqual([bar(), signed]);
});

describe("rows are named for the whole piece", () => {
  /** The rows of each page, for pages given as the staves of their parts. Each staff has a note. */
  const rows = (...pages: number[][]) => {
    const t = joinPages(pages.map(parts => page([bar()], parts.flatMap((staves, part) =>
      Array.from({length: staves}, (_, i) => note(0, 0, 1, "C4", "R", {part, staff: i + 1}))), [], parts)));
    return pages.map((_, p) => t.notes.filter(n => n.bar === p).map(n => n.row).join(" "));
  };

  test.each<[string, number[][], string[]]>([
    ["two staves are right and left, other parts are voices", [[1, 2, 1]], ["V1 R L V2"]],
    ["a piece of one staff is for the right hand", [[1], [1]], ["R", "R"]],
    ["a single staff after voice and piano is the right hand", [[1, 2], [1]], ["V1 R L", "R"]],
    ["a single staff between pages with voice and piano is the voice", [[1, 2], [1], [1], [1, 2]], ["V1 R L", "V1", "V1", "V1 R L"]],
    ["a single staff between pages for piano alone is the right hand", [[2], [1], [2]], ["R L", "R", "R L"]],
    ["a single staff in a piece of voices alone is a voice", [[1, 1], [1]], ["V1 V2", "V1"]],
  ])("%s", (_, pages, expected) => expect(rows(...pages)).toEqual(expected));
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

test("where a page is missing the bar before it says so, and no tie goes over it", () => {
  const pages = [page([bar(), bar()], [note(1, 3, 1, "C4", "R", start)]), page([bar()], [note(0, 0, 2, "C4", "R", stop)])];
  const t = joinPages(pages, [0, 1]);
  expect(t.bars.map(b => !!b.gap)).toEqual([false, true, false]);
  expect(t.notes.map(n => [n.start / TICKS, n.end / TICKS])).toEqual([[7, 8], [8, 10]]);
  expect(joinPages(pages, [2]).bars.map(b => !!b.gap)).toEqual([false, false, true]);
});

test("a tie over a page break joins, also when the bar before it was read too short", () => {
  const spans = (last: Note[], next: Note[]) =>
    joinPages([page([bar(), bar()], last), page([bar(), bar()], next)]).notes.map(n => [n.start / TICKS, n.end / TICKS]);
  const left = note(1, 0, 4, "C3", "L");  // the bar is as long as this hand
  expect(spans([left, note(1, 1, 2, "C4", "R", start)], [note(0, 0, 2, "C4", "R", stop)])).toEqual([[4, 8], [5, 10]]);
  expect(spans([left, note(1, 1, 2, "C4", "R", start)], [note(0, 0, 4, "C4", "R", {...start, ...stop}), note(1, 0, 1, "C4", "R", stop)]))
    .toEqual([[4, 8], [5, 13]]);
  // not from an earlier bar, and not to a later note
  expect(spans([note(0, 1, 2, "C4", "R", start), left], [note(0, 0, 2, "C4", "R", stop)])).toEqual([[1, 3], [4, 8], [8, 10]]);
  expect(spans([left, note(1, 1, 2, "C4", "R", start)], [note(0, 1, 2, "C4", "R", stop)])).toEqual([[4, 8], [5, 7], [9, 11]]);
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

test("where a staff has tablature, the lowest one is the instrument's on every page, and those above are voices", () => {
  const four = [bar()], song = page(four, [], [], [1, 1]), alone = page(four, [], [], [1]);
  expect(joinPages([{...song, tab: true}, song, alone]).rows).toEqual([[["V1"], ["R"]], [["V1"], ["R"]], [["R"]]]);
  expect(joinPages([song, alone]).rows).toEqual([[["V1"], ["V2"]], [["V1"]]]);
  expect(joinPages([song, alone], [], {line: 1}).rows).toEqual([[["V1"], ["R"]], [["R"]]]);  // or where the instrument plays it
});

test("a note knows how far its clef lowers it, from where the clef stands on", () => {
  const clef = (at: number, octave: number, staff = 1) => ({at: at * TICKS, part: 0, staff, sign: "G" as const, line: 2, octave});
  const t = joinPages([page([bar(4, {clefs: [clef(0, -1), clef(0, 0, 2)]}), bar(4, {clefs: [clef(2, 0)]})],
    [note(0, 0, 4, "E2"), note(0, 0, 4, "E3", "L"), note(1, 0, 2, "E2"), note(1, 2, 2, "E3")], [], [2]), page([bar()], [note(0, 0, 4)], [], [2])]);
  expect(t.notes.map(note => note.clefOctave)).toEqual([-1, undefined, -1, undefined, undefined]);
});

describe("corrected notes", () => {
  test("a hand set by the user counts instead of the staff, but not for a voice", () => {
    const left = {hand: "L" as const}, t = joinPages([page([bar()], [note(0, 0, 1, "C4", "R", {...left, x: 0.3}), note(0, 1, 1, "C3", "L", {hand: "R"}), note(0, 2, 1, "D4", "V1", left)])]);
    expect(t.notes.map(({row, staff, x}) => [row, staff, x])).toEqual([["L", 1, 0.3], ["R", 2, 0.5], ["V1", 1, 0.5]]);
  });

  test("a tied note knows all its printed notes, also over a page break", () => {
    const t = joinPages([page([bar(), bar()], [note(0, 0, 1), note(0, 3, 1, "D4", "R", start), note(1, 0, 4, "D4", "R", {...start, ...stop})]),
      page([bar()], [note(0, 0, 1, "D4", "R", stop)])]);
    expect(t.notes.map(({sources}) => sources.map(({page, source}) => [page, source]))).toEqual([[[0, 0]], [[0, 1], [0, 2], [1, 0]]]);
  });

  test("repeat signs set by the user count", () => {
    const three = page([bar(), bar(), bar()]), order = (...edits: Edit[]) => joinPages([correct(three, edits)]).repeated;
    expect(order({when: 1, kind: "repeat", bar: 1, times: 4})).toEqual([0, 1, 0, 1, 0, 1, 0, 1, 2]);
    expect(order({when: 1, kind: "repeat", bar: 1, start: true, times: 2})).toEqual([0, 1, 1, 2]);
  });
});
