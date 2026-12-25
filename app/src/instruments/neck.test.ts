import {expect, test} from "vitest";
import {mounted, stepWith} from "../../tests/mounted.ts";
import {note} from "../../tests/pieces.ts";
import type {Step} from "../timeline/steps.ts";
import {INSTRUMENTS} from "./instruments.ts";
import Neck from "./Neck.svelte";
import {fretsShown, placesFor} from "./neck.ts";

const at = (...frets: number[]) => frets.map(fret => ({string: 0, fret}));

test("a large screen shows the frets up to 12 or to the highest one used", () => {
  expect([fretsShown([], false), fretsShown(at(3, 9), false), fretsShown(at(0, 15), false)]).toEqual([{from: 0, to: 12}, {from: 0, to: 12}, {from: 0, to: 15}]);
});

test("a phone shows the frets used, at least five, and the open strings only where they are near", () => {
  expect([[], [0, 3], [1], [5, 9], [5, 12], [21]].map(frets => fretsShown(at(...frets), true)))
    .toEqual([{from: 0, to: 5}, {from: 0, to: 5}, {from: 0, to: 5}, {from: 5, to: 9}, {from: 5, to: 12}, {from: 18, to: 22}]);
});

test("the instrument's notes get places where they sound, an octave below what is written; voices and grace notes get none", () => {
  const notes = [note(0, 0, 4, "E3", "R", {id: 0}), note(0, 1, 1, "B3", "L", {id: 1}), note(0, 1, 1, "B4", "V1", {id: 2}), note(0, 1, 0, "C4", "R", {id: 3, graceTo: 1})];
  const timed = notes.map(note => ({...note, start: note.at, end: note.at + note.length, struck: true, sources: []}));
  expect([...placesFor(timed, INSTRUMENTS.guitar.lower)]).toEqual([[0, {string: 0, fret: 0}], [1, {string: 1, fret: 2}]]);
});

test("printed places are kept, also two of the same pitch and beyond the usual frets", () => {
  const printed = [note(0, 0, 1, "E5", "R", {id: 0, string: 5}), note(0, 0, 1, "E5", "R", {id: 1, string: 4}), note(0, 1, 1, "B6", "R", {id: 2, string: 4})];
  const timed = printed.map(note => ({...note, start: note.at, end: note.at + note.length, struck: true, sources: []}));
  expect([...placesFor(timed, INSTRUMENTS.guitar.lower)].sort(([a], [b]) => a - b)).toEqual([[0, {string: 5, fret: 0}], [1, {string: 4, fret: 5}], [2, {string: 4, fret: 24}]]);
});

const places = new Map([[1, {string: 4, fret: 1}], [2, {string: 5, fret: 0}], [3, null]]);
const shown = (step?: Step) => mounted(Neck, {step, places, lower: 12, frets: {from: 0, to: 12}, style: "plain"});
const chord = stepWith({struck: [note(0, 0, 1, "C5", "R", {id: 1})], held: [note(0, 0, 1, "E5", "R", {id: 2})]});

test("the suggested place is a dot with the name, and the others are rings without one", () => {
  const neck = shown(chord), dots = [...neck.querySelectorAll<HTMLElement>(".dot")], rings = [...neck.querySelectorAll<HTMLElement>(".ring")];
  expect(dots.map(dot => [dot.textContent.trim(), dot.dataset.place, dot.classList.contains("held")])).toEqual([["C", "4 1", false], ["E", "5 0", true]]);
  expect(rings.map(ring => [ring.textContent, ring.dataset.place])).toEqual([["", "3 5"], ["", "2 10"], ["", "4 5"], ["", "3 9"]]);
  const nut = neck.querySelector(".nut")!.getBoundingClientRect();
  expect(dots[1].getBoundingClientRect().right).toBeLessThanOrEqual(nut.left);
  expect([...neck.querySelectorAll(".only-heard li")].map(item => item.textContent)).toEqual(["C5: string 2, fret 1", "E5: string 1, open"]);
});

test("a muted string is a cross, and isn't said to be open", () => {
  const neck = shown(stepWith({struck: [note(0, 0, 1, "E5", "R", {id: 2, muted: true})]}));
  expect([neck.querySelector(".dot")!.textContent.trim(), neck.querySelector(".only-heard li")!.textContent]).toEqual(["×", "X, muted"]);
});

test("a note for which the hand has no place only gets rings, and a voice nothing", () => {
  const neck = shown(stepWith({struck: [note(0, 0, 1, "C5", "R", {id: 3}), note(0, 0, 1, "G4", "V1", {id: 4})]}));
  expect([neck.querySelectorAll(".dot").length, neck.querySelectorAll(".ring").length]).toEqual([0, 3]);
});

test("a tap on the neck says what sounds there, and on which string", () => {
  const tapped: [number, number][] = [];
  const target = mounted(Neck, {step: undefined, places, lower: 12, frets: {from: 0, to: 12}, style: "plain", ontap: (midi: number, string: number) => { tapped.push([midi, string]); }});
  target.style.cssText = "width: 650px; --side: 0px; --keyboard-width: 650px; --neck-height: 140px";
  const neck = target.querySelector(".neck")!, {left, top} = neck.getBoundingClientRect();
  const tap = (fret: number, line: number) => neck.dispatchEvent(new MouseEvent("click", {bubbles: true, clientX: left + (fret + 0.5) * 50, clientY: top + (line + 0.5) * 20}));
  tap(2, 5);
  tap(0, 0);
  tap(3, 6);  // the numbers of the frets
  expect(tapped).toEqual([[42, 0], [64, 5]]);
});
