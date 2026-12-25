import {expect, test} from "vitest";
import {stepWith} from "../../tests/mounted.ts";
import {note} from "../../tests/pieces.ts";
import {midi} from "../score/read.ts";
import {askedOf, StepCheck} from "./step.ts";

const C = 60, D = 62, E = 64;
const asked = (notes: number[], allowed: number[] = []) => ({notes: new Set(notes), allowed: new Set(allowed)});
const check = (notes: number[], {allowed = [] as number[], pedal = false} = {}) => {
  const one = new StepCheck(asked(notes, allowed), pedal);
  const key = (kind: "down" | "up") => (...keys: number[]) => { for (const midi of keys) one.hear({kind, midi, time: 0}); return one.done; };
  return {one, down: key("down"), up: key("up"), pedal: (down: boolean) => { one.hear({kind: "pedal", down, time: 0}); return one.done; }};
};

test("a chord is done once all its notes sound together, one after the other or at once", () => {
  const {one, down, up} = check([C, E]);
  expect([down(C), [...one.played.right], up(C), [...one.played.right], down(E), down(C)]).toEqual([false, [C], false, [], false, true]);
});

test("the pedal holds what was pressed, until it goes up", () => {
  const {down, up, pedal, one} = check([C, E], {pedal: true});
  expect([down(C), up(C), pedal(false), [...one.played.right]]).toEqual([false, false, false, []]);
  expect([pedal(true), down(C), up(C), down(E)]).toEqual([false, false, false, true]);
});

test("a wrong key has to go up again, also with the pedal down, and is remembered", () => {
  const {one, down, up} = check([C, E], {pedal: true});
  expect(down(C, D, E)).toBe(false);
  expect([one.played.wrong, [...one.played.wrongNow]]).toEqual([[D], [D]]);
  expect(up(D)).toBe(true);
  expect([one.played.wrong, [...one.played.wrongNow]]).toEqual([[D], []]);
});

test("a key from before counts for nothing until it is pressed again", () => {
  const {one, down, up} = check([C]);
  expect([up(D), up(C), one.played.wrong]).toEqual([false, false, []]);
  expect(down(C)).toBe(true);
});

test("a grace note or one that is held on is never needed and never wrong", () => {
  const {one, down} = check([C], {allowed: [D]});
  expect([down(D), one.played.wrong, down(C)]).toEqual([false, [], true]);
});

test("asked for is what starts in the rows of the user, each key once", () => {
  const step = stepWith({struck: [note(0, 0, 1, "C4", "R"), note(0, 0, 1, "C4", "L"), note(0, 0, 1, "E4", "L"), note(0, 0, 1, "G4", "V1")],
    held: [note(0, 0, 1, "A4", "R")], grace: [note(0, 0, 0, "D4", "R", {graceTo: 0})]});
  expect(askedOf(step, ["R", "L"], midi)).toEqual(asked([C, E], [D, 69]));
  expect(askedOf(step, ["R"], midi)).toEqual(asked([C], [D, 69]));
  expect(askedOf(step, [], midi)).toEqual(asked([]));
});
