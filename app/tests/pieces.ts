// Music for the unit tests: the built-in example, and made-up pages with times in quarter notes.
import {commands} from "vitest/browser";
import type {Edit} from "../src/score/correct.ts";
import {readPage} from "../src/score/read.ts";
import {TICKS, type Bar, type Note, type PageScore, type Row} from "../src/score/types.ts";

/** Für Elise. What the app ships in public/ can't be imported, only read. */
export async function elisePage() {
  const file = (name: string) => commands.readFile(`public/pieces/fuer-elise/${name}`);
  return readPage(await file("page-1.musicxml"), JSON.parse(await file("page-1.layout.json")));
}

export const bar = (quarters = 4, more: Partial<Bar> = {}): Bar =>
  ({source: 0, length: quarters * TICKS, ends: [], meter: null, repeatStart: false, repeatEnd: 0, endings: [], key: null, clefs: [], ...more});

/** `pitch` is like "C4". `row` is what page() makes of its part and staff. The numbers in the scan are page()'s, in the order given. */
export const note = (bar: number, at: number, length: number, pitch = "C4", row: Row = "R", more: Partial<Note> = {}): Note & {row: Row} =>
  ({id: 0, source: 0, voice: 1, bar, at: at * TICKS, length: length * TICKS, row, part: Number(row.slice(1)), staff: row === "L" ? 2 : 1, step: pitch[0] as Note["step"],
    alter: 0, octave: Number(pitch.slice(1)), tieStart: false, tieStop: false, x: 0.5, ...more});

/** `parts`: the staves of each part; without it a piano and two voices. */
export const page = (bars: Bar[], notes: Note[] = [], pedal: PageScore["pedal"] = [], parts = [2, 1, 1]): PageScore =>
  ({bars: bars.map((bar, source) => ({...bar, source})), notes: notes.map((note, source) => ({...note, source})), pedal, parts});

/** Of a page's first two notes and bar: F sharp for half as long, the left hand, and four times. */
export const CORRECTED: Edit[] = [{when: 1, kind: "pitch", note: 0, step: "F", alter: 1, octave: 4}, {when: 2, kind: "length", note: 0, length: TICKS / 2},
  {when: 3, kind: "hand", notes: [1], hand: "L"}, {when: 4, kind: "repeat", bar: 0, times: 4}];

/** Each voice of a bar is like "C4:1 -:0.5 E4,G4:1 (A4) B4:2", with lengths in quarters, "-" for a rest and brackets for a grace note. */
export type Voice = {staff?: number; voice?: number; notes: string};
const el = (pitch: string, duration: string, more: string, {staff = 1, voice = 1}: Voice) =>
  `<note>${more}${pitch === "-" ? "<rest/>" : `<pitch><step>${pitch[0]}</step><octave>${pitch[1]}</octave></pitch>`}${duration}<voice>${voice}</voice><staff>${staff}</staff></note>`;
export const measure = (...voices: Voice[]) => measureWith("", ...voices);
/** `more`: further attributes, such as the key. */
export const measureWith = (more: string, ...voices: Voice[]) => `<measure><attributes><divisions>12</divisions>${more}</attributes>` + voices.map(voice => {
  let sum = 0;
  return voice.notes.split(" ").map(item => {
    if (item.startsWith("(")) return el(item.slice(1, 3), "", "<grace/>", voice);
    const [pitches, length] = item.split(":"), duration = `<duration>${Number(length) * 12}</duration>`;
    sum += Number(length) * 12;
    return pitches.split(",").map((pitch, i) => el(pitch, duration, i ? "<chord/>" : "", voice)).join("");
  }).join("") + `<backup><duration>${sum}</duration></backup>`;
}).join("") + "</measure>";
