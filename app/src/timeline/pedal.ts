// The sustain pedal: from when to when it is down. Where one span ends as the next begins, the pedal changes.
// The scanner doesn't read pedal marks, so without them this goes by the notes of the hands.
import {midi} from "../score/read.ts";
import {TICKS} from "../score/types.ts";
import type {Timeline, TimedNote} from "./timeline.ts";

/** "harmony": when the chord changes; "bar": at every bar; "bass": at every bar and new bass note. */
export type PedalRule = "sheet" | "harmony" | "bar" | "bass";

export const defaultRule = (t: Timeline): PedalRule => t.pedal ? "sheet" : "harmony";

export function pedalSpans(t: Timeline, rule: PedalRule): [number, number][] {
  if (rule === "sheet" && t.pedal) return t.pedal;
  const piano = t.notes.filter(n => !n.row.startsWith("V"));
  const starts = t.bars.map(b => b.start), end = t.bars.reduce((sum, b) => sum + b.length, 0);
  const changes = rule === "bar" ? starts : rule === "bass" ? byBass(piano, starts) : byHarmony(piano, starts, end);
  return changes.map((from, i) => [from, changes[i + 1] ?? end]);
}

const barAt = (starts: number[], time: number) => starts.findLastIndex(start => start <= time);

function byBass(notes: TimedNote[], starts: number[]) {
  const low = new Map<number, number>();  // the lowest note of the left hand at each time
  for (const n of notes) if (n.row === "L") low.set(n.start, Math.min(low.get(n.start) ?? Infinity, midi(n)));

  const changes: number[] = [];
  let bar = -1, bass: number | null = null;
  for (const time of [...new Set([...starts, ...low.keys()])].sort((a, b) => a - b)) {
    const here = barAt(starts, time), lowest = low.get(time);
    if (here !== bar) {
      changes.push(time);
      bar = here;
      bass = lowest ?? null;
    } else if (lowest !== undefined) {
      // A lower note or a step is a new bass; a broken chord going up isn't. Less than an eighth note after a change
      // the pedal stays down, or the chord just played would be cut off.
      if (bass === null) bass = lowest;
      else if (lowest !== bass && lowest - bass <= 2) {
        if (time - changes.at(-1)! >= TICKS / 2) changes.push(time);
        bass = lowest;
      }
    }
  }
  return changes;
}

// The harmony: for each quarter note, how well its notes fit each of the 24 major and minor chords. The best way through
// the whole piece is chosen, where every change of chord costs something, less at a bar line. So passing notes don't count
// as a change.
const CHORDS = Array.from({length: 24}, (_, c) => ({root: c % 12, has: new Set([0, c < 12 ? 4 : 3, 7].map(i => (c + i) % 12))}));
const COST = {bar: 0.5, beat: 1.1}, BASS = 0.35;  // BASS: for the chord's root in the bass
const DEEP = 48;  // C3; below it low strings blur the most

interface Beat { from: number; to: number; first: boolean }

function byHarmony(notes: TimedNote[], starts: number[], end: number) {
  const beats = starts.flatMap((start, bar): Beat[] => {
    const next = starts[bar + 1] ?? end;
    return Array.from({length: Math.ceil((next - start) / TICKS)}, (_, i) =>
      ({from: start + i * TICKS, to: Math.min(start + (i + 1) * TICKS, next), first: i === 0}));
  });
  const path = bestChords(notes, beats);

  const deepest = (time: number) => {
    const deep = notes.filter(n => n.start === time).map(midi).filter(key => key < DEEP);
    return deep.length ? Math.min(...deep) : null;
  };
  const changes: number[] = [];
  let bass: number | null = null;
  beats.forEach(({from, to, first}, i) => {
    // In one long harmony it changes at least every second bar, or the sound piles up, and at a bar line also with a
    // new deep bass.
    const low = first ? deepest(from) : null;
    const again = first && changes.length > 0 &&
      (barAt(starts, from) - barAt(starts, changes.at(-1)!) >= 2 || (low !== null && bass !== null && low !== bass));
    if (i && path[i] === path[i - 1] && !again) return;
    // lifted with the first note of the new chord
    const on = notes.filter(n => n.start >= from && n.start < to).map(n => n.start);
    if (i && !on.length) return;
    changes.push(i ? Math.min(...on) : from);
    bass = deepest(changes.at(-1)!);
  });
  return changes;
}

/** For each beat the number of its chord. */
function bestChords(notes: TimedNote[], beats: Beat[]) {
  let best: number[] = Array(CHORDS.length).fill(0);
  const cameFrom: number[][] = [];
  for (const {from, to, first} of beats) {
    const here = notes.map(n => ({key: midi(n), time: Math.min(n.end, to) - Math.max(n.start, from)})).filter(n => n.time > 0);
    const all = here.reduce((sum, n) => sum + n.time, 0), lowest = Math.min(...here.map(n => n.key)) % 12;
    const fit = CHORDS.map(chord => all ?
      here.reduce((sum, n) => sum + (chord.has.has(n.key % 12) ? n.time : -n.time), 0) / all + (lowest === chord.root ? BASS : 0) : 0);
    const top = best.indexOf(Math.max(...best)), leave = best[top] - (first ? COST.bar : COST.beat);
    const back: number[] = [];
    best = best.map((stay, c) => {
      const move = cameFrom.length > 0 && leave > stay;
      back.push(move ? top : c);
      return (move ? leave : stay) + fit[c];
    });
    cameFrom.push(back);
  }
  const path: number[] = [];
  let chord = best.indexOf(Math.max(...best));
  for (let i = beats.length - 1; i >= 0; i--) {
    path[i] = chord;
    chord = cameFrom[i][chord];
  }
  return path;
}
