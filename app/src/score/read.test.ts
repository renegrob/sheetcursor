import {describe, expect, test} from "vitest";
import {commands} from "vitest/browser";
import faehrmannXml from "../../../proof/tests/stored/faehrmann-scan.musicxml?raw";
import faehrmannLayout from "../../tests/pages/faehrmann.layout.json";
import beyerXml from "../../tests/pages/beyer.musicxml?raw";
import mayerXml from "../../tests/pages/mayer.musicxml?raw";
import mendelssohnXml from "../../tests/pages/mendelssohn.musicxml?raw";
import {midi, readPage, ScoreError} from "./read.ts";
import {TICKS, type Layout, type PageScore} from "./types.ts";

const line = (bars: number): Layout =>
  ({width: 1000, height: 1000, systems: [{top: 0, bottom: 1, bars: Array.from({length: bars + 1}, (_, i) => i / bars)}]});
const layout = line(12);
const score = (...parts: string[][]) => "<score-partwise>" + parts.map((bars, i) =>
  `<part id="P${i + 1}">${bars.map(bar => `<measure>${bar}</measure>`).join("")}</part>`).join("") + "</score-partwise>";
const read = (...parts: string[][]) => readPage(score(...parts), layout);
const attributes = (divisions: number, more = "") => `<attributes><divisions>${divisions}</divisions>${more}</attributes>`;
const time = (beats: string, type = 4) => `<time><beats>${beats}</beats><beat-type>${type}</beat-type></time>`;
const note = (step: string, duration: number, more = "") =>
  `<note>${more}<pitch><step>${step}</step><octave>4</octave></pitch><duration>${duration}</duration></note>`;
const rest = (duration: number) => `<note><rest/><duration>${duration}</duration></note>`;
const move = (tag: "backup" | "forward", duration: number) => `<${tag}><duration>${duration}</duration></${tag}>`;

/** What is printed of keys, time signatures and clefs, as [bar, ...]. The time of a clef is in quarters. */
const keys = (page: PageScore) => page.bars.flatMap((b, i) => b.key === null ? [] : [[i, b.key]]);
const clefs = (page: PageScore) => page.bars.flatMap((b, i) => b.clefs.map(c => [i, c.at / TICKS, c.part, c.staff, `${c.sign}${c.line}`]));
const meters = (page: PageScore) => page.bars.flatMap((b, i) => b.meter ? [[i, `${b.meter.beats}/${b.meter.beatType}`]] : []);

// What the app ships in public/ can't be imported, only read.
const elise = (file: string) => commands.readFile(`public/pieces/fuer-elise/${file}`);

test("Für Elise has its notes, bars and pedal", async () => {
  const page = readPage(await elise("page-1.musicxml"), JSON.parse(await elise("page-1.layout.json")));
  expect(page.notes.length).toBe(147);
  expect(page.notes.filter(n => n.staff === 1).length).toBe(93);
  expect(page.notes.filter(n => n.staff === 2).length).toBe(54);
  expect(page.bars.length).toBe(23);
  expect([0, 1, 22].map(b => page.bars[b].length)).toEqual([5040, 15120, 10080]);
  expect(page.bars[0].meter).toEqual({beats: 3, beatType: 8});
  expect(page.notes[0]).toMatchObject({bar: 0, at: 0, length: 2520, step: "E", alter: 0, octave: 5, x: expect.any(Number)});
  expect(page.pedal.filter(p => p.down).length).toBe(14);
  expect(page.pedal.filter(p => !p.down).length).toBe(14);
  expect(Math.min(...page.notes.map(midi))).toBe(40);
  expect(Math.max(...page.notes.map(midi))).toBe(88);
  expect(keys(page)).toEqual([[0, 0]]);
  expect(clefs(page)).toEqual([[0, 0, 0, 1, "G2"], [0, 0, 0, 2, "F4"], [12, 1.25, 0, 2, "G2"], [16, 0, 0, 2, "F4"]]);  // the first before the last sixteenth of its bar
});

test("a scanned page with a voice and grace notes", () => {
  const page = readPage(faehrmannXml, faehrmannLayout);
  const voice = page.notes.filter(n => n.part === 0), graces = voice.filter(n => n.graceTo !== undefined);
  expect(page.bars.length).toBe(22);
  expect(voice.length).toBe(41);
  expect(page.notes.filter(n => n.part === 1).length).toBe(218);
  expect(graces.length).toBe(2);
  expect(keys(page)).toEqual([[0, 5]]);
  expect(clefs(page)).toEqual([[0, 0, 0, 1, "G2"], [0, 0, 1, 1, "G2"], [0, 0, 1, 2, "F4"], [20, 0, 1, 2, "G2"]]);
  expect(meters(page)).toEqual([[0, "3/4"]]);
  for (const grace of graces) {
    const next = voice.slice(voice.indexOf(grace)).find(n => n.graceTo === undefined)!;
    expect(grace).toMatchObject({length: 0, bar: next.bar, graceTo: next.at});
  }
});

// Compared with the pictures in proof/web/images. Where homr read something else than is printed, the comment says so.
describe("keys, time signatures and clefs of scanned piano pages", () => {
  const start = [[0, 0, 0, 1, "G2"], [0, 0, 0, 2, "F4"]];

  test("beyer", () => {
    const page = readPage(beyerXml, line(32));
    expect(keys(page)).toEqual([[0, 2], [5, 1]]);  // printed one bar earlier, in bar 4 after the double bar line
    expect(meters(page)).toEqual([[0, "4/4"]]);  // not printed on this page; the guess is right
    expect(clefs(page)).toEqual(start);
  });

  test("mayer", () => {
    const page = readPage(mayerXml, line(25));
    expect(keys(page)).toEqual([[0, -2]]);
    expect(meters(page)).toEqual([[0, "3/4"]]);  // not printed on this page; the guess is wrong, the music is in 6/8
    expect(clefs(page)).toEqual([...start, [24, 2, 0, 2, "G2"]]);  // before the last two eighth notes
  });

  test("mendelssohn", () => {
    const page = readPage(mendelssohnXml, line(24));
    expect(keys(page)).toEqual([[0, 0]]);
    expect(meters(page)).toEqual([[0, "6/8"]]);
    expect(clefs(page)).toEqual([...start, [14, 0, 0, 2, "G2"], [20, 0, 0, 2, "F4"]]);  // printed just before these bar lines
  });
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

  test("a bar lasts as long as its longest staff; an empty one has no length of its own", () => {
    const page = read([attributes(1, time("4")) + note("C", 1) + move("backup", 1) + note("D", 2), rest(3), "",
      attributes(1, time("3+2", 8)) + ""]);
    expect(page.bars.map(b => b.length / TICKS)).toEqual([2, 3, 0, 0]);
    expect(page.bars.map(b => b.meter)).toEqual([{beats: 4, beatType: 4}, null, null, null]);
  });

  test.each([["0", 4], ["2.5", 4], ["3", 0], ["3", 3], ["3", 64]])("%s/%s is no time signature", (beats, type) => {
    const page = read([attributes(1, time(beats, type))]);
    expect(page.bars[0]).toMatchObject({meter: null});
  });

  test("a guessed time signature gives way to one that another part has printed", () => {
    const guess = (beats: string) => time(beats).replace("<time>", `<time print-object="no">`);
    const meter = (...parts: string[]) => read(...parts.map(time => [attributes(1, time)])).bars[0].meter;
    expect(meter(guess("4"), guess("3"))).toEqual({beats: 4, beatType: 4, guessed: true});
    expect(meter(guess("4"), time("3"))).toEqual({beats: 3, beatType: 4});
    expect(meter(time("3"), guess("4"))).toEqual({beats: 3, beatType: 4});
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

describe("parts", () => {
  const clef = (sign: string, line: number, more = "") => `<clef${more}><sign>${sign}</sign><line>${line}</line></clef>`;
  const melody = [attributes(1, clef("G", 2)) + note("C", 1), note("D", 1)];
  const parts = (...all: string[][]) => { const {parts, notes} = read(...all); return [parts, notes.map(n => [n.part, n.staff, n.step])]; };

  test("each note has its part and staff, each part its number of staves", () => {
    const piano = [attributes(1, "<staves>2</staves>") + note("E", 1, "<staff>1</staff>") + move("backup", 1) +
      note("F", 1, "<staff>2</staff>")];
    expect(parts(melody, piano)).toEqual([[1, 2], [[0, 1, "C"], [1, 1, "E"], [1, 2, "F"], [0, 1, "D"]]]);
  });

  test("guitar tablature, read as a C clef with hardly a note, is left out", () => {
    const tab = [attributes(1, time("3") + clef("C", 3)) + note("A", 4), rest(4)];
    const page = read(tab, melody, tab);
    expect([page.parts, page.tab, page.notes.map(n => [n.part, n.step])]).toEqual([[1], true, [[0, "C"], [0, "D"]]]);
    expect(page.bars[0]).toMatchObject({length: TICKS, meter: null, clefs: [{part: 0, sign: "G"}]});
  });

  test("a C clef with notes, few notes in another clef, or nothing else on the page: not tablature", () => {
    const viola = [attributes(1, clef("C", 3)) + note("A", 1), note("B", 1)], resting = [attributes(1, clef("G", 2)) + rest(1), rest(1)];
    const sparse = [attributes(1, clef("C", 3)) + note("A", 1), rest(1)];
    expect(read(melody, viola)).toMatchObject({parts: [1, 1]});
    expect(read(melody, viola).tab).toBeUndefined();
    expect(read(melody, resting).parts).toEqual([1, 1]);
    expect(read(sparse).parts).toEqual([1]);
    expect(read(sparse, resting).parts).toEqual([1, 1]);
  });

  test("keys and clefs stand where they are printed", () => {
    const key = (fifths: string) => `<key><fifths>${fifths}</fifths></key>`;
    const low = clef("G", 2).replace("</clef>", "<clef-octave-change>-1</clef-octave-change></clef>");
    const page = read([attributes(1, key("-3") + low) + note("C", 1), note("C", 1), attributes(1, key("0"))]);
    expect(page.bars.map(b => b.key)).toEqual([-3, null, 0]);
    expect(page.bars.map(b => b.clefs)).toEqual([[{at: 0, part: 0, staff: 1, sign: "G", line: 2, octave: -1}], [], []]);
  });
});

test("only what can be a note or a clef gets through, as downloads are written from it", () => {
  const markup = "&lt;C/&gt;", clef = (sign: string) => attributes(1, `<clef><sign>${sign}</sign><line>2</line></clef>`);
  const page = read([clef("G") + clef(markup) + note("C", 1) + note(markup, 1) + note("H", 1) + note("constructor", 1) + note("D", 1)]);
  expect(page.notes.map(({step, at}) => [step, at / TICKS])).toEqual([["C", 0], ["D", 4]]);
  expect(clefs(page)).toEqual([[0, 0, 0, 1, "G2"]]);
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

describe("the number that a note and a bar keep", () => {
  test("is their place in the file, if it doesn't say another; the notes of all parts count, rests too", () => {
    const page = read([rest(1) + note("C", 1), note("D", 1)], [note("E", 1), note("F", 1)]);
    expect(page.notes.map(n => [n.step, n.source])).toEqual([["E", 3], ["C", 1], ["D", 2], ["F", 4]]);
    expect(page.bars.map(b => b.source)).toEqual([0, 1]);
    const marked = readPage(`<score-partwise><part><measure id="m7">${note("C", 1).replace("<note>", `<note id="n12">`)}</measure></part></score-partwise>`, layout);
    expect([marked.notes[0].source, marked.bars[0].source]).toEqual([12, 7]);
  });
});

test("each voice of a staff has its own end, also if it ends with a rest", () => {
  const voice = (n: number, staff: number, el: string) => el.replace("</note>", `<voice>${n}</voice><staff>${staff}</staff></note>`);
  const page = read([voice(1, 1, note("C", 2)) + move("backup", 2) + voice(2, 1, note("E", 1)) + voice(2, 1, rest(2)) + move("backup", 3) + voice(5, 2, note("G", 1))]);
  expect(page.notes.map(n => [n.step, n.staff, n.voice])).toEqual([["C", 1, 1], ["E", 1, 2], ["G", 2, 5]]);
  expect(page.bars[0].ends.map(e => [e.part, e.staff, e.voice, e.end / TICKS])).toEqual([[0, 1, 1, 2], [0, 1, 2, 3], [0, 2, 5, 1]]);
  expect(page.bars[0].length).toBe(3 * TICKS);
  expect(read([note("C", 1)]).notes[0].voice).toBe(1);
});
