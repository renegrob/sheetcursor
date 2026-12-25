import {expect, test} from "vitest";
import {fingering, placesOf, STRINGS} from "./fingering.ts";

/** The moments for chords that follow each other, each note with an id of its own, and the frets and strings that they get. */
function played(...chords: number[][]) {
  let id = 0;
  const moments = chords.map(chord => chord.map(midi => ({id: id++, midi}))), places = fingering(moments);
  return moments.map(moment => moment.map(note => places.get(note.id)!));
}
const frets = (...chords: number[][]) => played(...chords).map(chord => chord.map(place => place && place.fret));

test("the places of a note on a neck of 22 frets", () => {
  expect(placesOf(60).map(({string, fret}) => [string, fret])).toEqual([[4, 1], [3, 5], [2, 10], [1, 15], [0, 20]]);
  expect([placesOf(39), placesOf(87)]).toEqual([[], []]);
});

test("chords as guitarists play them", () => {
  expect(frets([40, 47, 52, 56, 59, 64])).toEqual([[0, 2, 2, 1, 0, 0]]);  // E
  expect(frets([42, 49, 54])).toEqual([[2, 4, 4]]);  // F sharp, a power chord
});

test("in a scale the hand moves little, and always the same way", () => {
  const up = [64, 66, 68, 69, 71, 73, 75, 76], scale = [...up, ...up.toReversed()].map(midi => [midi]);
  const pressed = frets(...scale).flat().filter(fret => fret! > 0) as number[];
  for (const [i, fret] of pressed.entries()) if (i) expect(Math.abs(fret - pressed[i - 1])).toBeLessThanOrEqual(4);
  expect(frets(...scale)).toEqual(frets(...scale));
});

test("a held note keeps its place and its string, and the same note struck again takes them over", () => {
  const held = {id: 0, midi: 57};
  const places = fingering([[held], [held, {id: 1, midi: 59}], [held, {id: 2, midi: 60}], [held, {id: 3, midi: 57}, {id: 4, midi: 62}]]);
  for (const id of [1, 2, 4]) expect(places.get(id)?.string).not.toBe(places.get(0)!.string);
  expect(places.get(3)).toEqual(places.get(0));
});

test("what no hand can play gets as many places as possible, from the outer notes inwards", () => {
  expect(frets([40, 41])).toEqual([[0, null]]);
  expect(frets([30, 64, 100])).toEqual([[null, 0, null]]);
  const ten = played([40, 43, 47, 50, 53, 55, 59, 62, 65, 69])[0], strings = ten.flatMap(place => place ? [place.string] : []);
  expect([ten[0], ten.at(-1)]).not.toContain(null);
  expect([strings.length > 3, new Set(strings).size]).toEqual([true, strings.length]);
});

test("a long piece takes less than a second", () => {
  let seed = 1;
  const random = (n: number) => (seed = seed * 48271 % 2147483647) % n;
  const chords = Array.from({length: 5000}, () => Array.from({length: 4}, (_, i) => 40 + i * 7 + random(12))), before = performance.now();
  const all = played(...chords);
  expect(performance.now() - before).toBeLessThan(1000);
  for (const [i, chord] of all.entries()) {
    const placed = chord.filter(place => place !== null), pressed = placed.map(place => place.fret).filter(fret => fret > 0);
    expect(new Set(placed.map(place => place.string)).size).toBe(new Set(chords[i].filter((_, n) => chord[n])).size);
    if (pressed.length) expect(Math.max(...pressed) - Math.min(...pressed)).toBeLessThanOrEqual(3);
    for (const [n, place] of chord.entries()) if (place) expect(STRINGS[place.string] + place.fret).toBe(chords[i][n]);
  }
});

test("a string set by the user counts, if the note is on it, also out of the hand's reach", () => {
  const placed = (...chords: {midi: number; string?: number}[][]) => {
    let id = 0;
    const moments = chords.map(chord => chord.map(note => ({...note, id: id++}))), places = fingering(moments);
    return moments.map(moment => moment.map(({id}) => { const place = places.get(id); return place && [place.string, place.fret]; }));
  };
  expect(placed([{midi: 45}], [{midi: 45, string: 0}])).toEqual([[[1, 0]], [[0, 5]]]);
  const both = placed([{midi: 45, string: 0}, {midi: 42, string: 0}])[0];
  expect(both.filter(Boolean)).toHaveLength(1);
  expect(placed([{midi: 45, string: 5}])).toEqual([[[1, 0]]]);
  expect(placed([{midi: 42, string: 0}, {midi: 74, string: 5}])).toEqual([[[0, 2], [5, 10]]]);
  expect(placed([{midi: 42, string: 0}, {midi: 57, string: 1}, {midi: 61}])[0].every(Boolean)).toBe(true);  // the others still get places
});
