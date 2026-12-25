// What sounds from one place to the next: from a step to the one after it, but at most to the end of the bar. How it goes
// on is decided only there, so that loop, order and hands can change at any time and the beat stays.
import {sounding} from "../instruments/instruments.ts";
import type {Practice} from "../practice/practice.svelte.ts";
import {TICKS} from "../score/types.ts";
import {clicksOf} from "../timeline/beats.ts";
import type {Place} from "../timeline/spots.ts";
import type {Step} from "../timeline/steps.ts";
import type {TimedNote} from "../timeline/timeline.ts";

export type Playable = Pick<Practice, "timeline" | "steps" | "order" | "loop" | "tempo" | "pedalSpans" | "instrument">;
export interface Sound { at: number; until: number; midi: number }  // seconds from the start of the plan
export interface Plan {
  step: number | null;  // the index of the step it begins with; null in a gap, where only the beat goes on
  notes: Sound[];
  clicks: {at: number; first: boolean}[];
  seconds: number;
  end: Place;
  next: Place | null;  // where it goes on if nothing is changed until then
}

export const GRACE = 0.08;  // seconds for each grace note
const STRING = 0.02;  // seconds from one string of a chord to the next

/** Grace notes sound at the end of what comes before their step. With `first` nothing did, so the plan begins with its own. */
export function planFrom(p: Playable, place: Place, first = false): Plan {
  const step = stepAt(p, place), next = p.steps.find(s => sameBar(s, place) && s.from > place.from);
  const end = {...place, from: next?.from ?? barEnd(p, place.bar)};
  const lead = step && first ? graceCount(step) * GRACE : 0, seconds = lead + duration(p, end.from - place.from);

  const clicks = clicksOf(p.timeline.bars).filter(click => click.at >= place.from && click.at < end.from)
    .map(click => ({at: lead + duration(p, click.at - place.from), first: click.first}));
  const notes = step ? mainNotes(p, step, lead, true) : [];
  if (step && first) notes.unshift(...graceNotes(p, step, lead, GRACE, true));
  const ahead = onward(p, end), following = ahead && stepAt(p, ahead);
  if (following) notes.push(...graceNotes(p, following, seconds, Math.min(GRACE, (seconds - lead) / (graceCount(following) + 1)), true));
  return {step: step ? p.steps.indexOf(step) : null, notes, clicks, seconds, end, next: ahead};
}

/** All that sounds from a place until another one, or until the piece ends or a page is missing. At `until` itself only what leads there: if that is where it begins, it goes around the loop.
 * A loop has no end of its own, so without `until` nothing of it is planned. */
export function soundsUntil(p: Playable, from: Place, until: Place | null): Sound[] {
  const sounds: Sound[] = [];
  if (p.loop && !until) return sounds;
  let seconds = 0, first = true;
  for (let place: Place | null = from; place; first = false) {
    const ahead = until && sameBar(place, until) ? until.from - place.from : NaN;  // ticks
    if (!first && ahead === 0) break;
    const plan = planFrom(p, place), isIn = ahead > 0 && ahead < plan.end.from - place.from, end = isIn ? duration(p, ahead) : Infinity;
    sounds.push(...plan.notes.filter(({at}) => at < end).map(note => ({...note, at: seconds + note.at, until: seconds + note.until})));
    if (isIn) break;
    seconds += plan.seconds;
    place = onward(p, plan.end);
  }
  return sounds;
}

/** One step struck by hand: with its grace notes, without the pedal. */
export function strikeStep(p: Playable, index: number): Sound[] {
  const step = p.steps[index], lead = graceCount(step) * GRACE;
  return [...graceNotes(p, step, lead, GRACE, false), ...mainNotes(p, step, lead, false)];
}

/** Seconds from a place to where the playing order leaves the printed one, or to the end. */
export const untilJump = (p: Playable, place: Place) => duration(p, nextJump(p, place) - place.from);

const duration = (p: Playable, ticks: number) => ticks / TICKS * 60 / p.tempo;

function mainNotes(p: Playable, step: Step, at: number, pedal: boolean): Sound[] {
  const delays = strum(p, step);
  return step.struck.filter(note => !note.muted).map(note => ({at: at + (delays.get(note) ?? 0),
    until: at + duration(p, soundEnd(p, step, note, note.end, pedal) - step.from), midi: sounding(note, p.instrument)}));
}

/** How many seconds later than the step each note of a strummed chord sounds, those of each guitar by themselves: from the low string to the high one on the beat, back up
 * between the beats. The last string comes within the first third of the shortest note. */
export function strum(p: Playable, step: Step): Map<TimedNote, number> {
  if (!p.instrument.strum) return new Map();
  const isPlayed = (note: TimedNote) => !note.row.startsWith("V") || note.lowered || note.string !== undefined;
  return new Map([...Map.groupBy(step.struck.filter(note => isPlayed(note) && !note.muted), note => note.row.startsWith("V") ? note.row : "").values()].flatMap(chord => [...strumOf(p, step, chord)]));
}

function strumOf(p: Playable, step: Step, chord: TimedNote[]): Map<TimedNote, number> {
  const pitch = (note: TimedNote) => sounding(note, p.instrument);
  const strings = [...new Set(chord.map(pitch))].sort((a, b) => a - b);
  if (!clicksOf([p.timeline.bars[step.bar]]).some(click => click.at === step.from)) strings.reverse();
  const shortest = duration(p, Math.min(...chord.map(note => note.end - step.from)));
  const each = Math.min(STRING, shortest / 3 / Math.max(1, strings.length - 1));
  return new Map(chord.map(note => [note, strings.indexOf(pitch(note)) * each]));
}

/** One after the other up to the main note at `main`; those of different rows at the same time. */
function graceNotes(p: Playable, step: Step, main: number, each: number, pedal: boolean): Sound[] {
  return [...byRow(step.grace).values()].flatMap(notes => notes.map((note, i) => {
    const at = main - (notes.length - i) * each;
    const ringing = soundEnd(p, step, note, step.from, pedal) - step.from;
    return {at, until: ringing > 0 ? main + duration(p, ringing) : at + each, midi: sounding(note, p.instrument)};
  }));
}

export const byRow = (notes: TimedNote[]) => Map.groupBy(notes, note => note.row);
export const graceCount = (step: Step) => Math.max(0, ...[...byRow(step.grace).values()].map(notes => notes.length));

/** When a note whose key goes up at `keyUp` ends: the pedal holds a piano note on, and nothing sounds beyond a jump. */
export function soundEnd(p: Playable, step: Step, note: TimedNote, keyUp: number, pedal: boolean) {
  const span = pedal && !note.row.startsWith("V") && p.pedalSpans.find(([down, up]) => down < keyUp && keyUp < up);
  return Math.min(span ? span[1] : keyUp, nextJump(p, step));
}

type Visit = Pick<Step, "bar" | "pass">;

const sameBar = (a: Visit, b: Visit) => a.bar === b.bar && a.pass === b.pass;
const stepAt = (p: Playable, place: Place) => p.steps.find(step => sameBar(step, place) && step.from === place.from);

/** The bars in playing order; pass: how often the bar came before. */
export function visitsOf({timeline, order, loop}: Playable): Visit[] {
  if (loop) return Array.from({length: loop.to - loop.from + 1}, (_, i) => ({bar: loop.from + i, pass: 0}));
  const passes = timeline.bars.map(() => 0);
  return (order === "repeats" ? timeline.repeated : [...passes.keys()]).map(bar => ({bar, pass: passes[bar]++}));
}

/** -1 outside the loop. */
function visitOf(visits: Visit[], place: Visit) {
  const exact = visits.findIndex(visit => sameBar(visit, place));
  return exact >= 0 ? exact : visits.findIndex(visit => visit.bar === place.bar);
}

function barEnd({timeline}: Playable, bar: number) {
  const {start, length} = timeline.bars[bar];
  return start + length;
}

/** The end of the last bar before the playing order leaves the printed one, or comes to a missing page. */
export function nextJump(p: Playable, step: Place) {
  const visits = visitsOf(p);
  let {bar} = step;
  for (let i = visitOf(visits, step) + 1; i > 0 && visits[i]?.bar === bar + 1 && !p.timeline.bars[bar].gap; i++) bar++;
  return barEnd(p, bar);
}

/** The place itself, or at the end of its bar or outside the loop the start of the bar that follows. null at the end and before a missing page, to which rests lead too. */
export function onward(p: Playable, place: Place): Place | null {
  const {steps, loop, timeline: {bars}} = p, visits = visitsOf(p), here = visitOf(visits, place);
  if (here >= 0 && place.from < barEnd(p, place.bar)) return {...visits[here], from: place.from};
  const next = visits[here + 1] ?? (loop ? visits[0] : undefined);
  if (!next || bars[place.bar].gap && next.bar === place.bar + 1) return null;
  const from = bars[next.bar].start, left = loop ? visits : visits.slice(here + 1);
  const more = left.some(visit => steps.some(step => sameBar(step, visit)));
  const tiedOver = !loop && next.bar === place.bar + 1 && steps.some(step => step.struck.some(n => n.start < from && n.end > from));
  const toGap = !loop && left.some(visit => bars[visit.bar].gap);
  return more || tiedOver || toGap ? {...next, from} : null;
}
