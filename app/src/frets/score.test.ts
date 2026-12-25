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

test("whether a staff is a line of its own is decided for all systems together", () => {
  const plain: Tab = {signs: xs.map(x => ({x, frets: {2: 5}}))}, touched: Tab = {signs: xs.map((x, i) => i < 5 ? beat(x, 5, 2) : {x, frets: {2: 5}})};
  const {score} = read([[plain, low], [touched, low], [plain, {signs: []}], [plain, low]]);
  expect(score.parts.length).toBe(2);
  expect(rowOf(score, 2).split(" ").map(note => note.split(":")[1])).toEqual(Array(24).fill("43"));
  expect(rowOf(score, 2).split(" ")[16]).toBe("24:43");
});

test("where a staff is missing in a system, the others keep their lines", () => {
  const plain: Tab = {signs: xs.map(x => ({x, frets: {2: 5}}))}, {raw, picture} = scanned([[plain, high, low], [plain, high, low]], XS), page = pageOf(raw);
  const staves = [...new Set(raw.barLines.map(({top}) => top))].sort((a, b) => a - b), without = (...gone: number[]) => ({...raw, barLines: raw.barLines.filter(({top}) => !gone.includes(staves.indexOf(top)))});
  const lines = (...gone: number[]) => readTab(without(...gone), picture, placesOf(raw)).lines.map(({system, line, stems}) => `${system}:${line}${stems ? "" : "-"}`).join(" ");
  expect(staves.length).toBe(8);
  expect(lines()).toBe("0:0- 0:1 0:2 1:0- 1:1 1:2");
  expect(lines(6)).toBe("0:0- 0:1 0:2 1:0- 1:2");
  expect(lines(5)).toBe("0:0- 0:1 0:2 1:1 1:2");
  const score = readPage(...Object.values(withTab(page, readTab(without(6), picture, placesOf(raw)))) as [string, typeof page.layout]);
  expect([rowOf(score, 2), rowOf(score, 3).split(" ").length]).toEqual(["0:64 1:65 2:66 3:67", 16]);
});

test("a bar that ends with a rest is as long as it should be, also without notes above, and a tie goes over the bar line", () => {
  const rests: Tab = {signs: [beat(200, 3), beat(340, 3), {x: 560, rest: "half"}, beat(860, 5), beat(1020, 5), beat(1180, 5), beat(1340, 5)]};
  const {score} = read([[rests], [rests]]), {bars} = joinPages([score], [], {line: 2});
  expect(bars.map(({printed}) => printed.ends.map(({end}) => end / TICKS))).toEqual([[4], [4], [4], [4]]);
  expect(score.rests!.filter(({part}) => part === 1).slice(0, 1).map(({at, x}) => [at / TICKS, Math.round(x! * 160)])).toEqual([[2, 56]]);
  const tied: Tab = {signs: [...xs.slice(0, 4).map(x => beat(x, 3)), {...beat(860, 3), tied: true}, ...xs.slice(5).map(x => beat(x, 3))]};
  expect(joinPages([read([[tied]]).score], [], {line: 2}).notes.filter(({row}) => row === "R").map(({length}) => length / TICKS)).toEqual([1, 1, 1, 2, 1, 1, 1]);
});

test("a line that was read too long doesn't make the bar longer than the others", () => {
  const {score} = read([[{signs: [...[180, 260, 340, 420, 500, 620].map(x => beat(x, 1)), ...xs.slice(4).map(x => beat(x, 1))]}]]), {bars, notes} = joinPages([score], [], {line: 2});
  expect(bars.map(({length, printed}) => [length / TICKS, ...printed.ends.map(({end}) => end / TICKS)])).toEqual([[4, 6], [4, 4]]);
  expect(notes.filter(({row, bar}) => row === "R" && !bar).length).toBe(4);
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
