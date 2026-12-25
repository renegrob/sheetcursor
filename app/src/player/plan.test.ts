import {describe, expect, test} from "vitest";
import {bar, note, page} from "../../tests/pieces.ts";
import {INSTRUMENTS} from "../instruments/instruments.ts";
import {TICKS, type Bar, type Note, type Row} from "../score/types.ts";
import {stepsOf, type Order} from "../timeline/steps.ts";
import {joinPages} from "../timeline/timeline.ts";
import {onward, planFrom, soundsUntil, strikeStep, type Plan, type Playable} from "./plan.ts";
import type {Place} from "../timeline/spots.ts";

const C4 = 60, D4 = 62, E4 = 64, G4 = 67;

interface Options { order?: Order; loop?: Playable["loop"]; tempo?: number; rows?: Row[]; pedal?: [number, number][] }

/** Without `tempo` a quarter lasts a second. `pedal` is in quarters. */
function piece(bars: Bar[], notes: Note[], {order = "printed", loop = null, tempo = 60, rows = ["R", "L", "V1"], pedal = []}: Options = {}): Playable {
  const timeline = joinPages([page(bars, notes)]);
  return {timeline, order, loop, tempo, steps: stepsOf(timeline, loop ? "printed" : order, rows),
    pedalSpans: pedal.map(([from, to]) => [from * TICKS, to * TICKS]), instrument: INSTRUMENTS.piano};
}

/** All that is planned from a step to the next one; next: its index, null at the end. */
function planStep(p: Playable, index: number, first = false) {
  const whole = {notes: [] as Plan["notes"], clicks: [] as Plan["clicks"], seconds: 0};
  let place: Place = p.steps[index];
  for (let start = true; ; start = false) {
    const plan = planFrom(p, place, start && first);
    if (!start && plan.step !== null) return {...whole, next: plan.step};
    whole.notes.push(...plan.notes.map(n => ({...n, at: whole.seconds + n.at, until: whole.seconds + n.until})));
    whole.clicks.push(...plan.clicks.map(c => ({...c, at: whole.seconds + c.at})));
    whole.seconds += plan.seconds;
    if (!plan.next) return {...whole, next: null};
    place = plan.next;
  }
}

const near = (value: number) => Number(value.toFixed(6));
/** [pitch, from, until] of each note. */
const notes = (sounds: ReturnType<typeof strikeStep>) => sounds.map(s => [s.midi, near(s.at), near(s.until)]);
const plan = (p: Playable, index: number, first?: boolean) => {
  const {clicks, seconds, next, ...rest} = planStep(p, index, first);
  return {notes: notes(rest.notes), clicks: clicks.map(c => near(c.at)), seconds: near(seconds), next};
};
const grace = (in_: number, at: number, pitch: string) => note(in_, at, 0, pitch, "R", {graceTo: at * TICKS});

test("the tempo counts quarter notes per minute", () => {
  const notes = [note(0, 0, 1), note(0, 1, 3, "D4")];
  expect(plan(piece([bar()], notes), 0)).toEqual({notes: [[C4, 0, 1]], clicks: [0], seconds: 1, next: 1});
  expect(plan(piece([bar()], notes, {tempo: 120}), 0)).toEqual({notes: [[C4, 0, 0.5]], clicks: [0], seconds: 0.5, next: 1});
});

test("the clicks go on through long rests, higher at each bar", () => {
  const p = piece([bar(), bar(), bar()], [note(0, 1, 1), note(2, 1, 1)]);
  const {clicks, seconds, next} = planStep(p, 0);
  expect(clicks).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map(at => ({at, first: at === 3 || at === 7})));
  expect([seconds, next]).toEqual([8, 1]);
});

describe("the last step", () => {
  test("ends with its bar", () => {
    expect(plan(piece([bar(), bar()], [note(0, 1, 1)]), 0)).toEqual({notes: [[C4, 0, 1]], clicks: [0, 1, 2], seconds: 3, next: null});
  });

  test("lasts until a note tied over the bar line ends, bar and all", () => {
    const p = piece([bar(), bar(), bar()], [note(0, 2, 2, "C4", "R", {tieStart: true}), note(1, 0, 1, "C4", "R", {tieStop: true})]);
    expect(plan(p, 0)).toMatchObject({notes: [[C4, 0, 3]], seconds: 6, next: null});
  });
});

describe("a loop", () => {
  const notes = [note(0, 0, 4), note(1, 1, 1, "D4"), note(2, 2, 1, "E4"), note(3, 0, 4, "G4")];
  const bars = [bar(), bar(), bar(), bar()];

  test("goes back through the rest of its last bar and the silent beginning of its first", () => {
    expect(plan(piece(bars, notes, {loop: {from: 1, to: 2}}), 2))
      .toEqual({notes: [[E4, 0, 1]], clicks: [0, 1, 2], seconds: 3, next: 1});
  });

  test("counts bars without a step too, also with one step in all", () => {
    expect(plan(piece([bar(), bar()], [note(0, 1, 1)], {loop: {from: 0, to: 1}}), 0)).toMatchObject({seconds: 8, next: 0});
  });

  test("is entered at its start from a place outside", () => {
    const p = piece(bars, notes, {loop: {from: 1, to: 2}});
    expect(onward(p, p.steps[3])).toEqual({bar: 1, pass: 0, from: 4 * TICKS});
  });

  test("without a step inside has nothing to play", () => {
    const p = piece([bar(), bar()], [note(0, 0, 1)], {loop: {from: 1, to: 1}});
    expect(onward(p, p.steps[0])).toBeNull();
  });
});

describe("with the pedal", () => {
  test("a piano note rings until the pedal goes up, a voice note doesn't", () => {
    const p = piece([bar()], [note(0, 0, 1), note(0, 0, 1, "G4", "V1"), note(0, 1, 3, "D4")], {pedal: [[0, 3]]});
    expect(plan(p, 0).notes).toEqual([[C4, 0, 3], [G4, 0, 1]]);
    expect(plan(p, 1).notes).toEqual([[D4, 0, 3]]);  // the key is held for longer
  });

  test("a note that ends as the pedal changes ends there", () => {
    const p = piece([bar()], [note(0, 0, 2), note(0, 2, 2, "D4")], {pedal: [[0, 2], [2, 4]]});
    expect(plan(p, 0).notes).toEqual([[C4, 0, 2]]);
  });
});

describe("with repeats", () => {
  // |: C - D - :| E   with the pedal down from D into the last bar
  const p = piece([bar(4, {repeatEnd: 2}), bar()], [note(0, 0, 1), note(0, 2, 1, "D4"), note(1, 1, 1, "E4")],
    {order: "repeats", pedal: [[2, 6]]});

  test("the pedal goes up at the jump back, and stays down where the music goes on", () => {
    expect(plan(p, 1)).toEqual({notes: [[D4, 0, 2]], clicks: [0, 1], seconds: 2, next: 2});
    expect(plan(p, 3)).toEqual({notes: [[D4, 0, 4]], clicks: [0, 1, 2], seconds: 3, next: 4});
  });

  test("a gap goes through the bars in playing order", () => {
    // |: C | rest, ending 1 :| rest, ending 2, 3 quarters | D
    const p = piece([bar(), bar(4, {endings: [1], repeatEnd: 2}), bar(3, {endings: [2]}), bar()], [note(0, 0, 4), note(3, 0, 4, "D4")],
      {order: "repeats"});
    expect([0, 1].map(i => planStep(p, i).seconds)).toEqual([8, 7]);
  });
});

describe("grace notes", () => {
  const p = piece([bar()], [note(0, 0, 1), grace(0, 1, "D4"), grace(0, 1, "E4"), note(0, 1, 3, "G4")]);

  test("come just before their main note, in the time of the step before", () => {
    expect(plan(p, 0)).toMatchObject({notes: [[C4, 0, 1], [D4, 0.84, 0.92], [E4, 0.92, 1]], seconds: 1});
    expect(plan(p, 1).notes).toEqual([[G4, 0, 3]]);
  });

  test("push the main note and the clicks back where playing starts, or a step is struck by hand", () => {
    expect(plan(p, 1, true)).toEqual({notes: [[D4, 0, 0.08], [E4, 0.08, 0.16], [G4, 0.16, 3.16]],
      clicks: [0.16, 1.16, 2.16], seconds: 3.16, next: null});
    expect(notes(strikeStep(p, 1))).toEqual([[D4, 0, 0.08], [E4, 0.08, 0.16], [G4, 0.16, 3.16]]);
  });

  test("are shorter where there is no room", () => {
    const quick = piece([bar()], [note(0, 0, 0.125), grace(0, 0.125, "D4"), note(0, 0.125, 1, "G4")]);
    expect(plan(quick, 0).notes).toEqual([[C4, 0, 0.125], [D4, 0.0625, 0.125]]);
  });

  test("of both hands sound together, and ring with the pedal", () => {
    const both = piece([bar()], [note(0, 0, 1), grace(0, 1, "D4"), note(0, 1, 0, "E4", "L", {graceTo: TICKS}), note(0, 1, 3, "G4")],
      {pedal: [[0, 2]]});
    expect(plan(both, 0).notes).toEqual([[C4, 0, 2], [D4, 0.92, 2], [E4, 0.92, 2]]);
  });
});

test("striking by hand has no pedal and leaves out the next step's grace notes", () => {
  const p = piece([bar()], [note(0, 0, 1), grace(0, 1, "D4"), note(0, 1, 3, "G4")], {pedal: [[0, 4]]});
  expect(notes(strikeStep(p, 0))).toEqual([[C4, 0, 1]]);
});

test("a guitar sounds an octave lower than written, also its grace notes, and the voice as written", () => {
  const p = {...piece([bar()], [note(0, 0, 0, "D4", "R", {graceTo: 0}), note(0, 0, 1), note(0, 0, 1, "G4", "V1")]), instrument: INSTRUMENTS.guitar};
  expect(strikeStep(p, 0).map(sound => sound.midi)).toEqual([D4 - 12, C4 - 12, G4]);
});

describe("a chord on the guitar is strummed", () => {
  const chord = (at: number, length: number, row: Row = "R") => ["C4", "G4", "E4"].map(pitch => note(0, at, length, pitch, row));
  const strike = (notes: Note[], index = 0) => strikeStep({...piece([bar()], notes), instrument: INSTRUMENTS.guitar}, index).map(({midi, at, until}) => [midi, near(at), near(until)]);

  test("from the low string to the high one on the beat, and back up after it", () => {
    const notes = [...chord(0, 1.5), ...chord(1.5, 1)];
    expect(strike(notes)).toEqual([[C4 - 12, 0, 1.5], [G4 - 12, 0.04, 1.5], [E4 - 12, 0.02, 1.5]]);
    expect(strike(notes, 1)).toEqual([[C4 - 12, 0.04, 1], [G4 - 12, 0, 1], [E4 - 12, 0.02, 1]]);
  });

  test("faster where the chord is short, so that every string is heard", () => {
    expect(strike(chord(0, 0.06)).map(([, at]) => at)).toEqual([0, 0.02, 0.01]);
  });

  test("another line for a guitar is strummed by itself", () => {
    const other = [note(0, 0, 1, "E3", "V1", {string: 0}), note(0, 0, 1, "B3", "V1", {string: 1})];
    expect(strike([note(0, 0, 1, "C4"), ...other]).map(([, at]) => at).sort()).toEqual([0, 0, 0.02]);
  });

  test("a note that is there twice is one string, and a voice isn't strummed", () => {
    expect(strike([note(0, 0, 1), note(0, 0, 1), note(0, 0, 1, "G4"), note(0, 0, 1, "G4", "V1")]).map(([, at]) => at)).toEqual([0, 0, 0.02, 0]);
  });
});

describe("what the app plays beside the user", () => {
  const both = [note(0, 0, 1, "C4", "L"), note(0, 1, 3, "D4", "L"), grace(0, 3, "E4"), note(0, 3, 1, "G4"), note(1, 0, 4, "E4", "L")];
  const until = (p: Playable, from: number, to: number | null) =>
    notes(soundsUntil(p, {bar: 0, pass: 0, from: from * TICKS}, to === null ? null : {bar: Math.floor(to / 4), pass: 0, from: to * TICKS}));

  test("comes at its time, and nothing of it from the next step of the user on", () => {
    const p = piece([bar(), bar()], both);
    expect(until(p, 0, 1)).toEqual([[C4, 0, 1]]);
    expect(until(p, 0, 3)).toEqual([[C4, 0, 1], [D4, 1, 4], [E4, 2.92, 3]]);  // the grace note leads to it
    expect(until(p, 2, 3)).toEqual([[E4, 0.92, 1]]);
    expect(until(p, 3, null)).toEqual([[G4, 0, 1], [E4, 1, 5]]);
    expect(until(piece([bar(), bar()], both, {tempo: 120}), 0, 2)).toEqual([[C4, 0, 0.5], [D4, 0.5, 2]]);
  });

  test("goes once around a loop of a single step", () => {
    expect(until(piece([bar(), bar()], both, {loop: {from: 0, to: 0}, rows: ["L"]}), 0, 0)).toEqual([[C4, 0, 1], [D4, 1, 4]]);
  });

  test("is nothing in a loop without an end to go to", () => {
    expect(until(piece([bar(), bar()], both, {loop: {from: 0, to: 0}, rows: ["L"]}), 4, null)).toEqual([]);
  });
});
