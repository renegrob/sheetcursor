import {expect, test} from "vitest";
import {elisePage, measure} from "../../tests/pieces.ts";
import {scans} from "../../tests/scans.ts";
import {pageOf} from "../scanner/layout.ts";
import {correct, isEdit, type Edit} from "./correct.ts";
import {readPage} from "./read.ts";
import {TICKS, type PageScore} from "./types.ts";

const read = (bars: string[], ...edits: DistributiveOmit<Edit, "when">[]) => readPage(`<score-partwise><part>${bars.join("")}</part></score-partwise>`,
  {width: 1000, height: 1000, systems: [{top: 0, bottom: 1, bars: Array.from({length: bars.length + 1}, (_, i) => i / bars.length)}]},
  edits.map((edit, when) => ({...edit, when})));
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Of each note its name, start and length in quarters, and where it isn't the first its staff and voice. */
const shown = (page: PageScore, voice = "1 1") => page.notes.filter(n => `${n.staff} ${n.voice}` === voice)
  .map(n => `${n.step}${["bb", "b", "", "#", "##"][n.alter + 2]}${n.octave}@${n.at / TICKS}+${n.length / TICKS}`).join(" ");
const Q = TICKS;

test("without edits a page stays as it is", async () => {
  const pages = [await elisePage(), ...Object.values(scans).map(raw => { const {xml, layout} = pageOf(raw); return readPage(xml, layout, []); })];
  for (const page of pages) expect(correct(page, [])).toEqual(page);
});

test("a new length moves what follows in its voice, and the bar's end", () => {
  const bar = measure({notes: "C4,E4:1 D4:0.5 E4:0.5"}, {voice: 2, notes: "G4:1 A4:1"}, {staff: 2, notes: "C3:1.5"});
  const page = read([bar, bar], {kind: "length", note: 0, length: Q / 2});
  expect(shown(page)).toBe("C4@0+0.5 E4@0+0.5 D4@0.5+0.5 E4@1+0.5 C4@0+1 E4@0+1 D4@1+0.5 E4@1.5+0.5");
  expect([shown(page, "1 2"), shown(page, "2 1")]).toEqual(["G4@0+1 A4@1+1 G4@0+1 A4@1+1", "C3@0+1.5 C3@0+1.5"]);
  expect(page.bars[0].ends.map(({end}) => end / Q)).toEqual([1.5, 2, 1.5]);
  expect(page.bars.map(({length}) => length / Q)).toEqual([2, 2]);
  expect(read([measure({notes: "C4:1 -:1"})], {kind: "length", note: 0, length: Q / 2}).bars[0].length).toBe(1.5 * Q);
});

test("a note moves with its grace notes and all after it, at most to the end of the note before it", () => {
  const bar = measure({notes: "C4:1 -:0.5 (B4) D4:0.5 E4:1"}), moved = (by: number, note = 3) => read([bar], {kind: "move", note, by: by * Q});
  expect(shown(moved(-1))).toBe("C4@0+1 B4@1+0 D4@1+0.5 E4@1.5+1");
  expect(moved(-1).notes[1].graceTo).toBe(Q);
  expect(shown(moved(0.25))).toBe("C4@0+1 B4@1.75+0 D4@1.75+0.5 E4@2.25+1");
  expect(moved(0.25).bars[0].length).toBe(3.25 * Q);
  expect(shown(moved(-1, 0))).toBe(shown(read([bar])));
});

test("times stay whole in a triplet", () => {
  const page = read([measure({notes: "C4:0.3333333333333333 D4:0.3333333333333333 E4:0.3333333333333333 F4:1"})],
    {kind: "length", note: 0, length: Q / 6}, {kind: "move", note: 1, by: Q / 6});
  expect(page.notes.map(n => n.at)).toEqual([0, Q / 3, 2 * Q / 3, Q]);
});

test("a deleted note leaves its time", () => {
  const page = read([measure({notes: "C4,E4:1 D4:1"})], {kind: "delete", note: 1}, {kind: "delete", note: 2});
  expect([shown(page), page.bars[0].length]).toEqual(["C4@0+1", 2 * Q]);
});

test("an added note may push the later ones, and can be changed like any other", () => {
  const added = (push: number, at = 1) => ({kind: "add" as const, bar: 0, push: push * Q,
    note: {source: -1, at: at * Q, length: Q / 2, part: 0, staff: 1, voice: 1, step: "F" as const, alter: 0, octave: 4}});
  const bar = measure({notes: "C4:1 -:1 D4:1"}, {staff: 2, notes: "C3:1"});
  expect(shown(read([bar], added(0)))).toBe("C4@0+1 F4@1+0.5 D4@2+1");
  const page = read([bar], added(0.5), {kind: "pitch", note: -1, step: "G", alter: 1, octave: 5, string: 2});
  expect(shown(page)).toBe("C4@0+1 G#5@1+0.5 D4@2.5+1");
  expect(page.notes[2]).toMatchObject({source: -1, string: 2});
  expect(page.notes.map(({id}) => id)).toEqual([0, 1, 2, 3]);
  expect([page.bars[0].length / Q, read([bar], added(0, 3)).bars[0].length / Q]).toEqual([3.5, 3.5]);
  expect(shown(read([bar], {...added(0), note: {...added(0).note, part: 3}}))).toBe("C4@0+1 D4@2+1");  // the scan has no such part any more
  expect(read([bar], {kind: "pitch", note: 0, step: "D", alter: 0, octave: 4, string: 1}, {kind: "pitch", note: 0, step: "E", alter: 0, octave: 4}).notes[0].string).toBeUndefined();
});

test("repeat signs, hands, ties and what the user says is right", () => {
  const bars = Array(3).fill(measure({notes: "C4:1"}));
  const page = read(bars, {kind: "repeat", bar: 0, start: true}, {kind: "repeat", bar: 0, times: 4}, {kind: "repeat", bar: 1, times: 2},
    {kind: "repeat", bar: 1, times: 0}, {kind: "repeat", bar: 0, start: false}, {kind: "hand", notes: [0, 2], hand: "L"},
    {kind: "tie", note: 0, start: true}, {kind: "tie", note: 1, stop: true}, {kind: "right", bar: 2});
  expect(page.bars.map(({repeatStart, repeatEnd, right}) => [repeatStart, repeatEnd, right])).toEqual([[false, 4, undefined], [false, 0, undefined], [false, 0, true]]);
  expect(page.notes.map(({hand, tieStart, tieStop}) => [hand, tieStart, tieStop])).toEqual([["L", true, false], [undefined, false, true], ["L", false, false]]);
});

test("a corrected or confirmed note isn't unsure any more, and the page given stays as it is", () => {
  const plain = read([measure({notes: "C4:1 D4:1 E4:1 F4:1 G4:1"})]), page = {...plain, notes: plain.notes.map(note => ({...note, unsure: true as const}))};
  const before = structuredClone(page);
  const after = correct(page, [{when: 1, kind: "pitch", note: 0, step: "B", alter: 0, octave: 0}, {when: 2, kind: "length", note: 1, length: Q / 2},
    {when: 3, kind: "move", note: 2, by: Q}, {when: 4, kind: "right", note: 3}]);
  expect(after.notes.map(({unsure}) => unsure)).toEqual([undefined, undefined, undefined, undefined, true]);
  expect(page).toEqual(before);
});

test("an edit for a note or a bar that isn't there changes nothing", () => {
  const bars = [measure({notes: "C4:1 (E4) D4:1"})], note = 9999, bar = 9999;
  expect(read(bars, {kind: "pitch", note, step: "A", alter: 0, octave: 4}, {kind: "length", note, length: 1}, {kind: "move", note, by: 1}, {kind: "delete", note},
    {kind: "hand", notes: [note], hand: "L"}, {kind: "tie", note, start: true}, {kind: "right", note}, {kind: "right", bar}, {kind: "repeat", bar, times: 2},
    {kind: "add", bar, push: 0, note: {source: -1, at: 0, length: Q, part: 0, staff: 1, voice: 1, step: "F", alter: 0, octave: 4}},
    {kind: "length", note: 1, length: Q}, {kind: "move", note: 1, by: Q})).toEqual(read(bars));  // nor the time of a grace note
});

test("isEdit lets only edits through", () => {
  const note = {source: -1, at: 0, length: Q, part: 0, staff: 1, voice: 1, step: "F", alter: 0, octave: 4};
  const sound: object[] = [{kind: "pitch", note: 0, step: "A", alter: -2, octave: 4}, {kind: "pitch", note: -1, step: "A", alter: 0, octave: 4, string: 0},
    {kind: "length", note: 0, length: 1}, {kind: "move", note: 0, by: -5}, {kind: "hand", notes: [1, 2], hand: "R"}, {kind: "tie", note: 1, start: false},
    {kind: "delete", note: 1}, {kind: "add", note, bar: 0, push: 0}, {kind: "repeat", bar: 1, start: true}, {kind: "repeat", bar: 1, times: 0},
    {kind: "repeat", bar: 1, times: 8}, {kind: "right", note: 1}, {kind: "right", bar: 1}];
  expect(sound.filter(edit => !isEdit({when: 5, ...edit}))).toEqual([]);
  const wrong: unknown[] = [null, 7, {}, {kind: "transpose", note: 0}, {kind: "pitch", note: 0, step: "H", alter: 0, octave: 4},
    {kind: "pitch", note: 0, step: "A", alter: 3, octave: 4}, {kind: "pitch", note: 0.5, step: "A", alter: 0, octave: 4}, {kind: "pitch", note: 0, step: "A", alter: 0, octave: 40},
    {kind: "pitch", note: 0, step: "A", alter: 0, octave: 4, string: "E"}, {kind: "length", note: 0, length: 0}, {kind: "length", note: 0, length: 0.5},
    {kind: "move", note: 0, by: "1"}, {kind: "hand", notes: 1, hand: "R"}, {kind: "hand", notes: [1], hand: "X"}, {kind: "tie", note: 1, start: 1},
    {kind: "add", note: {...note, source: 1}, bar: 0, push: 0}, {kind: "add", note: {...note, at: -1}, bar: 0, push: 0}, {kind: "add", note, bar: 0, push: -1}, {kind: "add", note, bar: 0, push: 0, full: 0},
    {kind: "add", bar: 0, push: 0}, {kind: "repeat", bar: 1, times: 1}, {kind: "repeat", bar: 1, times: 9}, {kind: "repeat", times: 2}];
  expect(wrong.filter(edit => isEdit(edit && typeof edit === "object" ? {when: 5, ...edit} : edit))).toEqual([]);
  expect([isEdit(sound[0]), isEdit({...sound[0], when: "now"})]).toEqual([false, false]);
});
