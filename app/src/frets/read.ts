// What is read of the tablature on a page, from its picture and what homr found on it. It is stored apart from the scan.
import {pageOf} from "../scanner/layout.ts";
import type {RawScan} from "../scanner/protocol.ts";
import {readPage} from "../score/read.ts";
import {TICKS, type Meter} from "../score/types.ts";
import {fretsOn} from "./numbers.ts";
import {rhythmOf} from "./rhythm.ts";
import {tabStaves} from "./staves.ts";

export const VERSION = 2;  // raise it when tablature is read better: then all pages are read again

/** `x` is a fraction of the picture's width, times are in ticks from the start of the bar. `sure`: from 0 to 1. */
export interface TabChord { x: number; at: number; length: number; tied: boolean; frets: {string: number; fret: number | "X"; sure: number}[] }
/** `system`: its index in the layout. `top` and `bottom`: of its strings, as fractions of the picture's height. `bars`: for each bar of the system.
 * `line`: which of a system's tab staves it is, from 0; the same one has the same number in each system of the page.
 * `stems`: it has its own rhythm. Without them it only tells where the notes above are played. `ends`: when each bar ends with its rests, if that is known.
 * `rests`: where they stand in each bar; version 1 left them out. */
export interface TabLine { system: number; line: number; top: number; bottom: number; stems: boolean; bars: TabChord[][]; ends: (number | null)[]; rests?: {x: number; at: number; length: number}[][] }
/** From the top of the page down. */
export interface PageTab { version: number; lines: TabLine[] }

/** For each system of the layout, from the top: where its bars start and the last one ends, and how long each one should be. */
export type Places = {top: number; edges: number[]; lengths: number[]}[];

/** What the notes above the tablature tell. A worker can't find it out, as it can't read XML. */
export function placesOf(raw: RawScan): Places {
  const {xml, layout} = pageOf(raw), lengths = lengthsOf(xml, layout);
  let bar = 0;
  return layout.systems.map(({top, bars}) => ({top, edges: bars, lengths: bars.slice(1).map(() => lengths[bar++] ?? 4 * TICKS)}));
}

export function readTab(raw: RawScan, picture: Pick<ImageData, "data" | "width" | "height">, places: Places): PageTab {
  const read = tabStaves(raw, picture).flatMap(staff => {
    const system = places.findLastIndex(({top}) => top < staff.top);
    if (system < 0) return [];
    const {edges, lengths} = places[system], {bars, ...seen} = rhythmOf(staff, fretsOn(staff), edges, lengths);
    return [{...seen, system, top: staff.top, bottom: staff.bottom, ends: bars.map(({notes, fits}, i) => fits && notes.length ? lengths[i] : null), rests: bars.map(({rests}) => rests.map(rest => ({...rest, x: round(staff.xOf(rest.x))}))), bars: bars.map(({notes}) => notes.map(({frets, at, length, tied}) => ({
      x: round(staff.xOf(middle(frets))), at, length, tied, frets: frets.map(({string, fret, sure}) => ({string, fret, sure: round(sure)}))})))}];
  });
  // The staves of the same line decide together: one may only have rests, and stems of the notes above can reach another.
  const lines = linesOf(read, places);
  return {version: VERSION, lines: read.map(({stems, chords, ...one}, i) => {
    const alike = read.filter((_, other) => lines[other] === lines[i]), sum = (what: "stems" | "chords") => alike.reduce((sum, one) => sum + one[what], 0);
    return {...one, line: lines[i], stems: sum("stems") * 2 > sum("chords")};
  })};
}

interface Seen { system: number; top: number; bottom: number; stems: number; chords: number }

/** Which line each staff is. The systems with the most staves tell where each line stands; where one is missing, the others are the lines that they are nearest to. */
function linesOf(read: Seen[], places: Places): number[] {
  const systems = [...Map.groupBy(read, ({system}) => system).values()], most = Math.max(0, ...systems.map(staves => staves.length)), full = systems.filter(staves => staves.length === most);
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length, below = ({top, system}: Seen) => top - places[system].top;
  const usual = Array.from({length: most}, (_, line) => mean(full.map(staves => below(staves[line])))), height = mean(read.map(({top, bottom}) => bottom - top));
  const hasStems = Array.from({length: most}, (_, line) => full.reduce((sum, staves) => sum + 2 * staves[line].stems - staves[line].chords, 0) > 0);
  const cost = (staff: Seen, line: number) => Math.abs(below(staff) - usual[line]) / height + (staff.chords && staff.stems * 2 > staff.chords !== hasStems[line] ? 1 : 0);
  /** The best lines for these staves, in order. */
  const match = (staves: Seen[], from = 0): {cost: number; lines: number[]} => {
    if (!staves.length) return {cost: 0, lines: []};
    const [first, ...others] = staves, ways = Array.from({length: most - others.length - from}, (_, i) => {
      const line = from + i, rest = match(others, line + 1);
      return {cost: cost(first, line) + rest.cost, lines: [line, ...rest.lines]};
    });
    return ways.reduce((best, way) => way.cost < best.cost ? way : best);
  };
  return systems.flatMap(staves => match(staves).lines);
}

const middle = (frets: {x: number}[]) => frets.reduce((sum, {x}) => sum + x, 0) / frets.length;
const round = (value: number) => Math.round(value * 1e4) / 1e4;

/** How long each bar of the page should be. The first and the last one may be short. */
function lengthsOf(xml: string, layout: Parameters<typeof readPage>[1]): number[] {
  const {bars} = readPage(xml, layout);
  let meter: Meter = {beats: 4, beatType: 4};
  return bars.map((bar, i) => {
    meter = bar.meter ?? meter;
    const full = meter.beats * 4 * TICKS / meter.beatType;
    return (i === 0 || i === bars.length - 1) && bar.length && bar.length < full ? bar.length : full;
  });
}
