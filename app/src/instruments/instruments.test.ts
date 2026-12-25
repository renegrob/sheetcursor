import {expect, test} from "vitest";
import {note} from "../../tests/pieces.ts";
import {guess, INSTRUMENTS, sounding} from "./instruments.ts";

test("tablature on any page tells of a guitar, unless a part has staves for two hands", () => {
  const staff = {parts: [1]}, tab = {parts: [1], tab: true as const}, piano = {parts: [2]};
  expect([guess([staff, tab]), guess([{parts: [1, 1], tab: true}])]).toEqual(["guitar", "guitar"]);
  expect([guess([staff]), guess([]), guess([tab, piano]), guess([{parts: [1, 2], tab: true}])]).toEqual(Array(4).fill("piano"));
});

test("under a clef with a small 8 below, the guitar's notes are already as low as they sound; a voice always is", () => {
  const heard = (pitch: string, row: "R" | "V1", clefOctave?: number) =>
    sounding({...note(0, 0, 1, pitch, row), start: 0, end: 1, struck: true, sources: [], clefOctave}, INSTRUMENTS.guitar);
  expect([heard("E3", "R"), heard("E2", "R", -1), heard("E4", "R", 1), heard("E3", "V1", -1)]).toEqual([40, 40, 52, 52]);
});
