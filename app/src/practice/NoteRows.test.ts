import {expect, test} from "vitest";
import {page} from "vitest/browser";
import {mounted, stepWith} from "../../tests/mounted.ts";
import {note} from "../../tests/pieces.ts";
import {INSTRUMENTS} from "../instruments/instruments.ts";
import type {Row} from "../score/types.ts";
import type {Step} from "../timeline/steps.ts";
import NoteRows from "./NoteRows.svelte";

/** Each row as its label and what stands in it. */
const rowsOf = (rows: Row[], step?: Step) =>
  [...mounted(NoteRows, {rows, step, style: "plain"}).querySelectorAll("[role=group]")]
    .map(row => [...row.children].map(child => child.textContent.trim()));

test("a row per hand, left before right, with the notes from low to high", () => {
  const step = stepWith({struck: [note(0, 0, 1, "G4"), note(0, 0, 1, "C4"), note(0, 0, 1, "C2", "L")]});
  expect(rowsOf(["R", "L"], step)).toEqual([["Left", "C2"], ["Right", "C4", "G4"]]);
});

test("the voice stands above the hands, also where it rests; several voices are numbered", () => {
  const step = stepWith({struck: [note(0, 0, 1, "C4")]});
  expect(rowsOf(["R", "L", "V1"], step)).toEqual([["Voice", "rest"], ["Left", "rest"], ["Right", "C4"]]);
  expect(rowsOf(["V1", "V2"], stepWith({struck: [note(0, 0, 1, "A4", "V2")]}))).toEqual([["Voice 1", "rest"], ["Voice 2", "A4"]]);
});

test("without a step every row rests", () => {
  expect(rowsOf(["R", "L"])).toEqual([["Left", "rest"], ["Right", "rest"]]);
});

test("grace notes come first and say so, held notes come last and look different", () => {
  const step = stepWith({struck: [note(0, 0, 1, "E5")], held: [note(0, 0, 4, "C4")], grace: [note(0, 0, 0, "D5"), note(0, 0, 0, "C5")]});
  const notes = [...mounted(NoteRows, {rows: ["R"], step, style: "plain"}).querySelectorAll<HTMLElement>(".note")];
  expect(notes.map(n => [n.textContent.replace(/\s+/g, " "), n.title])).toEqual([["D5 grace note", "grace note"], ["C5 grace note", "grace note"], ["E5", ""], ["C4 held", ""]]);
  const [, , struck, held] = notes.map(n => getComputedStyle(n));
  expect(struck.backgroundColor).toBe(struck.borderColor);
  expect(held.backgroundColor).toBe("rgba(0, 0, 0, 0)");
});

test("the rows are 600 pixels wide even above a narrow keyboard", async () => {
  await page.viewport(1200, 800);  // no phone
  const target = mounted(NoteRows, {rows: ["R", "L"], style: "plain", step: undefined});
  target.style.cssText = "width: 1000px; --side: 16px; --keyboard-width: 300px";
  const [left, right] = [...target.querySelectorAll("[role=group]")].map(row => row.getBoundingClientRect());
  expect(Math.max(left.right, right.right) - left.left).toBeCloseTo(600);
  target.style.width = "400px";
  expect(target.querySelector("[role=group]")!.getBoundingClientRect().width).toBeLessThanOrEqual(400 - 32);
});

test("wrong keys stand at the nearer hand without moving anything, and each is announced, also the same one again", async () => {
  await page.viewport(390, 800);
  const step = stepWith({struck: [note(0, 0, 1, "C4"), ...["F4", "G4", "C5"].map(pitch => note(0, 0, 1, pitch, "R", {alter: 1})), note(0, 0, 1, "C2", "L")]});
  const played = (...wrong: number[]) => ({right: new Set([60]), missed: new Set<number>(), wrong, wrongNow: new Set(wrong)});
  const show = (...wrong: number[]) => {
    const target = mounted(NoteRows, {rows: ["R", "L"], step, style: "solfege", listening: true, played: played(...wrong)});
    target.style.width = "390px";
    return target;
  };
  const target = show(37, 70, 61);
  expect([...target.querySelectorAll("[role=group]")].map(row => row.querySelectorAll(".wrong").length)).toEqual([1, 2]);
  expect(target.querySelector("[role=status]")!.textContent).toMatch(/^wrong: /);
  expect(target.getBoundingClientRect().height).toBe(show().getBoundingClientRect().height);
});

test("while correcting the notes are buttons, and one is picked", () => {
  const step = stepWith({struck: [note(0, 0, 1, "E5", "R", {id: 7}), note(0, 0, 1, "G5", "R", {id: 8})]}), picked: number[] = [];
  const buttons = [...mounted(NoteRows, {rows: ["R"], step, style: "plain", picked: step.struck[0], onpick: (note: {id: number}) => { picked.push(note.id); }}).querySelectorAll("button")];
  expect(buttons.map(button => [button.textContent.trim(), button.ariaPressed])).toEqual([["E5", "true"], ["G5", "false"]]);
  buttons[1].click();
  expect(picked).toEqual([8]);
});

test("lines stand as on the sheet, and another one that is on can go to the neck", () => {
  const lines = [{line: 1, number: 1, tab: false, on: true, neck: false}, {line: 2, number: 2, tab: true, on: true, neck: true}, {line: 3, number: 3, tab: true, on: true, neck: false}], asked: number[] = [];
  const step = stepWith({struck: [note(0, 0, 1, "C4"), note(0, 0, 1, "E4", "V1"), note(0, 0, 1, "G4", "V3")]});
  const target = mounted(NoteRows, {rows: ["R", "V1", "V3"], step, style: "plain", instrument: INSTRUMENTS.guitar, lines, onneck: (line: number) => asked.push(line)});
  expect([...target.querySelectorAll("[role=group]")].map(row => [...row.children].map(child => child.textContent.trim())))
    .toEqual([["Line 1", "E4", "Show on the neck"], ["Line 2", "C4", "on the neck"], ["Line 3", "G4", "Show on the neck"]]);
  target.querySelectorAll<HTMLButtonElement>("button")[1].click();
  expect(asked).toEqual([3]);
});
