import {expect, test} from "vitest";
import {mounted, stepWith} from "../../tests/mounted.ts";
import {note} from "../../tests/pieces.ts";
import type {Step} from "../timeline/steps.ts";
import Keyboard from "./Keyboard.svelte";
import {keysFor} from "./keyboard.ts";

const wide = [note(0, 0, 1, "E2"), note(0, 0, 1, "E6")];  // keys 40 and 88

test("the keyboard has whole octaves from C to C", () => {
  const keys = keysFor(wide), white = keys.filter(key => !key.black);
  expect([white.length, keys.length - white.length]).toEqual([36, 25]);
  expect([Math.min(...keys.map(key => key.midi)), Math.max(...keys.map(key => key.midi))]).toEqual([36, 96]);
  expect(white.at(-1)!.left + white.at(-1)!.width).toBeCloseTo(1);
  expect(keysFor([])).toEqual([]);
  expect([keysFor(wide, 1)[0].midi, keysFor(wide, 1).at(-1)!.midi, keysFor([note(0, 0, 1, "A0")], 1)[0].midi]).toEqual([24, 108, 12]);  // with one octave more
});

test("every black key lies over the gap of its neighbours", () => {
  const keys = keysFor(wide), at = new Map(keys.map(key => [key.midi, key]));
  for (const key of keys.filter(key => key.black)) {
    const below = at.get(key.midi - 1)!, above = at.get(key.midi + 1)!;
    expect(key.left + key.width / 2).toBeCloseTo(above.left);
    expect([key.left > below.left, key.left + key.width < above.left + above.width]).toEqual([true, true]);
  }
});

const lit = (step?: Step, range?: typeof wide) =>
  [...mounted(Keyboard, {notes: wide, step, style: "plain", range}).querySelectorAll<HTMLElement>(".struck, .held")]
    .map(key => [key.classList.contains("struck") ? "struck" : "held", key.dataset.row, key.textContent.replace("\u200b", "").trim()]);

test("struck and held notes light their keys, grace notes don't", () => {
  expect(lit(stepWith({struck: [note(0, 0, 1, "E5")], held: [note(0, 0, 1, "A2", "L")], grace: [note(0, 0, 0, "D5")]})))
    .toEqual([["held", "L", "A"], ["struck", "R", "E"]]);
  expect(lit()).toEqual([]);
});

test("where both hands have one key, the struck note wins, then the right hand", () => {
  const [left, right] = [note(0, 0, 1, "E4", "L"), note(0, 0, 1, "E4", "R")];
  expect(lit(stepWith({struck: [left], held: [right]}))).toEqual([["struck", "L", "E"]]);
  expect(lit(stepWith({struck: [left, right]}))).toEqual([["struck", "R", "E"]]);
});

test("a range shows fewer octaves", () => {
  const shown = mounted(Keyboard, {notes: wide, step: undefined, style: "plain", range: [note(0, 0, 1, "E4")]});
  expect(shown.querySelectorAll("[data-key]")).toHaveLength(13);
});

test("a tapped key says which one it is", () => {
  const tapped: number[] = [], keyboard = mounted(Keyboard, {notes: wide, step: undefined, style: "plain", ontap: (midi: number) => { tapped.push(midi); }});
  keyboard.querySelector<HTMLElement>("[data-key='61']")!.click();
  expect(tapped).toEqual([61]);
});
