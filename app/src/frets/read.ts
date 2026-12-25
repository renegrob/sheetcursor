// What is read of the tablature on a page, from its picture and what homr found on it. It is stored apart from the scan.
import {pageOf} from "../scanner/layout.ts";
import type {RawScan} from "../scanner/protocol.ts";
import {readPage} from "../score/read.ts";
import {TICKS, type Meter} from "../score/types.ts";
import {fretsOn} from "./numbers.ts";
import {rhythmOf} from "./rhythm.ts";
import {tabStaves} from "./staves.ts";

export const VERSION = 1;  // raise it when tablature is read better: then all pages are read again

/** `x` is a fraction of the picture's width, times are in ticks from the start of the bar. `sure`: from 0 to 1. */
export interface TabChord { x: number; at: number; length: number; tied: boolean; frets: {string: number; fret: number | "X"; sure: number}[] }
/** `system`: its index in the layout. `top` and `bottom`: of its strings, as fractions of the picture's height. `bars`: for each bar of the system.
 * `stems`: it has its own rhythm. Without them it only tells where the notes above are played. */
export interface TabLine { system: number; top: number; bottom: number; stems: boolean; bars: TabChord[][] }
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
  return {version: VERSION, lines: tabStaves(raw, picture).flatMap((staff): TabLine[] => {
    const system = places.findLastIndex(({top}) => top < staff.top);
    if (system < 0) return [];
    const {edges, lengths} = places[system], {bars, stems} = rhythmOf(staff, fretsOn(staff), edges, lengths);
    return [{system, top: staff.top, bottom: staff.bottom, stems, bars: bars.map(({notes}) => notes.map(({frets, at, length, tied}) => ({
      x: round(staff.xOf(middle(frets))), at, length, tied, frets: frets.map(({string, fret, sure}) => ({string, fret, sure: round(sure)}))})))}];
  })};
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
