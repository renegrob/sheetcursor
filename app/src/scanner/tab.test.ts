import {expect, test} from "vitest";
import {readPage} from "../score/read.ts";
import {pageOf} from "./layout.ts";
import type {RawScan} from "./protocol.ts";
import {doubts} from "./quality.ts";
import {withoutTab} from "./tab.ts";

const UNIT = 10;
/** `clef`: "" where it is as before, which homr doesn't write. `y`: the lowest staff line. */
interface Line { clef: string; notes: string[]; key?: number; y: number }

/** A page as homr gives it when it has missed a staff: one part, in which each staff is a line of its own, with a bar for each entry of `notes`.
 * Where it read no bar at all, only the line's mark, clef and key stand in the next bar it read. */
function scan(lines: Line[], staves: number[]): RawScan {
  const heads: RawScan["heads"] = [], barLines: RawScan["barLines"] = [], systems: RawScan["systems"] = [];
  const about = ({clef, key}: Line, staff: number) => `${staff ? "" : "<divisions>1</divisions>"}${key === undefined ? "" : `<key><fifths>${key}</fifths></key>`}` +
    `${staff ? "" : "<time><beats>4</beats><beat-type>4</beat-type></time>"}${clef && `<clef><sign>${clef}</sign><line>2</line></clef>`}`;
  const measures = lines.flatMap((line, staff) => line.notes.map((steps, bar) => {
    const {y} = line, nothing = lines.slice(0, staff).reverse().findIndex(({notes}) => notes.length), skipped = staff ? lines.slice(staff - nothing, staff) : [];
    const attributes = bar ? "" : `<attributes>${skipped.map(line => about(line, 1)).join("")}${about(line, staff)}</attributes>`;
    const all = [...steps].map((step, i) => {
      const x = 100 + 400 * bar + 80 * i, height = "EFGAB".indexOf(step);
      if (step === "-") return `<note><rest/><duration>4</duration></note>`;
      heads.push({x, y: y - height * UNIT / 2, staff, height});
      return `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>${4 / steps.length}</duration><!-- imgpos: ${x}, ${y} --></note>`;
    });
    return `<measure>${staff && !bar ? `<print new-system="yes"/>`.repeat(1 + skipped.length) : ""}${attributes}${all.join("")}</measure>`;
  }));
  let first = 0;
  staves.forEach((count, system) => {
    const mine = lines.slice(first, first += count), top = mine[0].y - 4 * UNIT, bottom = mine.at(-1)!.y;
    systems.push({unit: UNIT, staves: count, edge: [[[50, top], [50, bottom]], [[900, top], [900, bottom]]]});
    for (const {y} of mine) for (const x of [470, 895]) barLines.push({x, top: y - 4 * UNIT, bottom: y, system});
  });
  return {xml: `<score-partwise><part>${measures.join("")}</part></score-partwise>`, width: 1000, height: 1000, systems, timePrinted: [true], heads, barLines, sure: null};
}
const read = (raw: RawScan) => { const {xml, layout} = pageOf(raw); return {layout, page: readPage(xml, layout)}; };

const music = (y: number, key?: number): Line => ({clef: "G", notes: ["EFGA", "BAGF"], key, y}), tab = (y: number, key?: number): Line => ({clef: "C", notes: ["B", "-"], key, y});

test("tab staves between the lines are left out, and each staff that is left is a line, also if homr missed the tab between two", () => {
  const raw = scan([music(100), tab(200), music(400, 1), music(600), tab(700, 0), music(900)], [2, 3, 1]), {layout, page} = read(raw);
  expect([page.bars.length, page.tab]).toEqual([8, true]);
  expect(page.notes.map(({step}) => step).join("")).toBe("EFGABAGF".repeat(4));
  expect(layout.systems.map(({bars}) => bars)).toEqual(Array(4).fill([0.05, 0.47, 0.895]));
  for (const [i, y] of [100, 400, 600, 900].entries()) {
    expect(layout.systems[i].top).toBeCloseTo((y - 75) / 1000);  // with 3.5 staff spaces around it
    expect(layout.systems[i].bottom).toBeCloseTo((y + 35) / 1000);
  }
  expect(page.bars.map(({key}) => key)).toEqual([null, null, 1, null, null, null, 0, null]);  // the tab's key was homr's last word
  expect(doubts(raw)).toBeNull();
  // the four notes and the two of the tab before them keep their numbers
  expect([0, 8, 16, 24].map(i => page.notes[i].source)).toEqual([0, 10, 18, 28]);
  expect(page.bars.map(({source}) => source)).toEqual([0, 1, 4, 5, 6, 7, 10, 11]);
});

test("tab staves in which homr read no bar are counted too, and leave their clef, key and repeat sign to no other line", () => {
  const nothing = (y: number, key?: number): Line => ({clef: "C", notes: [], key, y});
  const raw = scan([music(100, 1), nothing(200, 0), nothing(300), music(500, 1), tab(600, 0), {...tab(700), clef: ""}, music(900, 1)], [3, 3, 1]);
  const bars = raw.xml.split("</measure>"), start = `<barline><repeat direction="forward"/></barline>`;
  for (const bar of [0, 2]) bars[bar] += start;
  bars[5] += `<barline><repeat direction="backward"/></barline>`;
  const {page, layout} = read({...raw, xml: bars.join("</measure>")});
  expect([page.bars.length, page.tab, layout.systems.length]).toEqual([6, true, 3]);
  expect(page.notes.map(({step}) => step).join("")).toBe("EFGABAGF".repeat(3));
  expect(page.bars.map(({key}) => key)).toEqual([1, null, 1, null, 1, null]);
  expect(page.bars.map(({repeatStart, repeatEnd}) => [repeatStart, repeatEnd])).toEqual([[true, 0], [false, 0], [false, 0], [false, 2], [false, 0], [false, 0]]);
});

test("a page with real notes in a C clef, or with a staff that nothing tells the place of, stays as it is", () => {
  const viola = scan([music(100), {...music(200), clef: "C"}, music(400)], [2, 1]);
  expect([read(viola).page.bars.length, read(viola).page.tab, doubts(viola)]).toEqual([6, undefined, "staves"]);
  const silent = scan([music(100), tab(200), {clef: "G", notes: ["-", "-"], y: 400}], [2, 1]);
  expect([read(silent).page.bars.length, doubts(silent)]).toEqual([6, "staves"]);
});

test("a repeat sign that homr saw only on the tab counts for the line above it, if both have as many bars", () => {
  const repeats = (tabBars: string[]) => {
    const raw = scan([music(100), {...tab(200), notes: tabBars}, music(400)], [2, 1]);
    const bars = raw.xml.split("</measure>"), sign = (direction: string) => `<barline><repeat direction="${direction}"/></barline>`;
    bars[0] += sign("forward");
    bars[2] += sign("forward");
    bars[1 + tabBars.length] += sign("backward");
    return read({...raw, xml: bars.join("</measure>")}).page.bars.map(({repeatStart, repeatEnd}) => [repeatStart, repeatEnd]);
  };
  expect(repeats(["B", "-"])).toEqual([[true, 0], [false, 2], [false, 0], [false, 0]]);
  expect(repeats(["B", "-", "-"])).toEqual([[true, 0], [false, 0], [false, 0], [false, 0]]);
});

test("far heads go along with their staff, and those of the tab go", () => {
  const raw = scan([music(100), tab(200), music(400)], [2, 1]), far = [0, 1, 2].map(staff => ({x: 100, y: 0, staff, height: 19}));
  expect(withoutTab({...raw, far}).far!.map(({staff}) => staff)).toEqual([0, 1]);
});
