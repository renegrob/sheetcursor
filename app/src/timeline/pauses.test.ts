import {expect, test} from "vitest";
import {readPage} from "../score/read.ts";
import {TICKS, type Row} from "../score/types.ts";
import {pausesOf} from "./pauses.ts";
import {joinPages} from "./timeline.ts";

/** The pauses of made-up bars on a picture 1000 wide: bar, quarter and place of each. A sign is "C5 1 100": a note or "rest", its quarters, and where it stands. */
function pauses(rows: Row[], bars: string[][], left?: string[][]) {
  const hand = (signs: string[], staff: number) => signs.map(sign => {
    const [name, length, x] = sign.split(" ");
    return `<note>${name === "rest" ? "<rest/>" : `<pitch><step>${name[0]}</step><octave>${name[1]}</octave></pitch>`}` +
      `<duration>${Number(length) * 4}</duration><staff>${staff}</staff>${x ? `<!--imgpos: ${x}, 5-->` : ""}</note>`;
  }).join("");
  const xml = `<score-partwise><part id="P1">${bars.map((signs, i) => `<measure><attributes><divisions>4</divisions><staves>2</staves></attributes>${hand(signs, 1)}` +
    `${left ? `<backup><duration>16</duration></backup>${hand(left[i], 2)}` : ""}</measure>`).join("")}</part></score-partwise>`;
  const edges = [0, ...bars.map((_, i) => (i + 1) / bars.length)];
  const timeline = joinPages([readPage(xml, {width: 1000, height: 1000, systems: [{top: 0, bottom: 1, bars: edges}]})]);
  return pausesOf(timeline, rows, bar => ({left: edges[bar], right: edges[bar + 1]}))
    .map(({bar, from, x}) => [bar, (from - timeline.bars[bar].start) / TICKS, Math.round(x * 1000)]);
}

test("a pause stands on its rest, also in a bar without notes", () => {
  expect(pauses(["R"], [["C5 1 100", "rest 1 200", "rest 1 300", "D5 1 400"], ["rest 4 760"]])).toEqual([[0, 1, 200], [0, 2, 300], [1, 0, 760]]);
});

test("it is only a pause where no shown note sounds", () => {
  const right = [["C5 1 100", "rest 1 300", "rest 2 600"]], left = [["C3 2 100", "rest 2 610"]];
  expect(pauses(["R", "L"], right, left)).toEqual([[0, 2, 605]]);
  expect(pauses(["R"], right, left)).toEqual([[0, 1, 300], [0, 2, 600]]);
});

test("without a known place, or with one that can't be right, it stands between its neighbours", () => {
  expect(pauses(["R"], [["C5 1 100", "rest 1", "rest 1", "D5 1 400"], ["rest 4 90"]])).toEqual([[0, 1, 200], [0, 2, 300], [1, 0, 750]]);
});

test("the short moment after a note that was read a bit too short is none", () => {
  expect(pauses(["R"], [["C5 1 100", "D5 .97 200", "rest .03", "E5 2 300"]])).toEqual([]);
});
