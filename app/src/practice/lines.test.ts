// Choosing between the notes and the lines of tablature below them.
import {expect, test} from "vitest";
import {scanned, XS, type Tab} from "../../tests/tablature.ts";
import {midiFile} from "../download/midi.ts";
import {musicXml} from "../download/musicxml.ts";
import {placesOf, readTab} from "../frets/read.ts";
import {withTab} from "../frets/score.ts";
import {planFrom} from "../player/plan.ts";
import {pageOf} from "../scanner/layout.ts";
import {midi} from "../score/read.ts";
import {Editing} from "./editing.svelte.ts";
import {Settings} from "../settings/settings.svelte.ts";
import {Practice, type Page} from "./practice.svelte.ts";

const none = {getItem: () => null, setItem: () => {}} as unknown as Storage;
const struck = (fret: number | "X", string: number) => (x: number) => ({x, frets: {[string]: fret}, beams: [0, 0] as [number, number]});
const low: Tab = {signs: XS.map(struck(3, 6))}, high: Tab = {signs: [...XS.slice(0, 3).map(struck(5, 1)), struck("X", 4)(XS[3])]};

function pageWith(tabs: Tab[], notes = true): {before: Page; after: Page} {
  const {raw, picture} = scanned([tabs]);
  if (!notes) raw.xml = raw.xml.replace(/<pitch>.*?<\/pitch>/g, "<rest/>");
  const page = pageOf(raw), about = {id: "one", picture: ""};
  return {before: {...about, ...page}, after: {...about, ...withTab(page, readTab(raw, picture, placesOf(raw)))}};
}
const {before, after} = pageWith([low, high]);
const open = (page: Page, settings = new Settings(none)) => new Practice({id: "song", title: "Song", tempo: 90, pages: [page]}, settings);
/** Only this line is on, as after a tap on it and one on each of the others. */
function only(p: Practice, line: number) {
  if (!p.lines.find(one => one.line === line)!.on) p.toggleLine(line);
  for (const one of p.lines) if (one.on && one.line !== line) p.toggleLine(one.line);
}
const states = (p: Practice) => p.lines.map(({on, neck}) => neck ? "neck" : on ? "on" : "off").join(" ");
const names = (p: Practice) => p.step!.struck.map(note => midi(note));

test("the guitar plays the notes until another line is chosen, and that is kept", () => {
  const settings = new Settings(none), p = open(after, settings);
  expect([p.instrument.id, p.played, p.choices, names(p), states(p)]).toEqual(["guitar", 1, [{line: 1, number: 1, tab: false}, {line: 2, number: 2, tab: true}, {line: 3, number: 3, tab: true}], [76], "neck off off"]);
  const {top} = p.line!;
  p.select(2);
  only(p, 3);
  expect([names(p), p.step!.from, p.step!.struck[0].string]).toEqual([[69], 2 * 10080, 5]);
  expect(p.line!.top).toBeGreaterThan(top);
  expect(p.boxOf(0)).toMatchObject({top: p.line!.top, bottom: p.line!.bottom});
  expect(open(after, settings).played).toBe(3);
});

test("each line is switched on and off by itself, and one always stays on", () => {
  const settings = new Settings(none), p = open(after, settings);
  p.toggleLine(3);
  expect([states(p), p.rows, names(p).sort()]).toEqual(["neck off on", ["R", "V3"], [69, 76]]);
  p.toggleLine(1);
  expect([states(p), p.rows, names(p)]).toEqual(["off off neck", ["R"], [69]]);
  p.toggleLine(3);
  expect(states(p)).toBe("off off neck");
  p.toggleLine(2);
  p.played = 2;
  expect([states(p), states(open(after, settings))]).toEqual(["off neck on", "off neck on"]);
  const back = p.tryOut();
  p.toggleLine(1);
  back();
  expect(states(p)).toBe("off neck on");
});

test("the band is on every line that is on, and in one piece where they follow each other", () => {
  const p = open(after), {top, lines: [second, third]} = after.layout.systems[0] as unknown as {top: number; lines: {top: number; bottom: number}[]};
  const bands = () => p.bands.map(({top, bottom}) => [top, bottom]);
  expect(bands()).toEqual([[top, second.top]]);
  p.toggleLine(3);
  expect(bands()).toEqual([[top, second.top], [third.top, third.bottom]]);
  expect(p.line).toEqual({page: 0, top, bottom: third.bottom});
  p.toggleLine(2);
  expect(bands()).toEqual([[top, third.bottom]]);
  p.toggleLine(1);
  expect(bands()).toEqual([[second.top, third.bottom]]);
});

test("a tap on any line of a system goes to a step there", () => {
  const p = open(after), {lines: [, second]} = after.layout.systems[0] as {lines: {top: number; bottom: number}[]};
  p.goTo(0, XS[5] / 1600, second.bottom);
  expect(p.step!.bar).toBe(1);
});

test("lines that are read while the piece is open join without a jump, and a choice from before counts again", () => {
  const settings = new Settings(none), p = open(before, settings);
  p.setInstrument("guitar");
  p.select(5);
  const {from} = p.step!;
  expect(p.choices).toEqual([]);
  p.setPages([after]);
  expect([p.step!.from, p.played, p.choices.length]).toEqual([from, 1, 3]);
  only(p, 2);
  const again = open(before, settings);
  expect(again.played).toBe(1);
  again.setPages([after]);
  expect(again.played).toBe(2);
});

test("when its tablature is read, an open piece changes to the guitar, unless an instrument was chosen", () => {
  const plain = {...before, layout: {...before.layout, tab: undefined}}, p = open(plain), settings = new Settings(none);
  expect(p.instrument.id).toBe("piano");
  p.setPages([after]);
  expect(p.instrument.id).toBe("guitar");
  const chosen = open(plain, settings);
  chosen.setInstrument("piano");
  chosen.setPages([after]);
  expect(chosen.instrument.id).toBe("piano");
});

test("where there are no notes above, the first line of tablature is played", () => {
  const p = open(pageWith([low], false).after);
  expect([p.played, p.choices, names(p)]).toEqual([2, [], [43]]);
});

test("a staff in which nothing was read is no line, and one that is sung counts in the numbers", () => {
  const part = (id: string, music: string) => `<part id="${id}"><measure><attributes><divisions>1</divisions></attributes>${music}</measure><measure>${music}</measure></part>`;
  const rest = "<note><rest/><duration>4</duration></note>", note = "<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration></note>", more = (music: string) =>
    ({...after, xml: after.xml.replace('<part id="tab1">', `${part("P2", music)}<part id="tab1">`)});
  const p = open(more(rest));
  expect([p.hasInstrument, names(p), p.choices.map(({number}) => number)]).toEqual([true, [76], [1, 2, 3]]);
  p.toggleLine(2);
  p.toggleLine(3);
  expect(p.rows).toEqual(["R", "V2", "V3"]);
  const sung = open(more(note));
  expect([names(sung), sung.choices]).toEqual([[72], [{line: 0, number: 1, tab: false}, {line: 1, number: 2, tab: false}, {line: 2, number: 3, tab: true}, {line: 3, number: 4, tab: true}]]);
  only(sung, 0);
  expect([names(sung), sung.played]).toEqual([[76], 0]);
});

test("the guitar's own notes sound as low when another line is played", () => {
  const p = open(after), heard = () => planFrom(p, p.step!).notes.map(({midi}) => midi).sort();
  expect(heard()).toEqual([64]);
  only(p, 2);
  p.toggleLine(1);
  p.toggleLine(3);
  expect(heard()).toEqual([43, 64, 69]);
});

/** With a pencil, whose corrections are put on the page. */
function correcting(page: Page) {
  const p = open(page), e = new Editing(p, changes => p.setPages([{...page, edits: changes[0].edits}]));
  e.on = true;
  return {p, e};
}

test("a number read as X sounds again once it is corrected", () => {
  const {p, e} = correcting(after);
  only(p, 3);
  p.select(3);
  e.setPitch(57, 3);
  const {bar, pass, from, struck: [note]} = p.step!;
  expect([note.muted, planFrom(p, {bar, pass, from}).notes.length]).toEqual([undefined, 1]);
});

test("a note put into a bar where only the tablature was read doesn't shorten it", () => {
  const {raw, picture} = scanned([[low]]), read = readTab(raw, picture, placesOf(raw));
  const page = pageOf(raw), doc = new DOMParser().parseFromString(page.xml, "application/xml");
  doc.querySelectorAll("measure")[1].querySelectorAll("note").forEach(note => note.remove());
  const {p, e} = correcting({id: "one", picture: "", ...withTab({...page, xml: new XMLSerializer().serializeToString(doc)}, read)});
  p.select(4);
  e.goTo(0, XS[5] / 1600, page.layout.systems[0].top);
  e.setPitch(64);
  expect(p.timeline.bars.map(({length}) => length / 10080)).toEqual([4, 4]);
  expect(p.timeline.notes.filter(({bar, row}) => bar === 1 && row === "R").length).toBe(1);
});

test("the piano has neither the lines nor their choice", () => {
  const p = open(after);
  p.setInstrument("piano");
  expect([p.choices, p.hasVoice, p.timeline.notes.length]).toEqual([[], false, 8]);
});

test("an X is shown but makes no sound, here and in the downloads", () => {
  const p = open(after);
  only(p, 3);
  p.select(3);
  const {bar, pass, from, struck} = p.step!;
  expect([struck.length, struck[0].muted, planFrom(p, {bar, pass, from}).notes]).toEqual([1, true, []]);
  const about = {title: "Song", tempo: 90, instrument: p.instrument}, own = {...p.timeline, notes: p.timeline.notes.filter(note => note.row === "R"), rows: [[["R" as const]]]};
  const keys = [...midiFile(about, own, [], "printed")].flatMap((byte, i, all) => byte === 0x90 && all[i + 2] === 80 ? [all[i + 1]] : []);
  expect(keys).toEqual([69, 69, 69]);
  expect(musicXml(about, own, []).match(/<notehead>x<\/notehead>/g)?.length).toBe(1);
});
