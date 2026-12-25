import {expect, test} from "vitest";
import {bar, note, page} from "../../tests/pieces.ts";
import {correct} from "../score/correct.ts";
import {TICKS, type Bar} from "../score/types.ts";
import {doubtsOf, nextDoubt} from "./doubts.ts";
import {joinPages} from "./timeline.ts";

const FOUR = {beats: 4, beatType: 4}, end = (staff: number, quarters: number, voice = 1) => ({part: 0, staff, voice, end: quarters * TICKS});
/** A bar in which the two hands last this long. */
const hands = (right: number, left: number, more: Partial<Bar> = {}) => bar(Math.max(right, left), {ends: [end(1, right), end(2, left)], ...more});
const bars = (...pages: Bar[][]) => doubtsOf(joinPages(pages.map(bars => page(bars))), () => false).map(({bar}) => bar);
const first = hands(4, 4, {meter: FOUR}), full = hands(4, 4);

test("a bar is in doubt if a hand lasts longer or shorter than the time signature says", () => {
  expect(bars([first, hands(4, 3.5), hands(5, 4), full, full])).toEqual([1, 2]);
  expect(bars([first, bar(4, {ends: [end(1, 2, 1), end(1, 4, 2)]}), bar(0), full])).toEqual([]);  // the longest voice counts, and an empty bar is a rest
});

test("not the first and last bar of the piece, but those of the pages between", () => {
  expect(bars([hands(1, 1, {meter: FOUR}), full, hands(3, 3)], [hands(3, 3), full, hands(3, 3)])).toEqual([2, 3]);
});

test("a time signature counts from where it stands, also a guessed one, and without any there is no doubt", () => {
  expect(bars([first, full, hands(3, 3, {meter: {beats: 3, beatType: 4}}), hands(4, 4), full])).toEqual([3]);
  expect(bars([hands(4, 4, {meter: {...FOUR, guessed: true}}), hands(3, 3), full])).toEqual([1]);
  expect(bars([full, hands(3, 3), full])).toEqual([]);
});

test("notes that are often read wrong are in doubt, in the order of the piece, and nothing on checked pages", () => {
  const one = page([first, hands(3, 3), full], [note(1, 1, 1, "D2", "L", {unsure: true}), note(0, 0, 1, "C2", "L", {unsure: true})]);
  const t = joinPages([one, one]);
  expect(doubtsOf(t, () => false).map(({bar, note}) => [bar, note?.step])).toEqual([[0, "C"], [1, undefined], [1, "D"], [3, "C"], [4, undefined], [4, "D"]]);
  expect(doubtsOf(t, page => page === 0).map(({bar}) => bar)).toEqual([3, 4, 4]);
});

test("a tied note is in doubt if any of its printed ones is", () => {
  const t = joinPages([page([first, full], [note(0, 0, 4, "C2", "L", {tieStart: true}), note(1, 0, 4, "C2", "L", {tieStop: true, unsure: true})])]);
  expect(doubtsOf(t, () => false)).toHaveLength(1);
});

test("the user's word ends the doubt, and a wrong length brings one", () => {
  const score = page([first, hands(3.5, 4), full], [note(1, 0, 1, "C4"), note(0, 0, 4, "C2", "L", {unsure: true})]);
  const left = (...edits: Parameters<typeof correct>[1]) => doubtsOf(joinPages([correct(score, edits)]), () => false).map(({bar}) => bar);
  expect(left()).toEqual([0, 1]);
  expect(left({when: 1, kind: "right", note: 1}, {when: 2, kind: "right", bar: 1})).toEqual([]);
  expect(left({when: 1, kind: "pitch", note: 1, step: "D", alter: 0, octave: 2}, {when: 2, kind: "length", note: 0, length: 1.5 * TICKS})).toEqual([]);
  expect(left({when: 1, kind: "length", note: 0, length: 3 * TICKS})).toEqual([0, 1]);
});

test("the next one comes after the place, or after the one that is looked at, and after the last the first", () => {
  const score = page([first, hands(3, 3), full], [note(1, 1, 1, "D2", "L", {unsure: true}), note(0, 0, 1, "C2", "L", {unsure: true})]);
  const doubts = doubtsOf(joinPages([score]), () => false), [c, short, d] = doubts;
  const from = (bar: number, quarters: number) => nextDoubt(doubts, undefined, {bar, from: quarters * TICKS});
  expect([from(0, 0), from(1, 4), from(1, 5), from(2, 7)]).toEqual([short, d, c, c]);
  expect([nextDoubt(doubts, c, {bar: 0, from: 0}), nextDoubt(doubts, d, {bar: 1, from: 0}), nextDoubt([], undefined, undefined)]).toEqual([short, c, undefined]);
});
