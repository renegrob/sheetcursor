// What sounds during one step, and which step follows. Bars are followed in playing order, so that rests, repeats and
// loops keep the beat. Musical times are as printed; a jump is where the playing order leaves the printed one.
import type {Practice} from "../practice/practice.svelte.ts";
import {midi} from "../score/read.ts";
import {TICKS} from "../score/types.ts";
import {clicksOf} from "../timeline/beats.ts";
import type {Step} from "../timeline/steps.ts";
import type {TimedNote} from "../timeline/timeline.ts";

export type Playable = Pick<Practice, "timeline" | "steps" | "order" | "loop" | "tempo" | "pedalSpans">;
export interface Sound { at: number; until: number; midi: number }  // seconds from the start of the step
export interface Plan {
  notes: Sound[];
  clicks: {at: number; first: boolean}[];
  seconds: number;  // until the next step sounds
  next: number | null;  // the index of the step that follows; null at the end
}

const GRACE = 0.08;  // seconds for each grace note

/** Grace notes sound at the end of the step before. With `first` there was none, so the step begins with its own. */
export function planStep(p: Playable, index: number, first = false): Plan {
  return planFrom(p, p.steps[index], first);
}

/** The same from a place that may not be a step any more, because the hands changed: then only the beat goes on. */
export function planFrom(p: Playable, place: Step, first = false): Plan {
  const {stretches, next} = wayOn(p, place);
  const step = p.steps.includes(place) ? place : undefined;
  const lead = step && first ? graceCount(step) * GRACE : 0;

  let seconds = lead;
  const clicks: Plan["clicks"] = [], all = clicksOf(p.timeline.bars);
  for (const [from, to] of stretches) {
    for (const {at, first} of all) if (at >= from && at < to) clicks.push({at: seconds + duration(p, at - from), first});
    seconds += duration(p, to - from);
  }

  const notes = step ? [...(first ? graceNotes(p, step, lead, GRACE, true) : []), ...mainNotes(p, step, lead, true)] : [];
  if (next !== null) {
    const following = p.steps[next];
    notes.push(...graceNotes(p, following, seconds, Math.min(GRACE, (seconds - lead) / (graceCount(following) + 1)), true));
  }
  return {notes, clicks, seconds, next};
}

/** One step struck by hand: with its grace notes, without the pedal. */
export function strikeStep(p: Playable, index: number): Sound[] {
  const step = p.steps[index], lead = graceCount(step) * GRACE;
  return [...graceNotes(p, step, lead, GRACE, false), ...mainNotes(p, step, lead, false)];
}

const duration = (p: Playable, ticks: number) => ticks / TICKS * 60 / p.tempo;

function mainNotes(p: Playable, step: Step, at: number, pedal: boolean): Sound[] {
  return step.struck.map(note => ({at, until: at + duration(p, soundEnd(p, step, note, note.end, pedal) - step.from), midi: midi(note)}));
}

/** One after the other up to the main note at `main`; those of different rows at the same time. */
function graceNotes(p: Playable, step: Step, main: number, each: number, pedal: boolean): Sound[] {
  return [...byRow(step.grace).values()].flatMap(notes => notes.map((note, i) => {
    const at = main - (notes.length - i) * each;
    const ringing = soundEnd(p, step, note, step.from, pedal) - step.from;
    return {at, until: ringing > 0 ? main + duration(p, ringing) : at + each, midi: midi(note)};
  }));
}

const byRow = (notes: TimedNote[]) => Map.groupBy(notes, note => note.row);
const graceCount = (step: Step) => Math.max(0, ...[...byRow(step.grace).values()].map(notes => notes.length));

/** When a note whose key goes up at `keyUp` ends: the pedal holds a piano note on, and nothing sounds beyond a jump. */
function soundEnd(p: Playable, step: Step, note: TimedNote, keyUp: number, pedal: boolean) {
  const span = pedal && !note.row.startsWith("V") && p.pedalSpans.find(([down, up]) => down < keyUp && keyUp < up);
  return Math.min(span ? span[1] : keyUp, nextJump(p, step));
}

interface Visit { bar: number; pass: number }

/** The bars in playing order; pass: how often the bar came before. */
function visitsOf({timeline, order, loop}: Playable): Visit[] {
  if (loop) return Array.from({length: loop.to - loop.from + 1}, (_, i) => ({bar: loop.from + i, pass: 0}));
  const passes = timeline.bars.map(() => 0);
  return (order === "repeats" ? timeline.repeated : [...passes.keys()]).map(bar => ({bar, pass: passes[bar]++}));
}

/** -1 outside the loop. */
function visitOf(visits: Visit[], {bar, pass}: Step) {
  const exact = visits.findIndex(visit => visit.bar === bar && visit.pass === pass);
  return exact >= 0 ? exact : visits.findIndex(visit => visit.bar === bar);
}

function barEnd({timeline}: Playable, bar: number) {
  const {start, length} = timeline.bars[bar];
  return start + length;
}

/** The end of the last bar before the playing order leaves the printed one. */
function nextJump(p: Playable, step: Step) {
  const visits = visitsOf(p);
  let {bar} = step;
  for (let i = visitOf(visits, step) + 1; i > 0 && visits[i]?.bar === bar + 1; i++) bar++;
  return barEnd(p, bar);
}

/** The stretches of printed time from a place to the step that follows. */
function wayOn(p: Playable, place: Step): {stretches: [number, number][]; next: number | null} {
  const {steps, loop, timeline: {bars}} = p, visits = visitsOf(p), here = visitOf(visits, place);
  const stretches: [number, number][] = [];
  let from = place.from, visit: Visit = visits[here] ?? place;
  for (let i = 1; i <= visits.length + 1; i++) {
    const {bar, pass} = visit;
    const next = steps.findIndex(step => step.bar === bar && step.pass === pass && (i > 1 || step.from > from));
    if (next >= 0) return {stretches: [...stretches, [from, steps[next].from]], next};
    stretches.push([from, barEnd(p, bar)]);
    if (!loop && here + i >= visits.length) break;
    visit = visits[(here + i) % visits.length];
    from = bars[visit.bar].start;
  }
  // The end: the bar is played out, and those into which a note is tied.
  const until = Math.min(Math.max(...[...place.struck, ...place.held].map(note => note.end)), nextJump(p, place));
  return {stretches: stretches.filter(([from], i) => i === 0 || (from > place.from && from < until)), next: null};
}
