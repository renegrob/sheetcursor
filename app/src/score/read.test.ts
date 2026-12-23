import {describe, expect, test} from "vitest";
import {commands} from "vitest/browser";
import faehrmannXml from "../../../proof/tests/stored/faehrmann-scan.musicxml?raw";
import faehrmannLayout from "../../tests/pages/faehrmann.layout.json";
import {midi, readPage, ScoreError} from "./read.ts";
import {TICKS, type Layout} from "./types.ts";

const layout: Layout = {width: 1000, height: 1000, systems: [{top: 0, bottom: 1, bars: Array.from({length: 13}, (_, i) => i / 12)}]};
const score = (...parts: string[][]) => "<score-partwise>" + parts.map((bars, i) =>
  `<part id="P${i + 1}">${bars.map(bar => `<measure>${bar}</measure>`).join("")}</part>`).join("") + "</score-partwise>";
const read = (...parts: string[][]) => readPage(score(...parts), layout);
const attributes = (divisions: number, more = "") => `<attributes><divisions>${divisions}</divisions>${more}</attributes>`;
const time = (beats: string, type = 4) => `<time><beats>${beats}</beats><beat-type>${type}</beat-type></time>`;
const note = (step: string, duration: number, more = "") =>
  `<note>${more}<pitch><step>${step}</step><octave>4</octave></pitch><duration>${duration}</duration></note>`;
const rest = (duration: number) => `<note><rest/><duration>${duration}</duration></note>`;
const move = (tag: "backup" | "forward", duration: number) => `<${tag}><duration>${duration}</duration></${tag}>`;

// What the app ships in public/ can't be imported, only read.
const elise = (file: string) => commands.readFile(`public/pieces/fuer-elise/${file}`);

test("Für Elise has its notes, bars and pedal", async () => {
  const page = readPage(await elise("page-1.musicxml"), JSON.parse(await elise("page-1.layout.json")));
  expect(page.notes.length).toBe(147);
  expect(page.notes.filter(n => n.row === "R").length).toBe(93);
  expect(page.notes.filter(n => n.row === "L").length).toBe(54);
  expect(page.bars.length).toBe(23);
  expect([0, 1, 22].map(b => page.bars[b].length)).toEqual([5040, 15120, 10080]);
  expect(page.bars[0].meter).toEqual({beats: 3, beatType: 8});
  expect(page.notes[0]).toMatchObject({bar: 0, at: 0, length: 2520, step: "E", alter: 0, octave: 5, x: expect.any(Number)});
  expect(page.pedal.filter(p => p.down).length).toBe(14);
  expect(page.pedal.filter(p => !p.down).length).toBe(14);
  expect(Math.min(...page.notes.map(midi))).toBe(40);
  expect(Math.max(...page.notes.map(midi))).toBe(88);
});

test("a scanned page with a voice and grace notes", () => {
  const page = readPage(faehrmannXml, faehrmannLayout);
  const voice = page.notes.filter(n => n.row === "V1"), graces = voice.filter(n => n.graceTo !== undefined);
  expect(page.bars.length).toBe(22);
  expect(voice.length).toBe(41);
  expect(page.notes.filter(n => n.row === "R" || n.row === "L").length).toBe(218);
  expect(graces.length).toBe(2);
  for (const grace of graces) {
    const next = voice.slice(voice.indexOf(grace)).find(n => n.graceTo === undefined)!;
    expect(grace).toMatchObject({length: 0, bar: next.bar, graceTo: next.at});
  }
});

describe("time", () => {
  test("chords share their start, backup and forward move it", () => {
    const page = read([attributes(1) + note("C", 2) + note("E", 1, "<chord/>") + note("G", 1) + move("backup", 3) +
      move("forward", 1) + note("A", 1)]);
    expect(page.notes.map(n => [n.step, n.at / TICKS, n.length / TICKS])).toEqual(
      [["C", 0, 2], ["E", 0, 1], ["A", 1, 1], ["G", 2, 1]]);
    expect(page.bars[0].length).toBe(3 * TICKS);
  });

  test("divisions may change and differ between parts; triplets are whole ticks", () => {
    const page = read([attributes(1) + note("C", 1) + attributes(3) + note("D", 1) + note("E", 1)],
      [attributes(2) + note("F", 2) + note("G", 2)]);
    expect(page.notes.map(n => [n.step, n.at, n.length])).toEqual([["C", 0, TICKS], ["F", 0, TICKS],
      ["D", TICKS, 3360], ["G", TICKS, TICKS], ["E", TICKS + 3360, 3360]]);
  });

  test("divisions that don't divide a quarter's ticks don't add up to a drift", () => {
    const page = read([attributes(11) + note("C", 1).repeat(11) + note("D", 11)]);
    expect(page.notes.at(-1)!.at).toBe(TICKS);
    expect(page.notes.every(n => Number.isInteger(n.at) && Number.isInteger(n.length))).toBe(true);
  });

  test("grace notes, also as a chord, take the time they stand at; at the end of a bar that is its length", () => {
    const grace = (step: string, more = "") =>
      `<note><grace/>${more}<pitch><step>${step}</step><octave>4</octave></pitch></note>`;
    const page = read([attributes(1) + note("C", 1) + grace("D") + grace("E", "<chord/>") + note("F", 1) + grace("G")]);
    expect(page.notes.map(n => [n.step, n.at / TICKS, n.length / TICKS, n.graceTo])).toEqual(
      [["C", 0, 1, undefined], ["D", 1, 0, TICKS], ["E", 1, 0, TICKS], ["F", 1, 1, undefined], ["G", 2, 0, 2 * TICKS]]);
    expect(page.bars[0].length).toBe(2 * TICKS);
  });

  test("a bar lasts as long as its longest staff; an empty one takes the time signature in force", () => {
    const page = read([attributes(1, time("4")) + note("C", 1) + move("backup", 1) + note("D", 2), rest(3), "",
      attributes(1, time("3+2", 8)) + ""]);
    expect(page.bars.map(b => b.length / TICKS)).toEqual([2, 3, 4, 4]);
    expect(page.bars.map(b => b.meter)).toEqual([{beats: 4, beatType: 4}, null, null, null]);
  });

  test.each([["0", 4], ["2.5", 4], ["3", 0], ["3", 3], ["3", 64]])("%s/%s is no time signature", (beats, type) => {
    const page = read([attributes(1, time(beats, type))]);
    expect(page.bars[0]).toMatchObject({meter: null, length: 4 * TICKS});
  });

  test("pedal marks, with offset and change", () => {
    const pedal = (type: string, offset = "") => `<direction><direction-type><pedal type="${type}"/></direction-type>${offset}</direction>`;
    const page = read([attributes(2) + pedal("start") + note("C", 2) + pedal("change") + note("D", 2) + pedal("stop", "<offset>-1</offset>")]);
    expect(page.pedal.map(p => [p.at / TICKS, p.down])).toEqual([[0, true], [1, false], [1, true], [1.5, false]]);
  });
});

test("ties and positions on the picture", () => {
  const page = read([attributes(1) + note("C", 1, `<tie type="start"/>`).replace("</note>", "<!-- imgpos: 50, 40 --></note>") +
    note("C", 1, `<tie type="stop"/>`)]);
  expect(page.notes.map(n => [n.tieStart, n.tieStop])).toEqual([[true, false], [false, true]]);
  expect(page.notes[0].x).toBe(0.05);
});

describe("rows", () => {
  const one = [attributes(1) + note("C", 1)];
  const two = [attributes(1, "<staves>2</staves>") + note("C", 1, "<staff>1</staff>") + move("backup", 1) +
    note("D", 1, "<staff>2</staff>")];
  const rows = (...parts: string[][]) => read(...parts).notes.map(n => n.row);

  test("two staves are right and left, other parts are voices", () => {
    expect(rows(one, two, one)).toEqual(["V1", "R", "L", "V2"]);
  });

  test("a single part with one staff is the right hand; several are voices", () => {
    expect(rows(one)).toEqual(["R"]);
    expect(rows(one, one)).toEqual(["V1", "V2"]);
  });
});

test("repeats and endings, also endings without an end", () => {
  const barline = (content: string) => `<barline>${content}</barline>`;
  const ending = (number: string, type = "start") => barline(`<ending type="${type}" number="${number}"/>`);
  const forward = barline(`<repeat direction="forward"/>`), back = barline(`<repeat direction="backward"/>`);
  const page = read([forward, ending("1"), back, ending("2"), "", ending("1, 2"), "", ending("3"),
    ending("3", "stop"), barline(`<repeat direction="backward" times="3"/>`), ending("4"), ""]);
  expect(page.bars.map(b => b.repeatStart)).toEqual([true, ...Array(11).fill(false)]);
  expect(page.bars.map(b => b.repeatEnd)).toEqual([0, 0, 2, 0, 0, 0, 0, 0, 0, 3, 0, 0]);
  // To the repeat sign (1) or the next ending (2, 1 and 2), to a stop (3); with none of these only its own bar (4).
  expect(page.bars.map(b => b.endings)).toEqual([[], [1], [1], [2], [2], [1, 2], [1, 2], [3], [3], [], [4], []]);
});

test.each(["<score-partwise><part>", "<score-partwise/>", "not XML"])("rejects %s", xml => {
  expect(() => readPage(xml, layout)).toThrow(ScoreError);
});
