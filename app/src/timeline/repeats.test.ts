import {expect, test} from "vitest";
import {bar} from "../../tests/pieces.ts";
import type {Bar} from "../score/types.ts";
import {playingOrder} from "./repeats.ts";

const order = (...bars: Partial<Bar>[]) => playingOrder(bars.map(more => bar(4, more))).join(" ");
const A = {}, start = {repeatStart: true}, end = {repeatEnd: 2};
const ending = (...endings: number[]) => ({endings}), endingAndBack = (...endings: number[]) => ({endings, repeatEnd: 2});

test("a repeat goes back to the start sign", () => {
  expect(order(A, start, end, A)).toBe("0 1 2 1 2 3");
});

test("without a start sign it goes back to the beginning or the last repeat end", () => {
  expect(order(A, end, A, end)).toBe("0 1 0 1 2 3 2 3");
});

test("first and second endings, and what follows them", () => {
  // the later repeat without a start sign goes back to after the endings
  expect(order(start, endingAndBack(1), ending(2), A, end)).toBe("0 1 0 2 3 4 3 4");
});

test("one ending for two passes, then a third", () => {
  expect(order(A, endingAndBack(1, 2), ending(3))).toBe("0 1 0 1 0 2");
});

test("separate first, second and third endings", () => {
  expect(order(A, endingAndBack(1), endingAndBack(2), ending(3), A)).toBe("0 1 0 2 0 3 4");
});

test("an ending that closes a repeat but has no later one goes back only once", () => {
  expect(order(A, endingAndBack(1), A)).toBe("0 1 0 2");
});

test("three times", () => {
  expect(order(A, {repeatEnd: 3})).toBe("0 1 0 1 0 1");
});

test("a start sign without an end, or a second ending without the first, changes nothing", () => {
  expect(order(A, start, A)).toBe("0 1 2");
  expect(order(A, ending(2), A)).toBe("0 1 2");
});
