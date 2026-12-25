import {describe, expect, test} from "vitest";
import {measure, measureWith} from "../../tests/pieces.ts";
import {midi} from "../score/read.ts";
import {TICKS} from "../score/types.ts";
import {Settings} from "../settings/settings.svelte.ts";
import {doubtsOf, type Doubt} from "../timeline/doubts.ts";
import type {TimedNote} from "../timeline/timeline.ts";
import {lengthOf, valueOf} from "./values.ts";
import {Editing} from "./editing.svelte.ts";
import {Practice} from "./practice.svelte.ts";

const Q = TICKS, tie = (type: string) => `<tie type="${type}"/>`;
const key = (fifths: number) => `<key><fifths>${fifths}</fifths></key>`;
const two = (right: string, left = "C3:4") => measure({notes: right}, {staff: 2, notes: left});

/** Each page is a list of bars, all on one line of its picture. */
function start(...pages: string[][]) {
  const settings = new Settings({getItem: () => null, setItem: () => {}} as unknown as Storage);
  const p = new Practice({id: "a", title: "A", tempo: 60, pages: pages.map((bars, i) => ({id: `page ${i + 1}`, picture: "",
    xml: `<score-partwise><part>${bars.join("")}</part></score-partwise>`,
    layout: {width: 1000, height: 1000, systems: [{top: 0, bottom: 1, bars: Array.from({length: bars.length + 1}, (_, bar) => bar / bars.length)}]}}))}, settings);
  const changed: string[][] = [];
  const editing = () => new Editing(p, changes => {
    changed.push(changes.map(({id}) => id));
    p.setPages(p.piece.pages.map(page => ({...page, edits: changes.find(({id}) => id === page.id)?.edits ?? page.edits})));
  });
  const e = editing();
  e.on = true;
  return {p, e, changed, again: editing};
}
const name = (note: TimedNote | null) => note && `${note.step}${["bb", "b", "", "#", "##"][note.alter + 2]}${note.octave}`;
const shown = (p: Practice, row = "R") => p.timeline.notes.filter(note => note.row === row).map(note => `${name(note)}@${note.start / Q}+${note.length / Q}`).join(" ");
const at = ({p}: {p: Practice}) => p.step!.from / Q;

test("the picked note follows the step, in the same row if there is one", () => {
  const {p, e} = start([two("C5:1 D5,F5:1 E5:2", "C3:2 E3:2")]);
  expect(name(e.note)).toBe("C5");
  e.pick(p.step!.struck.find(note => note.row === "L")!);
  expect(name(e.note)).toBe("C3");
  p.forward();
  expect(name(e.note)).toBe("D5");  // what starts here, not what is held on
  p.forward();
  expect(name(e.note)).toBe("E3");  // the row that was picked, not the one that stood in for it
  p.back();
  e.pick(p.step!.held[0]);
  expect(name(e.note)).toBe("C3");
  e.pick(p.step!.struck[1]);
  expect(name(e.note)).toBe("F5");
  p.forward();
  expect(name(e.note)).toBe("E5");
  e.on = false;
  expect(e.note).toBeNull();
});

describe("a pitch", () => {
  test.each([[-1, 70, "Bb4"], [2, 66, "F#4"], [0, 61, "C#4"], [-3, 65, "F4"], [4, 72, "C5"]])("in a key of %s, %s is written as %s", (fifths, heard, expected) => {
    const {e} = start([measureWith(key(fifths), {notes: "A4:4"})]);
    e.setPitch(heard);
    expect(name(e.note)).toBe(expected);
  });

  test("goes by steps of the staff with the key's sign, or gets another sign", () => {
    const {e} = start([measureWith(key(-1), {notes: "A4:4"})]);
    e.stepBy(1);
    expect(name(e.note)).toBe("Bb4");
    e.setAlter(0);
    expect(name(e.note)).toBe("B4");
    e.stepBy(1);
    e.stepBy(-1);
    e.stepBy(-1);
    expect(name(e.note)).toBe("A4");
  });

  test("on the guitar is the one that sounds, also under a clef with a small 8, and keeps its string", () => {
    const clef = (octave: string) => `<clef><sign>G</sign><line>2</line>${octave}</clef>`;
    for (const [octave, written] of [["", "F#3"], ["<clef-octave-change>-1</clef-octave-change>", "F#2"]]) {
      const {p, e} = start([measureWith(clef(octave), {notes: "A3:4"})]);
      p.setInstrument("guitar");
      e.setPitch(42, 0);
      expect([name(e.note), e.note!.string]).toEqual([written, 0]);
      e.setPitch(42, 0);
      expect(p.piece.pages[0].edits).toHaveLength(1);  // nothing new
      e.setPitch(45, 0);
      expect(e.note!.string).toBe(0);  // tapped there, though the open string next to it sounds the same
      e.stepBy(1);
      expect(e.note!.string).toBeUndefined();
    }
  });

  test("of a note tied over a page break changes on both pages in one action, and one undo takes both back", () => {
    const tied = (type: string) => measure({notes: "G4:4"}).replace("<voice>", `${tie(type)}<voice>`);
    const {p, e, changed} = start([tied("start")], [tied("stop")]);
    e.setPitch(69);
    expect([shown(p), changed]).toEqual(["A4@0+8", [["page 1", "page 2"]]]);
    const [one, two] = p.piece.pages.map(page => page.edits!);
    expect(one[0].when).toBe(two[0].when);
    e.undo();
    expect([shown(p), e.canUndo]).toEqual(["G4@0+8", false]);
  });
});

test("a length counts for the chord, and not where notes are tied", () => {
  const {p, e} = start([two("C5,E5:1 D5:1")]);
  e.setLength(Q / 2);
  expect(shown(p)).toBe("C5@0+0.5 E5@0+0.5 D5@0.5+1");
  e.setLength(Q / 2);
  expect(p.piece.pages[0].edits).toHaveLength(1);
  const tied = start([measure({notes: "G4:1 G4:1"})]);
  expect([tied.e.canTie, tied.e.canSetLength]).toEqual([true, true]);
  tied.e.toggleTie();
  expect([shown(tied.p), tied.e.canSetLength, tied.e.tied]).toEqual(["G4@0+2", false, true]);
  tied.e.setLength(Q);
  tied.e.toggleTie();
  expect([shown(tied.p), tied.e.tied]).toEqual(["G4@0+1 G4@1+1", false]);
});

test("a tied note takes the next one of its pitch too, until there is none", () => {
  const {p, e} = start([measure({notes: "G4:1 G4:1 G4:1 A4:1"})]);
  expect(e.canTieOn).toBe(false);  // it isn't tied yet
  e.toggleTie();
  expect([shown(p), e.canTieOn]).toEqual(["G4@0+2 G4@2+1 A4@3+1", true]);
  e.tieOn();
  expect([shown(p), e.canTieOn]).toEqual(["G4@0+3 A4@3+1", false]);
  e.undo();
  expect(shown(p)).toBe("G4@0+2 G4@2+1 A4@3+1");
});

test("a page that joins before it doesn't change which note is picked", () => {
  const {p, e} = start([two("D5,F5,A5:4", "C3:4")]), bar = two("C5:4", "C3:4");
  const before = {id: "page 0", picture: "", xml: `<score-partwise><part>${bar}</part></score-partwise>`, layout: p.piece.pages[0].layout};
  e.pick(p.step!.struck.find(note => note.step === "A")!);
  p.setPages([before, ...p.piece.pages]);
  expect(name(e.note)).toBe("A5");
  e.stepBy(1);
  expect(p.piece.pages.map(({edits = []}) => edits.length)).toEqual([0, 1]);
  p.setPages(p.piece.pages.slice(0, 1));  // and its page can go
  e.toggleEnd();
  expect([name(e.note), e.endsHere]).toEqual(["C5", true]);
});

test("a tie joins with the next bar, and there is none without the same pitch right after", () => {
  const {p, e} = start([measure({notes: "D4:3 G4:1"}), measure({notes: "G4:4"})]);
  expect(e.canTie).toBe(false);
  p.forward();
  e.toggleTie();
  expect(shown(p)).toBe("D4@0+3 G4@3+5");
});

test("earlier and later go by sixteenths, and to where another row starts", () => {
  const {p, e} = start([two("C5:1 -:0.5 D5:1 E5:1", "C3:0.6666666666666666 D3:0.6666666666666666 E3:0.6666666666666666")]);
  p.select(p.steps.findIndex(step => step.struck.some(note => note.step === "D" && note.row === "R")));
  const seen = [at({p})];
  for (const by of [-1, -1, -1, 1, 1, 1] as const) { e.moveBy(by); seen.push(at({p})); }
  expect(seen.map(x => Number(x.toFixed(3)))).toEqual([1.5, 1.333, 1.25, 1, 1.25, 1.333, 1.5]);
  e.moveBy(-1); e.moveBy(-1); e.moveBy(-1);
  const count = p.piece.pages[0].edits!.length;
  e.moveBy(-1);  // the note before is in the way
  expect([p.piece.pages[0].edits!.length, name(e.note), e.canMoveEarlier]).toEqual([count, "D5", false]);
});

test("the hand changes for a note, or for its row in the loop", () => {
  const bar = two("C5:2 D5:2"), {p, e} = start([bar, bar, bar, bar]);
  e.setHand("L");
  expect([shown(p, "L").split(" ").filter(note => note.startsWith("C5")), e.note!.row]).toEqual([["C5@0+2"], "L"]);
  e.undo();
  p.loop = {from: 1, to: 2};
  p.select(p.steps.findIndex(step => step.bar === 1));
  e.pick(p.step!.struck.find(note => note.row === "R")!);
  e.setHand("L", true);
  expect(shown(p)).toBe("C5@0+2 D5@2+2 C5@12+2 D5@14+2");
  expect(p.timeline.notes.filter(note => note.row === "L")).toHaveLength(8);
  p.hands = "right";
  p.loop = null;
  p.select(0);
  e.setHand("L");
  expect([p.hands, e.note!.row]).toEqual(["both", "L"]);  // else it would be gone from the screen
});

describe("a new note", () => {
  test("after the picked one takes the rest that is there, and pushes the later ones by what is missing", () => {
    const rest = start([measure({notes: "C4:0.5 -:1 D4:1"})]);
    rest.e.addAfter();
    expect([shown(rest.p), name(rest.e.note), at(rest)]).toEqual(["C4@0+0.5 C4@0.5+0.5 D4@1.5+1", "C4", 0.5]);
    const full = start([measure({notes: "C4:0.5 D4:1"})]);
    full.e.addAfter();
    full.e.setPitch(64);
    expect(shown(full.p)).toBe("C4@0+0.5 E4@0.5+0.5 D4@1+1");
    full.e.addAfter();
    full.e.undo();
    full.e.undo();
    expect([shown(full.p), name(full.e.note)]).toEqual(["C4@0+0.5 C4@0.5+0.5 D4@1+1", "C4"]);
  });

  test("in the chord is two steps higher, or at the next free place", () => {
    const {p, e} = start([measureWith(key(1), {notes: "D4:1 E4:1"})]);
    e.addAbove();
    expect([shown(p), name(e.note)]).toEqual(["D4@0+1 F#4@0+1 E4@1+1", "F#4"]);
    e.pick(p.step!.struck[0]);
    e.addAbove();
    expect(name(e.note)).toBe("A4");
  });

  test("in a bar where nothing was read leaves the bar its full length", () => {
    const {p, e} = start([measure({notes: "C5:4"}), "<measure/>", measure({notes: "C5:4"})]);
    e.goTo(0, 0.5, 0.5);
    e.addAbove();
    expect(shown(p)).toBe("C5@0+4 B4@4+1 C5@8+4");
    e.addAfter();
    expect(shown(p)).toBe("C5@0+4 B4@4+1 B4@5+1 C5@8+4");
  });

  test("in a bar without notes is a quarter for the hand that is shown", () => {
    for (const [hands, expected] of [["both", "B4"], ["left", "D3"]] as const) {
      const {p, e} = start([two("C5:4"), two("-:4", "-:4"), two("C5:4")]);
      p.hands = hands;
      e.goTo(0, 0.5, 0.5);
      expect([e.emptyBar, e.note]).toEqual([1, null]);
      e.addAbove();
      expect([name(e.note), e.note!.start / Q, e.note!.length / Q, e.emptyBar, p.timeline.bars[1].length / Q]).toEqual([expected, 4, 1, null, 4]);
    }
    const {p, e} = start([two("C5:4"), two("-:4", "-:4")]);
    e.goTo(0, 0.7, 0.5);
    p.back();
    expect([e.emptyBar, name(e.note)]).toEqual([null, "C5"]);
    e.goTo(0, 0.7, 0.5);
    e.setPitch(50);  // a key tapped is enough
    expect([name(e.note), e.note!.row]).toEqual(["D3", "L"]);
  });
});

test("a deleted note leaves the place, and undoing brings it back and goes there", () => {
  const {p, e} = start([two("C5,E5:1 D5:1 E5:2")]);
  p.forward();
  e.remove();
  expect([shown(p), name(e.note), at({p})]).toEqual(["C5@0+1 E5@0+1 E5@2+2", "E5", 2]);
  p.select(0);
  e.pick(p.step!.struck.find(note => note.step === "E")!);
  e.remove();
  expect(name(e.note)).toBe("C5");
  e.undo();
  e.undo();
  expect([shown(p), name(e.note), at({p})]).toEqual(["C5@0+1 E5@0+1 D5@1+1 E5@2+2", "D5", 1]);
});

test("a grace note has a pitch and can go, but no length or time of its own", () => {
  const {p, e} = start([measure({notes: "C4:1 (B4) D4:1"})]);
  p.forward();
  e.pick(p.step!.grace[0]);
  expect([e.canSetLength, e.canMoveEarlier, e.canTie, e.canAdd]).toEqual([false, false, false, false]);
  e.moveBy(1);
  e.setPitch(72);
  expect(name(e.note)).toBe("C5");
  e.remove();
  expect(shown(p)).toBe("C4@0+1 D4@1+1");
});

describe("repeats", () => {
  const plain = measure({notes: "C4:4"}), sign = (direction: string) => `<barline><repeat direction="${direction}"/></barline></measure>`;
  const first = plain.replace("</measure>", sign("forward")), last = plain.replace("</measure>", sign("backward"));

  test("the passage of the place is known, with how often it is played", () => {
    const {p, e} = start([plain, first, last, plain, last, plain]), passages = p.timeline.bars.map((_, bar) => {
      p.select(p.steps.findIndex(step => step.bar === bar));
      return e.repeat && [e.repeat.from, e.repeat.to, e.repeat.times];
    });
    expect(passages).toEqual([null, [1, 2, 2], [1, 2, 2], [3, 4, 2], [3, 4, 2], null]);
    p.select(p.steps.findIndex(step => step.bar === 1));
    e.setTimes(4);
    expect([e.repeat!.times, p.timeline.repeated]).toEqual([4, [0, 1, 2, 1, 2, 1, 2, 1, 2, 3, 4, 3, 4, 5]]);
  });

  test("signs that differ from the scan are known, with where they stand", () => {
    const {p, e} = start([plain, last, plain]), signs = () => p.changedSigns.map(({end, times, x}) => [end, times, Number(x.toFixed(2))]);
    expect(signs()).toEqual([]);
    e.setTimes(4);
    p.select(p.steps.findIndex(step => step.bar === 2));
    e.toggleStart();
    expect(signs()).toEqual([[true, 4, 0.67], [false, 1, 0.67]]);
    e.toggleStart();
    p.select(1);
    e.toggleEnd();
    expect(signs()).toEqual([[true, 0, 0.67]]);
  });

  test("with endings there is no such number", () => {
    const ending = last.replace("<barline>", `<barline><ending number="1" type="start"/>`);
    expect(start([first, ending, plain]).e.repeat).toBeNull();
  });

  test("the signs are put and taken away", () => {
    const {p, e} = start([plain, plain, plain]);
    p.forward();
    e.toggleStart();
    e.toggleEnd();
    expect([e.startsHere, e.endsHere, p.timeline.repeated]).toEqual([true, true, [0, 1, 1, 2]]);
    e.toggleStart();
    e.toggleEnd();
    expect([e.startsHere, e.endsHere, p.timeline.repeated]).toEqual([false, false, [0, 1, 2]]);
  });
});

test("undo goes on after a reload, action by action, and a page can go back to its scan", () => {
  const {p, e, again} = start([measure({notes: "C4:1 D4:1"})], [measure({notes: "E4:1"})]);
  e.stepBy(1);
  p.select(2);
  e.stepBy(1);
  p.select(0);
  e.stepBy(1);
  const later = again();
  later.on = true;
  later.undo();
  expect(shown(p)).toBe("D4@0+1 D4@1+1 F4@2+1");
  later.undo();
  expect([shown(p), name(later.note)]).toEqual(["D4@0+1 D4@1+1 E4@2+1", "E4"]);
  expect([later.isCorrected("page 1"), later.isCorrected("page 2")]).toEqual([true, false]);
  later.reset("page 1");
  expect([shown(p), later.canUndo]).toEqual(["C4@0+1 D4@1+1 E4@2+1", false]);
});

test("a pitch beyond what can be written, and no note at all, change nothing", () => {
  const {p, e} = start([two("C5:4")]);
  e.setPitch(200);
  p.setPages([]);
  expect(e.note).toBeNull();
  e.stepBy(1); e.remove(); e.addAbove(); e.addAfter(); e.toggleTie(); e.moveBy(1); e.setHand("L"); e.toggleStart(); e.undo();
  expect(midi({step: "C", alter: 0, octave: 4})).toBe(60);
});

test("a length has a note value, dotted or in a triplet, if there is one", () => {
  expect([4, 1.5, 1 / 3, 0.125, 1.25].map(quarters => valueOf(quarters * Q))).toEqual([
    {value: 1, dotted: false, triplet: false}, {value: 4, dotted: true, triplet: false}, {value: 8, dotted: false, triplet: true},
    {value: 32, dotted: false, triplet: false}, null]);
  expect(lengthOf({value: 16, dotted: true, triplet: false})).toBe(Q * 3 / 8);
});

test("what is right can be said of a bar and of a note, and undone", () => {
  const {p, e} = start([measureWith("<time><beats>4</beats><beat-type>4</beat-type></time>", {notes: "C4:4"}), measure({notes: "D4:3"}), measure({notes: "E4:4"})]);
  const doubts = () => doubtsOf(p.timeline, () => false);
  p.forward();
  expect(doubts()).toMatchObject([{bar: 1, note: null}]);
  e.confirm(doubts()[0]);
  expect([doubts(), name(e.note)]).toEqual([[], "D4"]);
  e.confirm({bar: 1, note: e.note});
  expect(p.piece.pages[0].edits!.map(({kind}) => kind)).toEqual(["right", "right"]);
  e.undo();
  e.undo();
  expect([doubts().length, at({p})]).toEqual([1, 4]);
});

test("going to a doubt picks its note, or marks its bar if that has only rests", () => {
  const {p, e} = start([measureWith("<time><beats>4</beats><beat-type>4</beat-type></time>", {notes: "C4:4"}), measure({notes: "-:3"}), measure({notes: "E4,G4:4"}), measure({notes: "F4:4"})]);
  const [rests] = doubtsOf(p.timeline, () => false), low: Doubt = {bar: 2, note: p.timeline.notes.find(note => note.step === "E")!};
  e.goToDoubt(rests);
  expect([e.emptyBar, e.doubtOf([rests, low])]).toEqual([1, rests]);
  e.goToDoubt(low);
  expect([e.emptyBar, name(e.note), e.doubtOf([rests, low])]).toEqual([null, "E4", low]);
  p.forward();
  expect(e.doubtOf([rests, low])).toBeUndefined();
});

test("steps go along the page while correcting, also past a repeat sign, and as before afterwards", () => {
  const {p, e} = start([measure({notes: "C4:4"}), measure({notes: "D4:4"})]), next = () => { p.forward(); return p.step!.struck[0].step; };
  p.order = "repeats";
  e.toggleEnd();
  expect([next(), next()]).toEqual(["D", "D"]);
  p.select(0);
  e.on = false;
  expect([next(), p.step!.pass]).toEqual(["C", 1]);
  e.on = true;
  expect([p.step!.struck[0].step, next()]).toEqual(["C", "D"]);
});
