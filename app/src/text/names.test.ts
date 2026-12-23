import {expect, test} from "vitest";
import type {Note} from "../score/types.ts";
import {fullName, noteName, type NameStyle} from "./names.ts";

const pitch = (step: string, alter = 0) => ({step: step as Note["step"], alter, octave: 4});
const names = (style: NameStyle, language: string, ...pitches: [string, number?][]) =>
  pitches.map(([step, alter]) => noteName(pitch(step, alter), style, language));

test("plain names keep the printed sharp or flat", () => {
  expect(names("plain", "en", ["C"], ["C", 1], ["E", -1], ["D", 1], ["F", 2], ["B", -2]))
    .toEqual(["C", "C♯", "E♭", "D♯", "F♯♯", "B♭♭"]);
});

test("German names", () => {
  expect(names("german", "de", ["B"], ["B", -1], ["C", 1], ["E", -1], ["A", -1], ["D", -1], ["F", 1], ["B", 1]))
    .toEqual(["H", "B", "Cis", "Es", "As", "Des", "Fis", "His"]);
  expect(names("german", "de", ["F", 2], ["E", -2], ["A", -2], ["D", -2], ["B", -2]))
    .toEqual(["Fisis", "Eses", "Ases", "Deses", "Heses"]);
});

test("Do, Re, Mi, where only French writes Ré", () => {
  expect(names("solfege", "fr", ["C", 1], ["D"], ["B", -1])).toEqual(["Do♯", "Ré", "Si♭"]);
  expect(names("solfege", "it", ["D"], ["G"])).toEqual(["Re", "Sol"]);
});

test("the full name has the octave", () => {
  expect(fullName(pitch("C"), "plain", "en")).toBe("C4");
  expect(fullName(pitch("E", -1), "german", "de")).toBe("Es4");
});
