import {expect, test} from "vitest";
import {scanned, XS, type Tab} from "../../tests/tablature.ts";
import {pageOf} from "../scanner/layout.ts";
import {midi, readPage} from "../score/read.ts";
import {TICKS} from "../score/types.ts";
import {joinPages} from "../timeline/timeline.ts";
import {placesOf, readTab} from "./read.ts";
import {withTab} from "./score.ts";

const beat = (x: number, fret: number, string = 6) => ({x, frets: {[string]: fret}, beams: [0, 0] as [number, number]});
const xs = XS;

function read(systems: Tab[][]) {
  const {raw, picture, tops} = scanned(systems, XS), page = pageOf(raw), all = withTab(page, readTab(raw, picture, placesOf(raw)));
  return {page, all, tops, height: picture.height, score: readPage(all.xml, all.layout), plain: readPage(page.xml, page.layout)};
}
const heard = (notes: {midi: number; start: number}[]) => notes.map(({midi, start}) => `${start}:${midi}`).join(" ");
const rowOf = (score: ReturnType<typeof readPage>, line: number | null, row = "R") =>
  heard(joinPages([score], [], {line}).notes.filter(note => note.row === row && !note.muted).map(note => ({midi: midi(note), start: note.start / TICKS})));

const low: Tab = {signs: xs.map(x => beat(x, 3))}, high: Tab = {signs: xs.slice(0, 4).map((x, i) => beat(x, i, 1))};

test("each tab staff is a line of its own, at its place on the page", () => {
  const {score, all, plain, tops, height} = read([[low, high]]);
  expect(score.lines).toBe(1);
  expect(rowOf(score, 2)).toBe("0:43 1:43 2:43 3:43 4:43 5:43 6:43 7:43");
  expect(rowOf(score, 3)).toBe("0:64 1:65 2:66 3:67");
  expect(rowOf(score, 1)).toBe(rowOf(plain, 1));
  expect(score.notes.filter(({part}) => part === 1).map(({string, x}) => [string, Math.round(x! * 160)])).toEqual(xs.map(x => [0, Math.round(x / 10)]));
  const [first, second] = all.layout.systems[0].lines!.map(line => line!);
  expect(first.top * height).toBeLessThan(tops[0]);
  expect(first.bottom * height).toBeGreaterThan(tops[0] + 130);
  expect(second.top).toBeGreaterThanOrEqual(first.bottom);
});

test("without a chosen line all is as if there was no tablature", () => {
  const {score, plain} = read([[low]]);
  expect(joinPages([score], [], {line: null})).toEqual(joinPages([plain]));
});

test("a line rests where a system hasn't got it", () => {
  const {score} = read([[low, high], [low]]);
  expect(rowOf(score, 3)).toBe("0:64 1:65 2:66 3:67");
  expect(rowOf(score, 2).split(" ").length).toBe(16);
  expect(joinPages([score], [], {line: 3}).bars.map(({length}) => length / TICKS)).toEqual([4, 4, 4, 4]);
});

test("a line whose lengths don't add up leaves the bars of the others alone, and is in doubt itself", () => {
  const {score} = read([[{signs: [beat(200, 1), beat(400, 1), beat(600, 1), ...xs.slice(4).map(x => beat(x, 1))]}]]);
  expect(joinPages([score], [], {line: 1}).bars.map(({length, printed}) => [length / TICKS, printed.ends.length])).toEqual([[4, 1], [4, 1]]);
  const {bars} = joinPages([score], [], {line: 2});
  expect(bars.map(({length, printed}) => [length / TICKS, ...printed.ends.map(({end}) => end / TICKS)])).toEqual([[4, 3], [4, 4]]);
});

test("tablature without stems only tells the strings of the notes above", () => {
  const {score, plain} = read([[{signs: xs.map(x => ({x, frets: {2: 5}}))}]]);
  expect(score.lines).toBeUndefined();
  expect(score.notes.map(({string}) => string)).toEqual(xs.map(() => 4));
  expect(score.notes.map(({string, ...note}) => note)).toEqual(plain.notes);
});

test("an X has its time and place, but is muted", () => {
  const {score} = read([[{signs: xs.map((x, i) => ({...beat(x, 0), frets: i === 1 ? {4: "X" as const} : {4: 2}}))}]]);
  expect(score.notes.filter(({part}) => part === 1).map(({muted, at}) => [at / TICKS, !!muted]).slice(0, 4)).toEqual([[0, false], [1, true], [2, false], [3, false]]);
});

test("a page without tablature stays the very same", () => {
  const {page, all} = read([[]]);
  expect(all).toBe(page);
});
