// How sure homr was of each symbol must be kept with the right note.
import {expect, test} from "vitest";
import {scans} from "../../tests/scans.ts";
import type {Field} from "./protocol.ts";

const TYPES: Record<string, string> = {1: "whole", 2: "half", 4: "quarter", 8: "eighth", 16: "16th", 32: "32nd", 64: "64th"};

/** What a symbol such as "note_12." says: the written value, its dots, how many notes are in the time of others, and whether it is a grace note. */
function lengthOf(rhythm: string) {
  const [, digits, more] = /^(?:note|rest)_(\d+)([.G]*)$/.exec(rhythm)!, value = Number(digits);
  const plain = 2 ** Math.floor(Math.log2(value));
  return {type: TYPES[plain], dots: more.split(".").length - 1, tuplet: value === plain ? "" : `${value / gcd(value, plain)}:${plain / gcd(value, plain)}`, grace: more.includes("G")};
}
const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;

function lengthIn(note: Element) {
  const text = (name: string) => note.querySelector(name)?.textContent;
  const [actual, normal] = ["actual-notes", "normal-notes"].map(name => Number(text(name) ?? 1)), common = gcd(actual, normal);
  return {type: text("type"), dots: note.querySelectorAll("dot").length,
    tuplet: actual === normal ? "" : `${actual / common}:${normal / common}`, grace: note.querySelector("grace") !== null};
}

const SIGNS: Record<string, number> = {"#": 1, "##": 2, b: -1, bb: -2, N: 0, _: 0};

test.each(Object.entries(scans))("%s: each note of the MusicXML has its symbol", (_, {xml, sure}) => {
  const {symbols, notes, staves} = sure!;
  const written = [...new DOMParser().parseFromString(xml, "application/xml").querySelectorAll("note")];
  const first = (field: Field, i: number) => symbols[field].names[symbols[field].first[i]];
  expect(notes.length).toBe(written.length);
  expect(notes).not.toContain(null);
  expect(new Set(notes).size).toBe(notes.length);
  written.forEach((note, i) => {
    const symbol = notes[i]!, pitch = note.querySelector("pitch");
    expect(lengthIn(note)).toEqual(lengthOf(first("rhythm", symbol)));
    if (!pitch) {
      expect(first("pitch", symbol)).toMatch(/^[._]$/);  // homr writes a note without a pitch as a rest
      return;
    }
    const [step, alter, octave] = ["step", "alter", "octave"].map(name => pitch.querySelector(name)?.textContent ?? "0");
    expect(step + octave).toBe(first("pitch", symbol));
    expect(Number(alter)).toBe(SIGNS[first("lift", symbol)]);
    expect(note.querySelector("staff")!.textContent).toBe(first("position", symbol).startsWith("lower") ? "2" : "1");
  });
  for (const {names, first, firstSure, second, secondSure} of Object.values(symbols)) {
    const count = staves.reduce((sum, staff) => sum + staff, 0);
    expect([first, firstSure, second, secondSure].map(column => column.length)).toEqual([count, count, count, count]);
    first.forEach((name, i) => {
      expect(names[name]).not.toBe(names[second[i]]);
      expect(firstSure[i]).toBeGreaterThanOrEqual(secondSure[i]);
      expect(firstSure[i] + secondSure[i]).toBeLessThanOrEqual(1001);  // rounded
    });
  }
});
