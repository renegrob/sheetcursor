import {beforeEach, expect, onTestFinished, test} from "vitest";
import {INSTRUMENTS} from "../instruments/instruments.ts";
import type {PlayAlong} from "../along/along.svelte.ts";
import type {Player} from "../player/player.svelte.ts";
import {onKey} from "./keys.ts";
import type {Editing} from "./editing.svelte.ts";
import type {Practice} from "./practice.svelte.ts";

let did: string[], practice: Practice, player: Player, editing: Editing, along: PlayAlong;

beforeEach(() => {
  did = [];
  const say = (what: string) => () => { did.push(what); };
  practice = {instrumentShown: true, instrument: INSTRUMENTS.piano, hasInstrument: true, voice: false, hasVoice: true, lines: [], metronome: false, sound: true, pedal: true,
    toggleLoop: say("loop"), nextHands: say("hands")} as unknown as Practice;
  editing = {on: false, undo: say("undo"), remove: say("remove"), stepBy: (by: number) => { did.push(by > 0 ? "higher" : "lower"); }} as unknown as Editing;
  along = {on: false} as PlayAlong;
  player = {playing: false, play: say("play"), pause: say("pause"), forward: say("forward"), back: say("back")} as unknown as Player;
});

/** Presses a key on an element, given as HTML, and says whether the browser's own use of the key was stopped. */
function press(key: string, html = "<p></p>", more: KeyboardEventInit = {}, type = "keydown") {
  const box = document.body.appendChild(document.createElement("div"));
  box.innerHTML = html;
  const listen = (event: Event) => onKey(event as KeyboardEvent, practice, player, editing, along);
  addEventListener(type, listen);
  onTestFinished(() => { box.remove(); });
  const event = new KeyboardEvent(type, {key, bubbles: true, cancelable: true, ...more});
  box.firstElementChild!.dispatchEvent(event);
  removeEventListener(type, listen);
  box.remove();
  return event.defaultPrevented;
}

const switches = () => {
  const {instrumentShown, voice, metronome, sound, pedal} = practice;
  return {instrumentShown, voice, metronome, sound, pedal};
};

test("a number switches the line that has it, and the voice's key then does nothing", () => {
  Object.assign(practice, {lines: [{line: 0, number: 1}, {line: 1, number: 2}], toggleLine: (line: number) => { did.push(`line ${line}`); }});
  for (const key of ["2", "1", "3", "v"]) press(key);
  expect([did, practice.voice]).toEqual([["line 1", "line 0"], false]);
});

test("keys that step, play, loop and change hands", () => {
  for (const key of ["ArrowRight", "PageDown", "ArrowLeft", "PageUp", " ", "l", "h"]) expect(press(key)).toBe(true);
  expect(did).toEqual(["forward", "forward", "back", "back", "play", "loop", "hands"]);
  practice.instrumentShown = false;
  press("h");  // no hands to choose from
  expect(did).toHaveLength(7);
  Object.assign(player, {playing: true});
  press(" ");
  expect(did.at(-1)).toBe("pause");
});

test.each([["k", "instrumentShown"], ["v", "voice"], ["m", "sound"], ["t", "metronome"], ["p", "pedal"]] as const)("%s switches the %s, also as a capital", (key, name) => {
  const before = switches();
  press(key);
  expect(switches()).toEqual({...before, [name]: !before[name]});
  press(key.toUpperCase());
  expect(switches()).toEqual(before);
});

test("A switches playing along on and off", () => {
  press("a");
  expect(along.on).toBe(true);
  press("A");
  expect(along.on).toBe(false);
});

test("on the guitar the keys for hands and pedal do nothing", () => {
  practice = {...practice, instrument: INSTRUMENTS.guitar} as Practice;
  const before = switches();
  for (const key of ["h", "p"]) press(key);
  expect([did, switches()]).toEqual([[], before]);
});

test("without a voice its key does nothing", () => {
  practice = {...practice, hasVoice: false} as Practice;
  press("v");
  expect(practice.voice).toBe(false);
});

test("a key held down goes on stepping, but switches once", () => {
  for (const key of ["ArrowRight", "l", " "]) expect(press(key, undefined, {repeat: true})).toBe(true);
  expect(did).toEqual(["forward"]);
});

test("nothing happens in a text field, with Ctrl, Alt or Meta, with other keys, or while a dialog is open", () => {
  const before = switches();
  for (const key of ["ArrowRight", " ", "l", "m"]) {
    for (const field of ["<input>", "<textarea></textarea>", "<p contenteditable></p>", "<dialog open></dialog>"]) expect(press(key, field)).toBe(false);
    for (const held of ["ctrlKey", "altKey", "metaKey"]) expect(press(key, undefined, {[held]: true})).toBe(false);
  }
  expect(press("Enter")).toBe(false);
  expect([did, switches()]).toEqual([[], before]);
});

test("a slider or list keeps its arrow and page keys, and leaves the others to the app", () => {
  for (const field of [`<input type="range">`, "<select></select>"]) {
    for (const key of ["ArrowRight", "ArrowLeft", "PageDown", "PageUp"]) expect(press(key, field)).toBe(false);
    expect(press("l", field)).toBe(true);
  }
  expect(did).toEqual(["loop", "loop"]);
});

test("the space bar opens a focused list instead of playing, but plays on a slider", () => {
  for (const type of ["keydown", "keyup"]) expect(press(" ", "<select></select>", {}, type)).toBe(false);
  expect(did).toEqual([]);
  expect(press(" ", `<input type="range">`)).toBe(true);
  expect(did).toEqual(["play"]);
});

test("releasing the space bar on a button doesn't press it either, as it would in Firefox", () => {
  expect(press(" ", "<button></button>", {}, "keyup")).toBe(true);
  expect(did).toEqual([]);
});

test("E starts and ends correcting, and only then keys change notes", () => {
  const correcting = [["ArrowUp", {}], ["ArrowDown", {}], ["Delete", {}], ["z", {ctrlKey: true}], ["Z", {metaKey: true}], ["Escape", {}]] as const;
  for (const [key, more] of correcting) expect(press(key, undefined, more)).toBe(false);
  press("e");
  expect(editing.on).toBe(true);
  for (const [key, more] of correcting) {
    for (const field of ["<input>", "<dialog open></dialog>"]) expect(press(key, field, more)).toBe(false);
    expect(press(key, undefined, more)).toBe(true);
  }
  expect([did, editing.on]).toEqual([["higher", "lower", "remove", "undo", "undo"], false]);
  press("e");
  press("e");
  expect(editing.on).toBe(false);
});

test("while correcting the other keys do what they always do, and a key held down goes on changing the pitch", () => {
  editing.on = true;
  for (const key of ["ArrowRight", "ArrowLeft", " ", "l"]) press(key);
  press("ArrowUp", undefined, {repeat: true});
  press("Delete", undefined, {repeat: true});
  expect(did).toEqual(["forward", "back", "play", "loop", "higher"]);
});
