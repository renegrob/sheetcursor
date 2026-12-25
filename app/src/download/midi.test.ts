import {expect, test} from "vitest";
import {bar, CORRECTED, elisePage, note, page} from "../../tests/pieces.ts";
import {INSTRUMENTS} from "../instruments/instruments.ts";
import {correct} from "../score/correct.ts";
import {midi} from "../score/read.ts";
import {TICKS} from "../score/types.ts";
import type {Order} from "../timeline/steps.ts";
import {joinPages, type Timeline} from "../timeline/timeline.ts";
import {midiFile} from "./midi.ts";

interface Track { name: string; program: number; notes: number[][]; pedal: number[][]; tempo: number[]; meters: string[] }

/** A small reader. Times are in quarter notes; notes are [from, to, key], pedal marks [time, down]. */
function read(file: Uint8Array): Track[] {
  const view = new DataView(file.buffer, file.byteOffset, file.length), word = (at: number) => String.fromCharCode(...file.subarray(at, at + 4));
  expect([word(0), view.getUint32(4), view.getUint16(8)]).toEqual(["MThd", 6, 1]);
  const resolution = view.getUint16(12), tracks: Track[] = [];
  let at = 14;
  const length = () => {
    let value = 0, byte;
    do value = value << 7 | (byte = file[at++]) & 127; while (byte & 128);
    return value;
  };
  while (at < file.length) {
    expect(word(at)).toBe("MTrk");
    const end = at + 8 + view.getUint32(at + 4), track: Track = {name: "", program: -1, notes: [], pedal: [], tempo: [], meters: []}, on = new Map<number, number>();
    let time = 0, ended = false;
    for (at += 8; at < end;) {
      time += length() / resolution;
      const status = file[at++];
      if (status === 0xff) {
        const type = file[at++], size = length(), data = file.subarray(at, at += size);
        if (type === 3) track.name = new TextDecoder().decode(data);
        if (type === 0x51) track.tempo.push(6e7 / (data[0] << 16 | data[1] << 8 | data[2]));
        if (type === 0x58) track.meters.push(`${time}: ${data[0]}/${2 ** data[1]}`);
        ended = type === 0x2f;
        continue;
      }
      const kind = status >> 4, key = file[at++], value = kind === 12 ? 0 : file[at++];
      if (kind === 9) {
        expect(on.has(key)).toBe(false);  // or its end would be unclear
        on.set(key, time);
      } else if (kind === 8) {
        track.notes.push([on.get(key)!, time, key]);
        on.delete(key);
      } else if (kind === 12) track.program = key;
      else if (kind === 11) track.pedal.push([time, value]);
    }
    expect([at, ended, on.size]).toEqual([end, true, 0]);
    tracks.push(track);
  }
  expect(tracks.length).toBe(view.getUint16(10));
  return tracks;
}
const file = (t: Timeline, pedal: [number, number][] = [], tempo = 60, order: Order = "printed") => read(midiFile({title: "Für mich", tempo}, t, pedal, order));
const inOrder = (notes: number[][]) => [...notes].sort((a, b) => a[0] - b[0] || a[2] - b[2]);

test("Für Elise: a track per hand with every note and the pedal, the tempo and the time signature", async () => {
  const t = joinPages([await elisePage()]), [head, ...hands] = file(t, t.pedal!, 72);
  expect(head).toMatchObject({name: "Für mich", tempo: [expect.closeTo(72, 3)]});
  // the upbeat and the last bar are shorter, so that all bar lines are where the sheet has them
  expect(head.meters).toEqual(["0: 1/8", "0.5: 3/8", "32: 2/8"]);
  expect(hands.map(track => track.name)).toEqual(["Right hand", "Left hand"]);
  expect(hands.map(track => track.notes.length)).toEqual([93, 54]);
  ["R", "L"].forEach((row, i) => expect(inOrder(hands[i].notes)).toEqual(
    inOrder(t.notes.filter(n => n.row === row).map(n => [n.start / TICKS, n.end / TICKS, midi(n)]))));
  for (const {pedal} of hands) expect(pedal).toEqual(t.pedal!.flatMap(([from, to]) => [[from / TICKS, 127], [to / TICKS, 0]]));
});

test("a track for the voice, without the pedal; ties are joined, triplets and 64ths exact", () => {
  const t = joinPages([page([bar(), bar()], [note(0, 3, 1, "C4", "V1", {tieStart: true}), note(1, 0, 1, "C4", "V1", {tieStop: true}),
    note(0, 1 / 3, 1 / 3), note(0, 1, 1 / 16)], [], [2, 1])]);
  const [, voice, right] = file(t, [[0, TICKS]]);
  expect([voice.name, voice.notes, voice.pedal]).toEqual(["Voice", [[3, 5, 60]], []]);
  expect([right.notes, right.pedal]).toEqual([[[1 / 3, 2 / 3, 60], [1, 1 + 1 / 16, 60]].map(n => n.map(x => expect.closeTo(x, 9))), [[0, 127], [1, 0]]]);
});

test("a new time signature is written where it starts, and a bar of another length has its own", () => {
  const meters = (...bars: ReturnType<typeof bar>[]) => file(joinPages([page(bars)]))[0].meters;
  expect(meters(bar(4), bar(3, {meter: {beats: 6, beatType: 8}}), bar(3), bar(2.5), bar(3))).toEqual(["0: 4/4", "4: 6/8", "10: 5/8", "12.5: 6/8"]);
});

test("grace notes sound before their note, shorter where there is little room, and at the start of the piece all rows wait for them", () => {
  const grace = (at: number, pitch: string) => note(0, at, 0, pitch, "R", {graceTo: at * TICKS});
  const [, , , right, left] = file(joinPages([page([bar()], [note(0, 0, 4, "C3", "L"), grace(0, "D4"), note(0, 0, 1), note(0, 1, 0.1), grace(1.1, "E4"), note(0, 1.1, 1), grace(3, "F4"), grace(3, "G4"), note(0, 3, 1)])]));
  const times = right.notes.map(([from, to, key]) => [Math.round(from * 100) / 100, Math.round(to * 100) / 100, key]);
  expect(times).toEqual([[0, 0.08, 62], [0.08, 1, 60], [1, 1.1, 60], [1.05, 1.1, 64], [1.1, 2.1, 60], [2.84, 2.92, 65], [2.92, 3, 67], [3, 4, 60]]);
  expect(left.notes).toEqual([[expect.closeTo(0.08, 2), 4, 48]]);
});

test("several grace notes at the start still come before what follows in the other hand", () => {
  const graces = ["D4", "E4", "F4"].map(pitch => note(0, 0, 0, pitch, "R", {graceTo: 0}));
  const [, , , right, left] = file(joinPages([page([bar()], [...graces, note(0, 0, 4), note(0, 0.25, 1, "C3", "L")])]), [], 200);
  expect(right.notes.at(-1)![0]).toBeLessThan(left.notes[0][0]);
});

test("with repeats: notes end at a jump, and time signatures, grace notes and the pedal come again", () => {
  const three = {beats: 3, beatType: 4}, four = {beats: 4, beatType: 4};
  const t = joinPages([page([bar(4, {meter: four}), bar(3, {meter: three, repeatEnd: 2}), bar(4, {meter: four})], [
    note(0, 2, 2, "C4"), note(1, 0, 3, "E4", "R", {tieStart: true}), note(2, 0, 1, "E4", "R", {tieStop: true}),
    note(1, 1, 0, "F4", "R", {graceTo: TICKS}), note(1, 1, 1, "G4"), note(2, 1, 3, "A4")], [], [2])]);
  const pedal = [[2, 5], [6, 8], [9, 9.0005]].map(span => span.map(q => q * TICKS) as [number, number]);  // the last one is shorter than a tick of the file
  const [head, right] = file(t, pedal, 60, "repeats");
  expect(head.meters).toEqual(["0: 4/4", "4: 3/4", "7: 4/4", "11: 3/4", "14: 4/4"]);
  expect(inOrder(right.notes).map(([from, to, key]) => [Math.round(from * 100) / 100, to, key])).toEqual([
    [2, 4, 60], [4, 7, 64], [4.92, 5, 65], [5, 6, 67], [9, 11, 60], [11, 15, 64], [11.92, 12, 65], [12, 13, 67], [15, 18, 69]]);
  expect(right.pedal).toEqual([[2, 127], [5, 0], [6, 127], [7, 0], [9, 127], [12, 0], [13, 127], [15, 0]]);
  expect(file(t, pedal)[1].pedal).toEqual([[2, 127], [5, 0], [6, 127], [8, 0]]);
});

test("a key that is struck again while it is down is let go first", () => {
  const [, , , right] = file(joinPages([page([bar()], [note(0, 0, 4), note(0, 0, 1), note(0, 2, 1)])]));
  expect(right.notes).toEqual([[0, 2, 60], [2, 3, 60]]);
});

test("a guitar has one track for both staves, an octave lower, strummed and with its own sound; a voice stays", () => {
  const t = joinPages([page([bar()], [note(0, 0, 4, "E4", "R"), note(0, 0, 2, "E3", "L"), note(0, 0, 2, "G4", "V1")], [], [2, 1])]);
  const about = {title: "", tempo: 60, instrument: INSTRUMENTS.guitar};
  const tracks = (["clean", "crunch"] as const).map(sound => read(midiFile({...about, sound}, t, [], "printed")).slice(1).map(({name, program, notes}) => ({name, program, notes: inOrder(notes)})));
  expect(tracks[0].at(-1)).toEqual({name: "Guitar", program: 27, notes: [[0, 2, 40], [10 / 480, 4, 52]]});
  expect(tracks[1].at(-1)!.program).toBe(29);
  expect(tracks[0][0]).toMatchObject({name: "Voice", program: 0, notes: [[0, 2, 67]]});
});

test("what the user has corrected is written", () => {
  const score = page([bar(4, {ends: [{part: 0, staff: 1, voice: 1, end: 4 * TICKS}]})], [note(0, 0, 1), note(0, 1, 1, "D4"), note(0, 2, 2, "E4")]);
  const t = joinPages([correct(score, CORRECTED)]), [right, left] = ["Right hand", "Left hand"].map(hand => file(t, [], 60, "repeats").find(({name}) => name === hand)!);
  expect(right.notes).toHaveLength(8);
  expect(right.notes.slice(0, 2)).toEqual([[0, 0.5, 66], [1.5, 3.5, 64]]);
  expect(left.notes.map(([from]) => from)).toEqual([0.5, 4, 7.5, 11]);
});
