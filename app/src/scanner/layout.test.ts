import {describe, expect, test} from "vitest";
import checked from "../../tests/pages/faehrmann.layout.json";
import {scans} from "../../tests/scans.ts";
import {midi, readPage} from "../score/read.ts";
import {joinPages} from "../timeline/timeline.ts";
import {pageOf} from "./layout.ts";
import type {RawScan} from "./protocol.ts";

type Name = keyof typeof scans;
const names = Object.keys(scans) as Name[];
const read = (raw: RawScan) => { const {xml, layout} = pageOf(raw); return readPage(xml, layout); };

// Where the bar lines inside each line are printed, in pixels of the picture. Checked by eye, and measured in the picture.
const PRINTED: Record<Name, number[][]> = {
  beyer: [[610, 860, 1130, 1447], [623, 899, 1203, 1505], [528, 763, 1004, 1190, 1464], [594, 840, 1189, 1451],
    [559, 856, 1160, 1464], [554, 814, 1086, 1337, 1547]],
  faehrmann: [[920, 1229, 1515, 1738], [742, 1000, 1218, 1479, 1727], [883, 1153, 1426, 1683], [866, 1158, 1496, 1656, 1841]],
  mayer: [[689, 961, 1242, 1518], [693, 981, 1261, 1525], [701, 972, 1233, 1511], [695, 977, 1232, 1523], [702, 942, 1214, 1489]],
  mendelssohn: [[1131, 1490, 1768], [1001, 1363, 1731], [998, 1360, 1727], [991, 1356, 1720], [991, 1357, 1722], [990, 1358, 1723]],
};

/**
 * How many steps have a head within half a staff space, on the staff and at the height of one of their notes. homr finds heads
 * and reads notes independently, so a step on another note's head is seen unless both have the same height.
 */
function stepsOnHeads(raw: RawScan) {
  const {bars, notes, parts} = read(raw), {systems} = pageOf(raw).layout, lineOf = systems.flatMap((system, i) => system.bars.slice(1).map(() => i));
  const clefs = bars.flatMap((bar, i) => bar.clefs.map(clef => ({...clef, bar: i})));
  const steps = new Map<string, boolean>();
  for (const {bar, at, part, staff, step, octave, x, graceTo} of notes) {
    if (graceTo !== undefined) continue;
    const line = lineOf[bar], unit = raw.systems[line].unit, sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    const onPage = sum(raw.systems.slice(0, line).map(system => system.staves)) + sum(parts.slice(0, part)) + staff - 1;
    const clef = clefs.findLast(clef => clef.part === part && clef.staff === staff && (clef.bar < bar || clef.bar === bar && clef.at <= at))!;
    const lowest = {G: 32, F: 24, C: 28}[clef.sign] - 2 * (clef.line - 1);  // the note on the lowest line, counted from C0
    const height = "CDEFGAB".indexOf(step) + 7 * octave - lowest;
    const right = raw.heads.some(head => head.staff === onPage && Math.abs(head.x - x! * raw.width) <= unit / 2 && Math.abs(head.height - height) < 1);
    steps.set(`${bar} ${at}`, right || steps.get(`${bar} ${at}`) === true);
  }
  return {right: [...steps.values()].filter(Boolean).length, all: steps.size};
}

/** Each note is between the lines of its bar, and on none of them. */
function expectNotesInBars(raw: RawScan) {
  const {systems} = pageOf(raw).layout;
  const bars = systems.flatMap(({bars}, i) => bars.slice(1).map((end, j) => ({start: bars[j], end, half: 0.7 * raw.systems[i].unit / raw.width})));
  for (const {bar, x, graceTo} of read(raw).notes) {
    if (graceTo !== undefined) continue;
    expect(x).toBeGreaterThan(bars[bar].start + bars[bar].half);  // half a head
    expect(x).toBeLessThan(bars[bar].end - bars[bar].half);
  }
}

/** Without the bar lines that homr found. */
const unlined = (raw: RawScan): RawScan => ({...raw, barLines: []});

describe.each(names)("%s", name => {
  const raw = scans[name];

  test("each staff of a line has all of its heads, and together they fill the line", () => {
    let first = 0;
    pageOf(raw).layout.systems.forEach(({top, bottom, staves}, i) => {
      expect(staves).toHaveLength(raw.systems[i].staves);
      expect([staves![0].top, staves!.at(-1)!.bottom]).toEqual([top, bottom]);
      staves!.forEach((staff, n) => {
        for (const {y} of raw.heads.filter(head => head.staff === first + n)) expect(y / raw.height > staff.top && y / raw.height < staff.bottom).toBe(true);
        if (n) expect(staff.top).toBeLessThanOrEqual(staves![n - 1].bottom);
        expect((staff.bottom - staff.top) * raw.height).toBeLessThan((raw.systems[i].staves > 1 ? 0.8 : 1) * (bottom - top) * raw.height + 1);
      });
      first += staves!.length;
    });
  });

  test("each line has the printed bars, with their lines where they are printed", () => {
    const {systems} = pageOf(raw).layout, inside = systems.map(system => system.bars.slice(1, -1));
    expect(inside.map(line => line.length)).toEqual(PRINTED[name].map(line => line.length));
    inside.forEach((line, i) => {
      const estimated = name === "mendelssohn" && i === 0;  // homr missed the first bar line there
      expect(Math.max(...line.map((x, j) => Math.abs(x - PRINTED[name][i][j] / raw.width)))).toBeLessThan(estimated ? 0.01 : 0.002);
    });
    expectNotesInBars(raw);
  });

  test("where homr found no bar lines, they are estimated within 1% of the width, and on no note", () => {
    const {systems} = pageOf(unlined(raw)).layout, off = systems.map(({bars}, i) => bars.slice(1, -1).map((x, j) => x - PRINTED[name][i][j] / raw.width));
    expect(Math.max(...off.flat().map(Math.abs))).toBeLessThan(0.01);
    expectNotesInBars(unlined(raw));
  });

  test("at least 95% of the steps stand on a head of their own height", () => {
    const shares = stepsOnHeads(raw);
    expect(shares.right / shares.all).toBeGreaterThanOrEqual(0.95);
  });
});

test("notes and bars have their number in what homr wrote, which stays as it is", () => {
  for (const name of names) {
    const raw = scans[name], before = raw.xml, page = read(raw);
    const all = [...new DOMParser().parseFromString(raw.xml, "application/xml").querySelectorAll("note")];
    expect(all.length).toBe(raw.sure!.notes.length);
    expect(page.notes.map(({step, octave}) => step + octave)).toEqual(
      page.notes.map(({source}) => ["step", "octave"].map(tag => all[source].querySelector(tag)!.textContent).join("")));
    expect(page.bars.map(bar => bar.source)).toEqual(page.bars.keys().toArray());
    expect(raw.xml).toBe(before);
  }
});

test("the lines of a page are where part 1's checked layout has them", () => {
  const {width, height, systems} = pageOf(scans.faehrmann).layout;
  expect([width, height, systems.length]).toEqual([checked.width, checked.height, checked.systems.length]);
  systems.forEach(({top, bottom, bars}, i) => {
    const line = checked.systems[i];
    const off = [top - line.top, bottom - line.bottom, bars[0] - line.bars[0], bars.at(-1)! - line.bars.at(-1)!];
    expect(Math.max(...off.map(Math.abs))).toBeLessThan(0.01);
  });
});

test("a time signature that homr guessed counts only where none is in force", () => {
  const six = {beats: 6, beatType: 8}, guess = {beats: 3, beatType: 4, guessed: true};
  const [mendelssohn, mayer, faehrmann] = [scans.mendelssohn, scans.mayer, scans.faehrmann].map(read);
  expect([mendelssohn, mayer, faehrmann].map(page => page.bars[0].meter)).toEqual([six, guess, {beats: 3, beatType: 4}]);
  expect(joinPages([mayer]).bars[0].meter).toEqual(guess);
  expect(joinPages([mendelssohn, mayer]).bars.at(-1)!.meter).toEqual(six);
  expect(pageOf(scans.mayer).xml).toContain(`<time print-object="no">`);
  expect(scans.mayer.xml).not.toContain("print-object=\"no\"");  // what homr gave stays as it was
});

/** A page of one staff and one line, 1000 pixels wide, with these bars. Each note or rest is its place, or null without one. */
function madeUp(bars: (number | null)[][], what = "<pitch><step>C</step><octave>4</octave></pitch>"): RawScan {
  const items = (xs: (number | null)[]) => xs.map(x =>
    `<note>${what}<duration>1</duration>${x === null ? "" : `<!-- imgpos: ${x}, 100 -->`}</note>`).join("");
  return {
    xml: `<score-partwise><part id="P1">${bars.map(xs => `<measure>${items(xs)}</measure>`).join("")}</part></score-partwise>`,
    width: 1000, height: 1000, timePrinted: [true], barLines: [], sure: null,
    heads: bars.flat().flatMap(x => x === null || what.includes("rest") ? [] : [{x, y: 100, staff: 0, height: 4}]),
    systems: [{edge: [[[100, 80], [100, 120]], [[900, 80], [900, 120]]], unit: 10, staves: 1}],
  };
}

test.each([
  ["bars without a place", madeUp([[], [null], []])],
  ["places that run backwards", madeUp([[800, 850], [200, 300], [150]])],
  ["bars of rests", madeUp([[300], [600], [800]], "<rest/>")],
])("bar lines grow from left to right: %s", (_, raw) => {
  const [{bars}] = pageOf(raw).layout.systems;
  expect([bars.length, bars[0], bars[3]]).toEqual([4, 0.1, 0.9]);
  for (let i = 1; i < bars.length; i++) expect(bars[i]).toBeGreaterThan(bars[i - 1]);
});

// Three bars with these notes, on staves from 100 to 900 with 10 pixels between two lines.
const three = [[200, 300], [420, 550], [680, 750]], estimate = [0.1, 0.36, 0.615, 0.9];

test.each([
  ["with one at each end", [100, 380, 640, 900], [0.1, 0.38, 0.64, 0.9]],
  ["once for each staff, in any order", [641, 380, 639, 380, 899, 901], [0.1, 0.38, 0.64, 0.9]],
  ["double lines and repeats", [372, 388, 632, 648, 890, 900], [0.1, 0.38, 0.64, 0.895]],
  ["a repeat after the clef, and a new clef after the last line", [100, 160, 380, 640, 830], [0.1, 0.38, 0.64, 0.83]],
  ["one is missing", [100, 380, 900], estimate],
  ["one too many", [100, 380, 480, 640, 900], estimate],
  ["one is missing and one too many", [100, 380, 480, 900], estimate],
])("printed bar lines count if they fit the bars: %s", (_, lines, expected) => {
  const barLines = lines.map(x => ({x, top: 80, bottom: 120, system: 0}));
  const [{bars}] = pageOf({...madeUp(three), barLines}).layout.systems;
  bars.forEach((x, i) => expect(x).toBeCloseTo(expected[i], 6));
});

test("printed bar lines also count between bars of rests", () => {
  const barLines = [100, 380, 640, 900].map(x => ({x, top: 80, bottom: 120, system: 0}));
  const [{bars}] = pageOf({...madeUp([[200], [500], [700]], "<rest/>"), barLines}).layout.systems;
  bars.forEach((x, i) => expect(x).toBeCloseTo([0.1, 0.38, 0.64, 0.9][i], 6));
});

/** The number of bars on each line. */
const perLine = (raw: RawScan) => pageOf(raw).layout.systems.map(({bars}) => bars.length - 1);

test("a bar whose notes homr saw on another line shifts no other bar", () => {
  const xml = scans.mendelssohn.xml.replace(/<measure number="2">.*?<\/measure>/s, bar => bar.replace(/(imgpos: \d+), \d+/g, "$1, 2500"));
  expect(xml).not.toBe(scans.mendelssohn.xml);
  expect(perLine({...scans.mendelssohn, xml})).toEqual([4, 4, 4, 4, 4, 4]);
});

test("without homr's marks for new lines, the places of the notes tell the line", () => {
  expect(perLine({...scans.mendelssohn, xml: scans.mendelssohn.xml.replaceAll("new-system", "x")})).toEqual([4, 4, 4, 4, 4, 4]);
});

describe("heads with more than five ledger lines", () => {
  // beyond heads that homr found in the first bar: in the right hand at 1141.9, in the left one at 674.8
  const head = (x: number, staff: number, height: number) => ({x, y: 700, staff, height});
  const far = [head(674.8, 2, -11), head(1141.9, 1, 19), head(1180.5, 1, 18.5), head(716.6, 2, -10)];

  test("are known by their step and staff, and the outermost note there is in doubt", () => {
    const raw = {...scans.faehrmann, far}, {layout} = pageOf(raw), {notes} = read(raw);
    expect(layout.far!.map(({part, staff, low}) => [part, staff, low])).toEqual([[1, 2, true], [1, 1, false]]);
    const unsure = notes.filter(note => note.unsure);
    expect(unsure).toHaveLength(2);
    for (const [i, {part, staff, low, bar, at}] of layout.far!.entries()) {
      const pitches = notes.filter(note => note.bar === bar && note.at === at && note.part === part && note.staff === staff && note.graceTo === undefined).map(midi);
      const mine = unsure.find(note => note.staff === staff)!;
      expect([i, mine.bar, mine.at, midi(mine)]).toEqual([i, bar, at, low ? Math.min(...pitches) : Math.max(...pitches)]);
    }
  });

  test("give no doubt on a line where a staff is missing, nor on the sample pages", () => {
    const [first, ...others] = scans.faehrmann.systems;
    expect(pageOf({...scans.faehrmann, systems: [{...first, staves: 2}, ...others], far: [head(1141.9, 1, 19)]}).layout.far).toBeUndefined();
    for (const name of names) expect(read(scans[name]).notes.some(note => note.unsure)).toBe(false);
  });

  test("lie inside of their line", () => {
    const below = {...head(674.8, 2, -13), y: 1000};  // the staff ends at 866
    expect(pageOf({...scans.faehrmann, far: [below]}).layout.systems[0].bottom * scans.faehrmann.height).toBeGreaterThan(1000);
  });
});

test("a picture without staves has no systems", () => {
  const raw = {xml: "", width: 100, height: 200, systems: [], timePrinted: [], heads: [], barLines: [], sure: null};
  expect(pageOf(raw)).toEqual({xml: "", layout: {width: 100, height: 200, systems: []}});
});
