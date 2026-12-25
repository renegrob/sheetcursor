// What the drawn neck of the guitar shows.
import type {TimedNote} from "../timeline/timeline.ts";
import {fingering, FRETS, STRINGS, type Place} from "./fingering.ts";
import {sounding as soundOf} from "./instruments.ts";

const HIGHEST = 24;  // the last fret of any neck

export interface Frets { from: number; to: number }  // both included; 0 is for the open strings

/** The places of the instrument's notes, by their ids. `lower`: how many semitones lower than written they sound. */
export function placesFor(notes: TimedNote[], lower: number): Map<number, Place | null> {
  const starts = Map.groupBy(notes.filter(note => !note.row.startsWith("V") && note.graceTo === undefined), note => note.start);
  let sounding: TimedNote[] = [];
  const printed = new Map<number, Place>();  // of chords whose strings are all known, as in tablature
  const suggested = fingering([...starts].sort(([a], [b]) => a - b).map(([start, struck]) => {
    sounding = [...sounding.filter(note => note.end > start), ...struck];
    const known = struck.flatMap(note => note.string === undefined ? [] : [{id: note.id, string: note.string, fret: soundOf(note, {lower}) - STRINGS[note.string]}]);
    if (known.length === struck.length && known.every(({fret}) => fret >= 0 && fret <= HIGHEST)) for (const {id, ...place} of known) printed.set(id, place);
    return sounding.map(note => ({id: note.id, midi: soundOf(note, {lower}), string: note.string}));
  }));
  return new Map([...suggested].map(([id, place]) => [id, printed.get(id) ?? place]));
}

/** The frets to draw for the `places` in sight: on a phone only as many as are needed. */
export function fretsShown(places: Place[], phone: boolean): Frets {
  const frets = places.map(place => place.fret), highest = Math.max(0, ...frets);
  if (!phone) return {from: 0, to: Math.max(12, highest)};
  const lowest = Math.min(...frets, FRETS), from = lowest <= 1 || !frets.length ? 0 : Math.min(lowest, FRETS - 4);
  return {from, to: Math.max(highest, from ? from + 4 : 5)};
}

/** For correcting: any of them may be the right one. */
export const ALL: Frets = {from: 0, to: FRETS};

/** How many columns the frets take, with one for the open strings. */
export const columnsOf = ({from, to}: Frets) => to - from + 1;
