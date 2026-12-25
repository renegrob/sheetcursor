import {describe, expect, test} from "vitest";
import {bar, CORRECTED, elisePage, note, page} from "../../tests/pieces.ts";
import {scans} from "../../tests/scans.ts";
import {INSTRUMENTS} from "../instruments/instruments.ts";
import {pageOf} from "../scanner/layout.ts";
import {correct} from "../score/correct.ts";
import {readNotes, readPage} from "../score/read.ts";
import {TICKS, type Clef, type PageScore} from "../score/types.ts";
import {pedalSpans} from "../timeline/pedal.ts";
import {joinPages, type Timeline} from "../timeline/timeline.ts";
import {musicXml} from "./musicxml.ts";

const about = {title: "Made up", tempo: 100};
const written = (t: Timeline, pedal: [number, number][] = []) => {
  const xml = musicXml(about, t, pedal);
  expect(misplaced(xml)).toEqual([]);
  return xml;
};
const back = (xml: string) => joinPages([readNotes(xml, 1000)]);
const again = (...pages: PageScore[]) => back(written(joinPages(pages)));

/** What has to survive: every note, with grace notes in their order. */
const notes = (t: Timeline) => t.notes.map(({row, start, end, step, alter, octave, graceTo}, i) =>
  ({row, start, end, pitch: `${step}${alter}/${octave}`, grace: graceTo === undefined ? 0 : i + 1}))
  .sort((a, b) => a.row.localeCompare(b.row) || a.start - b.start || a.grace - b.grace || a.end - b.end || a.pitch.localeCompare(b.pitch))
  .map(({grace, ...note}) => ({...note, grace: grace > 0}));
/** And all that is printed at the bars. Clefs by their row, as parts may stand in another order. */
const bars = (t: Timeline) => t.bars.map(({start, length, number, meter, page, printed: {key, clefs, repeatStart, repeatEnd, endings}}) =>
  ({start, length, number, meter, key, repeatStart, repeatEnd, endings,
    clefs: clefs.map(({part, staff, ...clef}) => ({...clef, row: t.rows[page][part][staff - 1]})).sort((a, b) => a.at - b.at || a.row.localeCompare(b.row))}));

// The order that the MusicXML 4.0 schema asks for, of what the app writes. "!": has to be there.
const ORDER: Record<string, string> = {
  "score-partwise": "work identification part-list! part!", identification: "creator encoding", "score-part": "part-name! score-instrument midi-instrument",
  attributes: "divisions key time staves clef transpose", transpose: "chromatic! octave-change", key: "fifths!", time: "beats! beat-type!", clef: "sign! line clef-octave-change",
  note: "grace chord pitch rest duration tie voice type dot time-modification staff notations", pitch: "step! alter octave!",
  "time-modification": "actual-notes! normal-notes!", notations: "tied tuplet", backup: "duration!", forward: "duration!",
  direction: "direction-type! offset staff sound", metronome: "beat-unit! beat-unit-dot per-minute!", barline: "bar-style ending repeat",
  measure: "",  // any order
};
function misplaced(xml: string): string[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  return [...doc.querySelectorAll("*")].flatMap(el => {
    if (!ORDER[el.tagName]) return [];
    const order = ORDER[el.tagName].split(" "), names = order.map(name => name.replace("!", ""));
    const found = [...el.children].map(child => names.indexOf(child.tagName));
    const missing = order.some((name, i) => name.endsWith("!") && !found.includes(i));
    const wrong = missing || found.some((at, i) => at < 0 || at < found[i - 1]);
    return wrong || (el.tagName === "note" && !el.querySelector("grace, duration")) ? [el.outerHTML] : [];
  });
}

describe("a piece read back is the same, with its key, clefs, time signatures and repeats", () => {
  const pages: [string, () => PageScore | Promise<PageScore>][] = [["Für Elise", elisePage],
    ...Object.entries(scans).map(([name, raw]): [string, () => PageScore] => [name, () => {
      const {xml, layout} = pageOf(raw);
      return readPage(xml, layout);
    }])];
  test.each(pages)("%s", async (_, read) => {
    const t = joinPages([await read()]), pedal = pedalSpans(t, t.pedal ? "sheet" : "harmony"), result = back(written(t, pedal));
    expect(notes(result)).toEqual(notes(t));
    expect(bars(result)).toEqual(bars(t));
    expect(result.pedal).toEqual(pedal);
  });
});

describe("made-up music", () => {
  const start = {tieStart: true}, stop = {tieStop: true};
  const quarters = (t: Timeline) => t.notes.map(n => [n.row, n.start / TICKS, n.end / TICKS]);

  test("a note tied over a bar line and a page break is one note, written as three", () => {
    const pages = [page([bar(), bar()], [note(0, 3, 1, "C4", "R", start), note(1, 0, 4, "C4", "R", {...start, ...stop})]),
      page([bar()], [note(0, 0, 2, "C4", "R", stop)])];
    expect(written(joinPages(pages)).match(/<tie type="\w+"\/>/g)).toHaveLength(4);
    expect(quarters(again(...pages))).toEqual([["R", 3, 10]]);
  });

  test("overlapping notes in one hand, also of the same pitch", () => {
    const made = page([bar()], [note(0, 0, 4, "C4"), note(0, 0, 4, "C4"), note(0, 1, 2, "E4"), note(0, 1, 1, "G4"), note(0, 2, 2, "A4"), note(0, 3, 1, "C3", "L")]);
    expect(notes(again(made))).toEqual(notes(joinPages([made])));
  });

  test("an upbeat has the number 0 and doesn't count", () => {
    const t = joinPages([page([bar(1, {meter: {beats: 3, beatType: 4}}), bar(3)], [note(0, 0, 1), note(1, 0, 3)])]), xml = written(t);
    expect(xml).toContain(`<measure number="0" implicit="yes">`);
    expect(bars(back(xml)).map(b => [b.number, b.length / TICKS, b.meter])).toEqual([[0, 1, {beats: 3, beatType: 4}], [1, 3, {beats: 3, beatType: 4}]]);
  });

  test("grace notes stay before their note, in their order; also at the end of a bar and beside a held note", () => {
    const grace = (at: number, pitch: string) => note(0, at, 0, pitch, "R", {graceTo: at * TICKS});
    const made = page([bar(), bar()], [note(0, 0, 4, "C3"), note(0, 0, 2, "C5"), grace(2, "E5"), grace(2, "D5"), note(0, 2, 2, "C5"),
      grace(3, "B5"), grace(4, "G4"), note(1, 0, 4, "A4")]);
    expect(notes(again(made))).toEqual(notes(joinPages([made])));
  });

  test("within a bar each voice keeps its place, the higher one first", () => {
    const upper = [note(0, 0, 1, "C5"), note(0, 1, 2, "D5"), note(0, 3, 1, "C5")], lower = [note(0, 0, 2, "E4"), note(0, 2, 1, "F4"), note(0, 3, 0.5, "G4"), note(0, 3.5, 0.5, "A4")];
    const xml = written(joinPages([page([bar()], [...lower, ...upper], [], [1])]));
    const voice = (number: number) => [...xml.matchAll(/<step>(.)<.*?<voice>(.)</g)].filter(([, , v]) => v === String(number)).map(([, step]) => step).join("");
    expect([voice(1), voice(2)]).toEqual(["CDC", "EFGA"]);
  });

  /** The notes and rests of the first bar as "type.dots", with the marks of ties and groups. */
  const shapes = (...made: ReturnType<typeof note>[]) => {
    const whole = made.map(n => ({...n, at: Math.round(n.at), length: Math.round(n.length)}));  // thirds of a quarter
    const doc = new DOMParser().parseFromString(written(joinPages([page([bar()], whole, [], [1])])), "application/xml");
    return [...doc.querySelectorAll("note")].map(el => (el.getAttribute("print-object") === "no" ? "hidden " : "") + (el.querySelector("rest") ? "rest " : "") + el.querySelector("type")!.textContent +
      ".".repeat(el.querySelectorAll("dot").length) + (el.querySelector("time-modification")?.textContent ?? "") +
      [...el.querySelectorAll("tied, tuplet")].map(mark => ` ${mark.tagName} ${mark.getAttribute("type")}`).join(""));
  };

  test("a length that is no single note value becomes several, tied", () => {
    expect(shapes(note(0, 0, 1.25), note(0, 1.25, 1.75))).toEqual(
      ["quarter tied start", "16th tied stop", "quarter..", "rest quarter"]);
    expect(quarters(again(page([bar()], [note(0, 0, 1.25), note(0, 1.25, 323 / TICKS)])))).toEqual([["R", 0, 1.25], ["R", 1.25, 1.25 + 323 / TICKS]]);
  });

  test("groups of three and five are marked, with rests in them, but not a group that isn't complete", () => {
    const third = 1 / 3;
    expect(shapes(note(0, 0, third), note(0, third, third), note(0, 1, 2 * third), note(0, 1 + 2 * third, third), note(0, 2, 0.2), note(0, 2.2, 0.8), note(0, 3, third)))
      .toEqual(["eighth32 tuplet start", "eighth32", "rest eighth32 tuplet stop", "quarter32 tuplet start", "eighth32 tuplet stop",
        "16th54 tuplet start", "quarter54 tuplet stop", "eighth32 tuplet start", "rest quarter32 tuplet stop"]);
    expect(shapes(note(0, 0, third), note(0, third, 1), note(0, 1 + third, 2 * third), note(0, 2, 2))).toEqual(["eighth32 tuplet start",
      "quarter32 tied start tuplet stop", "eighth32 tied stop tuplet start", "quarter32 tuplet stop", "half"]);
    expect(shapes(note(0, 0, third), note(0, third, 0.5)).slice(0, 2)).toEqual(["eighth32", "eighth"]);
  });

  test("a group in a second voice is complete too, with rests that aren't shown; other gaps have none", () => {
    const third = 1 / 3, held = [0, 1, 2, 3].map(at => note(0, at, 1, "C5"));
    const beat = ["hidden rest eighth32 tuplet start", "eighth32", "eighth32 tuplet stop"];
    expect(shapes(...held, ...[0, 3].flatMap(at => [note(0, at + third, third, "E4"), note(0, at + 2 * third, third, "G4")])).slice(4)).toEqual([...beat, ...beat]);
    expect(shapes(...held, note(0, 1, third, "E4"), note(0, 3, 0.5, "E4")).slice(4)).toEqual(["eighth32 tuplet start", "hidden rest quarter32 tuplet stop", "eighth"]);
  });

  test("repeats and endings", () => {
    const made = page([bar(4, {repeatStart: true}), bar(4, {endings: [1, 2]}), bar(4, {endings: [1, 2], repeatEnd: 3}), bar(4, {endings: [3]}), bar(4, {repeatEnd: 2})]);
    expect(again(made).repeated).toEqual(joinPages([made]).repeated);
    expect(bars(again(made)).map(b => [b.repeatStart, b.repeatEnd, b.endings])).toEqual(
      [[true, 0, []], [false, 0, [1, 2]], [false, 3, [1, 2]], [false, 0, [3]], [false, 2, []]]);
  });

  test("a later page writes only what is new; its voice starts with its own clef, and rests before", () => {
    const clef = (part: number, staff: number, sign: Clef["sign"], line: number, octave = 0): Clef => ({at: 0, part, staff, sign, line, octave});
    const four = {beats: 4, beatType: 4}, piano = [clef(0, 1, "G", 2), clef(0, 2, "F", 4)];
    const t = back(written(joinPages([
      page([bar(4, {key: 2, meter: four, clefs: piano})], [note(0, 0, 4)], [], [2]),
      page([bar(4, {key: 2, meter: {beats: 3, beatType: 4, guessed: true}, clefs: [clef(0, 1, "G", 2, -1), clef(1, 1, "G", 2), clef(1, 2, "G", 2)]}), bar(4, {key: 0})],
        [note(0, 0, 4, "D4", "V1", {part: 0, staff: 1})], [], [1, 2]),
    ])));
    expect(bars(t).map(b => [b.key, b.clefs.map(c => `${c.row} ${c.sign}${c.line} ${c.octave}`)])).toEqual(
      [[2, ["L F4 0", "R G2 0", "V1 G2 -1"]], [null, ["L G2 0"]], [0, []]]);
    expect(t.bars.map(b => b.printed.meter)).toEqual([four, null, null]);
    expect(quarters(t)).toEqual([["R", 0, 4], ["V1", 4, 8]]);
  });

  test("a staff with notes before its first clef starts with the usual one", () => {
    const clefs = [1, 2].map((staff): Clef => ({at: 0, part: 0, staff, sign: "C", line: 3, octave: 0}));
    const start = (...made: ReturnType<typeof note>[]) => bars(again(page([bar(), bar(4, {clefs})], made, [], [2])))
      .map(b => b.clefs.map(c => `${c.row} ${c.sign}${c.line}`));
    expect(start(note(0, 0, 4, "C3", "L"), note(0, 0, 4, "C5"))).toEqual([["L F4", "R G2"], ["L C3", "R C3"]]);
    expect(start(note(1, 0, 4, "C3", "L"), note(0, 0, 4, "C5"))).toEqual([["L C3", "R G2"], ["R C3"]]);
  });

  test("a guessed time signature is marked as not printed, and so is 4/4 where there is none", () => {
    const meter = {beats: 6, beatType: 8, guessed: true as const};
    expect(again(page([bar(3, {meter})])).bars[0].meter).toEqual(meter);
    const four = {beats: 4, beatType: 4};
    expect(again(page([bar(), bar(), bar(4, {meter: four})])).bars.map(b => b.printed.meter)).toEqual([{...four, guessed: true}, null, four]);
  });

  test("the pedal is pressed, changed and let go where it is in playback", () => {
    const pedal = [[0, 1.5], [1.5, 4], [5, 8]].map(span => span.map(q => q * TICKS) as [number, number]);
    const xml = written(joinPages([page([bar(), bar()], [note(0, 0, 4)])]), pedal);
    expect([...xml.matchAll(/<pedal type="(\w+)"/g)].map(([, type]) => type)).toEqual(["start", "change", "stop", "start", "stop"]);
    expect(back(xml).pedal).toEqual(pedal);
  });
});

test("title, composer and the tempo in the note that the app shows", () => {
  const t = joinPages([page([bar(3, {meter: {beats: 6, beatType: 8}})])]);
  const doc = new DOMParser().parseFromString(musicXml({title: `A & <B>\u0001`, composer: "“C”", tempo: 90}, t, []), "application/xml");
  const text = (selector: string) => doc.querySelector(selector)?.textContent;
  expect([text("work-title"), text("creator[type=composer]"), text("beat-unit"), text("per-minute")]).toEqual(["A & <B>", "“C”", "quarter", "60"]);
  expect(doc.querySelectorAll("beat-unit-dot").length).toBe(1);
  expect(doc.querySelector("sound")!.getAttribute("tempo")).toBe("90");
});

test("a guitar part keeps its written notes, and says what it is and that it sounds an octave lower", () => {
  const t = joinPages([page([bar()], [note(0, 0, 4, "E4", "R", {part: 1}), note(0, 0, 4, "G4", "V1", {part: 0})], [], [1, 1])].map(page => ({...page, tab: true})));
  const xml = musicXml({...about, instrument: INSTRUMENTS.guitar, sound: "crunch"}, t, []), doc = new DOMParser().parseFromString(xml, "application/xml");
  expect(misplaced(xml)).toEqual([]);
  expect([...doc.querySelectorAll("part-name, midi-program")].map(el => el.textContent)).toEqual(["Voice", "Electric guitar", "30"]);
  expect([...doc.querySelectorAll("part")].map(part => [part.querySelector("transpose")?.innerHTML, part.querySelector("pitch")!.textContent]))
    .toEqual([[undefined, "G4"], ["<chromatic>0</chromatic><octave-change>-1</octave-change>", "E4"]]);
});

test("a guitar part under a clef with an 8 below is written with a plain clef, an octave above what sounds", () => {
  const clef = {at: 0, part: 0, staff: 1, sign: "G", line: 2, octave: -1} as const;
  const t = joinPages([page([bar(4, {clefs: [clef]}), bar(4, {clefs: [{...clef, octave: 0}]})], [note(0, 0, 4, "E2"), note(1, 0, 4, "E3")], [], [1])]);
  const xml = (instrument = INSTRUMENTS.piano) => new DOMParser().parseFromString(musicXml({...about, instrument}, t, []), "application/xml");
  const written = (doc: Document) => [doc.querySelectorAll("clef").length, doc.querySelector("clef-octave-change")?.textContent, [...doc.querySelectorAll("pitch > octave")].map(el => el.textContent)];
  expect(written(xml(INSTRUMENTS.guitar))).toEqual([1, undefined, ["3", "3"]]);
  expect(written(xml())).toEqual([2, "-1", ["2", "3"]]);
});

test("what the user has corrected is written", () => {
  const score = page([bar(4, {ends: [{part: 0, staff: 1, voice: 1, end: 4 * TICKS}]})], [note(0, 0, 1), note(0, 1, 1, "D4"), note(0, 2, 2, "E4")]);
  const xml = written(joinPages([correct(score, CORRECTED)]));
  expect(xml).toContain(`<repeat direction="backward" times="4"/>`);
  expect(notes(back(xml)).map(({row, start, end, pitch}) => [row, start / TICKS, end / TICKS, pitch])).toEqual(
    [["L", 0.5, 1.5, "D0/4"], ["R", 0, 0.5, "F1/4"], ["R", 1.5, 3.5, "E0/4"]]);
});
