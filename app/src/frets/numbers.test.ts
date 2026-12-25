import {expect, test} from "vitest";
import {drawTablature, RIGHT, type Print, type Struck, type Tab} from "../../tests/tablature.ts";
import {fretsOn} from "./numbers.ts";
import {tabStaves} from "./staves.ts";

const bars = [800, RIGHT];
function read(tab: Tab, print: Print = {}) {
  const {raw, picture} = drawTablature([[tab]], bars, print);
  return fretsOn(tabStaves(raw, picture)[0]).map(({string, fret}) => `${string}/${fret}`).join(" ");
}
const said = (tab: Tab) => tab.signs.flatMap(sign => "frets" in sign ? Object.entries(sign.frets).map(([string, fret]) => `${string}/${fret}`) : []).join(" ");
const row = (from: number, by: number, all: Struck["frets"][]) => all.map((frets, i) => ({x: from + by * i, frets}));

const PRINTS: Record<string, Print> = {
  clear: {}, "lines through": {through: true, font: "Arial"}, serif: {font: "Times New Roman"}, "own font": {font: "sans-serif", through: true},
  photo: {blur: 1.1, bend: 25, paper: "#cfd4cc"}, "photo, lines through": {blur: 1.1, bend: 25, paper: "#cfd4cc", through: true},
  "blurred photo with faint strings": {blur: 2.8, bend: 25, paper: "#cfd4cc", strings: "#777"},
};

for (const [name, print] of Object.entries(PRINTS)) {
  test(`all numbers on all strings: ${name}`, () => {
    const low = {signs: row(190, 50, Array.from({length: 11}, (_, i) => ({[1 + i % 6]: i}))).concat(row(850, 52, Array.from({length: 13}, (_, i) => ({[6 - i % 6]: 11 + i}))))};
    expect(read(low, print)).toBe(said(low));
    const chords: Tab = {signs: [...row(200, 60, [{1: 0, 2: 1, 3: 0, 4: 2, 5: 3, 6: 3}, {1: 3, 2: 3, 3: 4, 4: 5, 5: 5, 6: 3}, {2: 12, 3: 12, 4: 14}, {2: 10, 3: 11, 4: 12}]),
      ...row(860, 60, [{4: 7, 5: 7, 6: 5}, {5: "X", 6: "X"}, {1: 15, 2: 17}, {1: "X", 2: "X", 3: "X", 4: "X"}, {2: 8, 3: 9, 4: 9}])]};
    expect(read(chords, print)).toBe(said(chords));
  });
}

test("numbers close together stay apart, and two single digits are not one number", () => {
  const close: Tab = {signs: [...row(200, 33, [{1: 10}, {1: 12}, {1: 12}, {1: 10}, {1: 12}]), ...row(500, 34, [{3: 1}, {3: 2}, {3: 1}, {3: 0}])]};
  expect(read(close)).toBe(said(close));
});

test("repeat signs, TAB, rests, stems and arrows are no numbers", () => {
  const tab: Tab = {signs: [{x: 260, frets: {2: 5}, beams: [0, 1]}, {x: 320, frets: {1: 7}, beams: [1, 0]}, {x: 480, rest: "quarter"}, {x: 560, rest: "half"}, {x: 1100, rest: "whole"}],
    repeats: [165], arrows: [275]};
  expect(read(tab)).toBe("2/5 1/7");
});
