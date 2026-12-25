// Writes the notes that the app plays as a standard MIDI file, in the order that it plays them: a first track with the tempo
// and the time signatures, then one for each voice, and for each hand or the instrument.
import {INSTRUMENTS, sounding, SOUNDS} from "../instruments/instruments.ts";
import {byRow, GRACE, graceCount, nextJump, soundEnd, strum, visitsOf, type Playable} from "../player/plan.ts";
import {TICKS, type Meter, type Row} from "../score/types.ts";
import {beatTicks} from "../timeline/beats.ts";
import {stepsOf, type Order} from "../timeline/steps.ts";
import type {TimedBar, Timeline} from "../timeline/timeline.ts";
import type {About} from "./musicxml.ts";
import {voiceName, voicesAndHands} from "./rows.ts";

const RESOLUTION = 480;  // per quarter note: whole numbers down to triplets of 128ths, and the most common one
const LOUDNESS = 80;

type Event = [time: number, ...bytes: number[]];
interface Struck { from: number; to: number; key: number }
interface PlayedBar { bar: TimedBar; at: number; until: number }  // at: in the playing order; until: when that leaves the printed one, as printed

const scaled = (ticks: number) => Math.round(ticks * RESOLUTION / TICKS);

/** `pedal`: from when to when it is down as printed, one after the other. It doesn't hold the voices. */
export function midiFile({title, tempo, instrument = INSTRUMENTS.piano, sound = instrument.sounds[0]}: About, t: Timeline, pedal: [number, number][], order: Order): Uint8Array<ArrayBuffer> {
  const {voices, hands} = voicesAndHands(t);
  const steps = stepsOf(t, order, [...voices, ...hands]), playable: Playable = {timeline: t, steps, order, loop: null, tempo, pedalSpans: [], instrument};
  const bars = playedBars(playable), struck = struckIn(playable), spans = spansIn(bars, pedal);
  const played = instrument.hands ? hands.map(row => ({rows: [row], name: row === "R" ? "Right hand" : "Left hand"})) : hands.length ? [{rows: hands, name: instrument.row}] : [];
  const parts = [...voices.map((row, i) => ({rows: [row], name: voiceName(voices, i), pedal: [] as [number, number][], program: 0})),
    ...played.map(part => ({...part, pedal: spans, program: SOUNDS[sound].program}))];
  const head = track(title, [[0, 0xff, 0x51, 3, ...bigEndian(Math.round(6e7 / tempo), 3)], ...timeSignatures(bars)]);
  const tracks = parts.map(({rows, name, pedal, program}, i) => {
    const channel = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15][i % 15];  // 9 is for drums
    return track(name, [[0, 0xc0 | channel, program], ...eventsOf(oneAtATime(rows.flatMap(row => struck.get(row) ?? [])), pedal, channel)]);
  });
  return Uint8Array.from([...ascii("MThd"), ...bigEndian(6, 4), ...bigEndian(1, 2), ...bigEndian(tracks.length + 1, 2), ...bigEndian(RESOLUTION, 2),
    ...head, ...tracks.flat()]);
}

function playedBars(p: Playable): PlayedBar[] {
  let at = 0;
  return visitsOf(p).map(visit => {
    const bar = p.timeline.bars[visit.bar], played = {bar, at, until: nextJump(p, {...visit, from: bar.start})};
    at += bar.length;
    return played;
  });
}

/** The pedal in the playing order: it is let go at a jump, and pressed again if the music goes on within a span. */
function spansIn(bars: PlayedBar[], pedal: [number, number][]): [number, number][] {
  const starts = bars.filter((_, i) => !i || bars[i - 1].until === bars[i - 1].bar.start + bars[i - 1].bar.length);
  return starts.flatMap(({bar, at, until}) => pedal
    .map(([from, to]): [number, number] => [Math.max(from, bar.start), Math.min(to, until)]).filter(([from, to]) => to > from)
    .map(([from, to]): [number, number] => [from - bar.start + at, to - bar.start + at]));
}

/** Where something changes. A bar that is shorter or longer than its time signature says gets its own, or later bar lines would be off. */
function timeSignatures(bars: PlayedBar[]): Event[] {
  let last = "";
  return bars.flatMap(({bar, at}): Event[] => {
    const meter = countedOut(bar), {beats, beatType} = meter, now = `${beats}/${beatType}`;
    if (now === last) return [];
    last = now;
    return [[scaled(at), 0xff, 0x58, 4, beats, Math.log2(beatType), Math.max(1, Math.round(24 * beatTicks(meter) / TICKS)), 8]];
  });
}

function countedOut({length, meter}: TimedBar): Meter {
  if (length === meter.beats * 4 * TICKS / meter.beatType) return meter;
  const beatType = [4, 8, 16, 32, 64].find(type => type >= meter.beatType && length % (4 * TICKS / type) === 0);
  const beats = beatType ? length * beatType / (4 * TICKS) : 0;
  return beatType && beats < 256 ? {beats, beatType} : meter;
}

/** What is struck in each row. Grace notes take their time from what comes before; at the very start all rows wait for them. */
function struckIn(p: Playable): Map<Row, Struck[]> {
  const all = new Map<Row, Struck[]>();
  const add = (row: Row, from: number, to: number, key: number) => {
    const note = {from: scaled(from), to: Math.max(scaled(to), scaled(from) + 1), key};
    if (!all.has(row)) all.set(row, []);
    all.get(row)!.push(note);
  };
  p.steps.forEach((step, i) => {
    const {at, struck} = step, count = graceCount(step);
    const room = at ? at - (p.steps[i - 1]?.at ?? 0) : Math.min(p.steps[1]?.at ?? Infinity, ...struck.map(note => note.length));
    const each = Math.min(GRACE * p.tempo / 60 * TICKS, room / (count + 1)), main = at || count * each;
    for (const [row, notes] of byRow(step.grace)) {
      notes.forEach((note, i) => add(row, main - (notes.length - i) * each, main - (notes.length - i - 1) * each, sounding(note, p.instrument)));
    }
    const delays = strum(p, step);
    for (const note of struck) if (!note.muted) add(note.row, main + (delays.get(note) ?? 0) * p.tempo / 60 * TICKS, at + soundEnd(p, step, note, note.end, false) - step.from, sounding(note, p.instrument));
  });
  return all;
}

/** Each key only once at a time: one that is still down is let go first. */
function oneAtATime(notes: Struck[]): Struck[] {
  const down = new Map<number, Struck>();
  return notes.sort((a, b) => a.from - b.from).filter(note => {
    const before = down.get(note.key);
    if (before?.from === note.from) {
      before.to = Math.max(before.to, note.to);
      return false;
    }
    if (before) before.to = Math.min(before.to, note.from);
    down.set(note.key, note);
    return true;
  });
}

/** At the same time keys are let go first, then the pedal, and then both are pressed. */
function eventsOf(struck: Struck[], pedal: [number, number][], channel: number): Event[] {
  const events = [
    ...struck.map(({to, key}): Event => [to, 0x80 | channel, key, 0]),
    ...pedal.map(span => span.map(scaled)).filter(([from, to]) => to > from).flatMap(([from, to]): Event[] => [[from, 0xb0 | channel, 64, 127], [to, 0xb0 | channel, 64, 0]])
      .sort((a, b) => a[3] - b[3]),
    ...struck.map(({from, key}): Event => [from, 0x90 | channel, key, LOUDNESS]),
  ];
  return events.sort((a, b) => a[0] - b[0]);  // keeps this order of what is at the same time
}

function track(name: string, events: Event[]): number[] {
  const text = [...new TextEncoder().encode(name)], bytes = [0, 0xff, 3, ...variable(text.length), ...text];
  let now = 0;
  for (const [time, ...message] of events) {
    bytes.push(...variable(time - now), ...message);
    now = time;
  }
  bytes.push(0, 0xff, 0x2f, 0);
  return [...ascii("MTrk"), ...bigEndian(bytes.length, 4), ...bytes];
}

const ascii = (text: string) => [...text].map(char => char.charCodeAt(0));
const bigEndian = (value: number, bytes: number) => Array.from({length: bytes}, (_, i) => value >>> 8 * (bytes - 1 - i) & 255);

/** Seven bits to a byte; all but the last have the eighth bit set. */
function variable(value: number): number[] {
  const bytes = [value & 127];
  while (value >>= 7) bytes.unshift(value & 127 | 128);
  return bytes;
}
