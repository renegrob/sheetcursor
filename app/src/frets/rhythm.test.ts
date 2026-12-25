import {expect, test} from "vitest";
import {drawTablature, LEFT, RIGHT, WIDTH, type Print, type Tab} from "../../tests/tablature.ts";
import {TICKS} from "../score/types.ts";
import {fretsOn} from "./numbers.ts";
import {rhythmOf} from "./rhythm.ts";
import {tabStaves} from "./staves.ts";

const Q = TICKS, FOUR = 4 * Q, THREE = 3 * Q;

/** The bars from `edges` as "start:length" in quarters, with ~ for a tied chord and ! where the bar doesn't add up. */
function read(tab: Tab, {edges = [LEFT, 800, RIGHT], lengths = [FOUR, FOUR], print = {} as Print} = {}) {
  const {raw, picture} = drawTablature([[tab]], edges.slice(1), print), [staff] = tabStaves(raw, picture);
  const {bars, stems} = rhythmOf(staff, fretsOn(staff), edges.map(x => x / WIDTH), lengths);
  return {stems, bars: bars.map(({notes, fits}) => notes.map(({at, length, tied}) => `${at / Q}:${length / Q}${tied ? "~" : ""}`).join(" ") + (fits ? "" : " !"))};
}
const on = (x: number, left: number, right: number, more = {}) => ({x, frets: {2: 5}, beams: [left, right] as [number, number], ...more});

for (const [name, print] of Object.entries({clear: {}, photo: {blur: 1.6, bend: 25, paper: "#cfd4cc"}, "blurred photo": {blur: 2.1, heavy: true, bend: 25, paper: "#cfd4cc"}})) for (const stemsBelow of [false, true]) {
  test(`stems, beams and half beams ${stemsBelow ? "below" : "above"} the strings: ${name}`, () => {
    expect(read({stemsBelow, signs: [
      on(190, 0, 0), on(300, 0, 1), on(360, 1, 0), on(430, 0, 2), on(480, 2, 2), on(530, 2, 1), on(590, 1, 0), on(690, 0, 0),
      on(850, 0, 1, {dot: "stem"}), on(950, 2, 0), on(1010, 0, 2), on(1050, 1, 1, {dot: "stem"}), on(1130, 0, 0), on(1260, 0, 1, {dot: "number"}), on(1400, 2, 0),
    ]}, {print}).bars).toEqual(["0:1 1:0.5 1.5:0.5 2:0.25 2.25:0.25 2.5:0.25 2.75:0.5 3.25:1 !", "0:0.75 0.75:0.25 1:0.25 1.25:0.75 2:1 3:0.75 3.75:0.25"]);
  });
}

test("dots that stand further away count, and signs for the pick above the stems are no beams", () => {
  expect(read({signs: [on(200, 0, 0, {dot: "stem"}), on(400, 0, 1), on(500, 1, 0, {frets: {2: 12}, dot: "number"}), on(650, 2, 0), on(850, 0, 2), on(900, 2, 2), on(950, 2, 1), on(1020, 1, 0), on(1130, 0, 0), on(1330, 0, 0)]},
    {print: {apart: true, strokes: true}}).bars).toEqual(["0:1.5 1.5:0.5 2:0.75 2.75:0.25 !", "0:0.25 0.25:0.25 0.5:0.25 0.75:0.5 1.25:1 2.25:1 !"]);
});

test("rests stand between the notes, and take what is left of the bar", () => {
  expect(read({signs: [{x: 200, rest: "quarter"}, on(330, 0, 0), {x: 450, rest: "half"}, {x: 1150, rest: "whole"}]}).bars).toEqual(["1:1", ""]);
  expect(read({signs: [on(200, 0, 0), {x: 330, rest: "quarter"}, on(470, 0, 0), {x: 610, rest: "quarter"}, on(900, 0, 0), on(1100, 0, 0), {x: 1300, rest: "half"}]}).bars)
    .toEqual(["0:1 2:1", "0:1 1:1"]);
});

for (const [name, print] of Object.entries({clear: {}, photo: {blur: 1.6, bend: 25, paper: "#cfd4cc"}})) test(`a repeat sign is no rest: ${name}`, () => {
  expect(read({repeats: [150, 812], signs: [on(200, 0, 0), on(400, 0, 0), {x: 600, rest: "half"}, on(870, 0, 1), on(950, 1, 0), {x: 1100, rest: "quarter"}, on(1300, 0, 0, {half: true})]}, {print}).bars)
    .toEqual(["0:1 1:1", "0:0.5 0.5:0.5 2:2"]);
});

test("a dot that was missed is put back where only one note can have it", () => {
  expect(read({signs: [on(200, 0, 0), on(400, 0, 1), on(560, 0, 0), on(700, 0, 0), on(900, 0, 0), on(1000, 0, 1), on(1100, 0, 0), on(1300, 0, 1)]}, {lengths: [FOUR, THREE]}).bars)
    .toEqual(["0:1 1:0.5 1.5:1 2.5:1 !", "0:1 1:0.5 1.5:1 2.5:0.5"]);
  expect(read({signs: [on(200, 0, 0), on(400, 0, 1), on(500, 2, 0), on(600, 0, 0), on(700, 0, 0)]}).bars[0]).toBe("0:1 1:0.75 1.75:0.25 2:1 3:1");
});

test("a chord that is tied goes on, and one whose stem is only half as long lasts two beats", () => {
  expect(read({signs: [on(200, 0, 0), on(330, 0, 0, {tied: true}), on(470, 0, 0), on(610, 0, 0)]}).bars[0]).toBe("0:1 1:1~ 2:1 3:1");
  const short = {frets: {3: 12}, dot: "stem"};
  expect(read({signs: [on(200, 0, 1, {frets: {3: 12}}), on(300, 1, 0, {frets: {3: 12}}), on(346, 0, 0, {...short, tied: "thick"})]}).bars[0]).toBe("0:0.5 0.5:0.5 1:1.5~ !");
  expect(read({signs: [on(200, 0, 0, {half: true}), on(500, 0, 0), on(650, 0, 0)]}).bars[0]).toBe("0:2 2:1 3:1");
});

test("tablature without stems says so", () => {
  expect(read({signs: [{x: 200, frets: {1: 3}}, {x: 400, frets: {2: 10}}, {x: 600, frets: {6: 0}}]}).stems).toBe(0);
});
