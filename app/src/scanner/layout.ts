// Turns what homr found on a picture into what the score reader needs: which bars are on which line, and where.
import {seenAt, stepsOf} from "../score/places.ts";
import {readNotes} from "../score/read.ts";
import type {Layout, PageScore} from "../score/types.ts";
import {columnsOf, match} from "./heads.ts";
import type {RawScan} from "./protocol.ts";
import {withoutTab} from "./tab.ts";

const AROUND = 3.5;  // staff spaces that a line has above and below its staves
const LOWEST = -10.5, HIGHEST = 18.7;  // heights of heads beyond five ledger lines, which homr's model never learned to read
const BETWEEN = 2;  // staff spaces: with less between them, two printed lines are one bar line, and two bars have no room for one

type System = RawScan["systems"][number];

/** A note or rest where homr saw it. Its estimates are rough, for rests more than for notes. */
interface Seen { x: number; y: number; rest: boolean }

/** All places are fractions of the picture's width or height. */
export function pageOf(scan: RawScan): {xml: string; layout: Layout} {
  const all = {...scan, xml: numbered(scan.xml)}, raw = withoutTab(all);
  if (!raw.systems.length) return {xml: "", layout: {width: raw.width, height: raw.height, systems: []}};
  const page = readNotes(raw.xml, raw.width), doc = new DOMParser().parseFromString(raw.xml, "application/xml");
  const parts = partsOf(doc), seen = seenIn(parts, page.bars.length), {lineOf} = linesOf(parts, seen, raw.systems);
  const layout: Layout = {width: raw.width, height: raw.height, systems: [], steps: page.bars.map(() => ({})), ...(raw !== all && {tab: true})};
  let above = 0;
  raw.systems.forEach((system, line) => {
    const first = above, mine = (heads: RawScan["heads"] = []) => heads.filter(head => head.staff >= first && head.staff < first + system.staves);
    const far = mine(raw.far), heads = [...mine(raw.heads), ...far];
    above += system.staves;
    const bars = page.bars.flatMap((_, bar) => lineOf[bar] === line ? [bar] : []);
    if (!bars.length) return;
    const unit = system.unit / raw.width, steps = placesOf(page, bars, columnsOf(heads.map(head => head.x / raw.width), unit), unit);
    for (const {bar, at, column} of steps) if (column !== null) layout.steps![bar][at] = column;
    const staves = page.parts.flatMap((count, part) => Array.from({length: count}, (_, i) => ({part, staff: i + 1})));
    if (staves.length === system.staves) {  // else nobody knows which one is missing
      for (const {x, staff, height} of far.filter(({height}) => height < LOWEST || height > HIGHEST)) {
        const away = (column: number | null) => column === null ? Infinity : Math.abs(column - x / raw.width);
        const {bar, at, column} = steps.reduce((best, step) => away(step.column) < away(best.column) ? step : best, steps[0] ?? {bar: 0, at: 0, column: null});
        if (away(column) < unit) (layout.far ??= []).push({bar, at, ...staves[staff - first], low: height < LOWEST});
      }
    }
    const extents = bars.map(bar => ({
      steps: steps.filter(step => step.bar === bar).flatMap(({column, xs}) => column ?? xs),
      rests: seen[bar].filter(place => place.rest).map(place => place.x / raw.width),
    }));
    // homr can lose the staff lines just before the end of a line
    const left = system.edge[0][0][0] / raw.width;
    const right = Math.max(system.edge.at(-1)![0][0], ...heads.map(head => head.x + system.unit)) / raw.width;
    const found = raw.barLines.filter(barLine => barLine.system === line).map(({x}) => x / raw.width);
    const placed = bars.map(bar => Object.values(layout.steps![bar]));
    const lines = printedLines(found, placed, left, right, unit) ?? estimatedLines(extents, left, right, unit);
    const height = heightOf(system, heads, raw.height);
    layout.systems.push({...height, bars: lines, staves: stavesOf(system, heads, first, height, raw.height)});
  });
  markGuesses(parts, raw.timePrinted);
  return {xml: new XMLSerializer().serializeToString(doc), layout};
}

/** Each note and bar with its number, so that corrections find it also after other staves were left out. See Note.source. */
function numbered(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  doc.querySelectorAll("score-partwise > part > measure > note").forEach((note, i) => note.id = `n${i}`);
  for (const part of partsOf(doc)) part.querySelectorAll(":scope > measure").forEach((measure, i) => measure.id = `m${i}`);
  return new XMLSerializer().serializeToString(doc);
}

/** For each bar the notes and rests of all parts. homr notes the place in a comment "imgpos: X, Y", in pixels. */
function seenIn(parts: Element[], bars: number): Seen[][] {
  const seen: Seen[][] = Array.from({length: bars}, () => []);
  for (const part of parts) {
    part.querySelectorAll(":scope > measure").forEach((measure, bar) => {
      for (const note of measure.querySelectorAll(":scope > note")) {
        for (const node of note.childNodes) {
          const found = node.nodeType === Node.COMMENT_NODE && /imgpos:\s*(-?[\d.]+),\s*(-?[\d.]+)/.exec(node.textContent!);
          if (found) seen[bar]?.push({x: Number(found[1]), y: Number(found[2]), rest: note.querySelector("rest") !== null});
        }
      }
    });
  }
  return seen;
}

/** Whether it is clear on which line each bar is. If not, the notes and the picture don't fit together. */
export function linesAreClear(raw: RawScan): boolean {
  const parts = partsOf(new DOMParser().parseFromString(raw.xml, "application/xml"));
  return linesOf(parts, seenIn(parts, Math.max(...parts.map(part => part.children.length))), raw.systems).clear;
}

const partsOf = (doc: Document) => [...doc.querySelectorAll("score-partwise > part")];

/** The line of each bar. homr marks the first bar of each line, but one that it couldn't read has no mark. Then the notes tell. */
function linesOf(parts: Element[], seen: Seen[][], systems: System[]): {lineOf: number[]; clear: boolean} {
  const starts = new Set([0]);  // not every part has the first mark
  for (const part of parts) {
    part.querySelectorAll(":scope > measure").forEach((measure, bar) => {
      if (measure.querySelector(":scope > print[new-system=yes]")) starts.add(bar);
    });
  }
  if (starts.size === systems.length) return {lineOf: seen.map((_, bar) => [...starts].filter(start => start <= bar).length - 1), clear: true};
  return linesByNotes(seen, systems);
}

/** The line that most notes of a bar are nearest to, and never one before the last bar's. */
function linesByNotes(seen: Seen[][], systems: System[]): {lineOf: number[]; clear: boolean} {
  let line = 0, backwards = false;
  const lineOf = seen.map(places => {
    const votes = places.map(place => {
      const away = systems.map(system => distance(system, place));
      return away.indexOf(Math.min(...away));
    }).sort((a, b) => a - b);
    if (votes.length) {
      const vote = votes[votes.length >> 1];
      backwards ||= vote < line;
      line = Math.max(line, vote);
    }
    return line;
  });
  return {lineOf, clear: !backwards && new Set(lineOf).size === systems.length};
}

/** How far a place is above or below a system. */
function distance({edge}: System, {x, y}: Seen): number {
  const [[, top], [, bottom]] = edge.reduce((a, b) => Math.abs(b[0][0] - x) < Math.abs(a[0][0] - x) ? b : a);
  return Math.max(top - y, y - bottom, 0);
}

/** The steps of a line's bars, with the column of heads that each one stands on. */
function placesOf(page: PageScore, bars: number[], columns: number[], unit: number) {
  const steps = bars.flatMap(bar => stepsOf(page.notes.filter(note => note.bar === bar)).map(([at, notes]) => ({bar, at, xs: seenAt(notes)})));
  const found = match(steps.map(step => step.xs), columns, unit);
  return steps.map((step, i) => ({...step, column: found[i]}));
}

/**
 * The bar lines that homr found, or null if they aren't the ones of these bars. `placed` are the places of each bar's notes.
 * The first bar starts at the left edge: a line after its clef is a repeat.
 */
function printedLines(found: number[], placed: number[][], left: number, right: number, unit: number): number[] | null {
  const groups: number[][] = [];
  for (const x of found.toSorted((a, b) => a - b)) {
    const last = groups.at(-1);
    if (last && x - last.at(-1)! < BETWEEN * unit) last.push(x);
    else groups.push([x]);
  }
  const lines = groups.map(group => (group[0] + group.at(-1)!) / 2);
  const first = placed[0], final = placed.at(-1)!;
  const start = first.length ? Math.min(...first) : left + BETWEEN * unit, end = final.length ? Math.max(...final) : right - BETWEEN * unit;
  const inside = lines.filter(x => x > start && x < end), last = lines.findLast(x => x > end);
  const all = [left, ...inside, last ?? right];
  const fits = all.length === placed.length + 1 && placed.every((xs, bar) => xs.every(x => x > all[bar] && x < all[bar + 1]));
  return fits ? all : null;
}

/** Always in order: each is in the middle between its two bars. */
function estimatedLines(bars: {steps: number[]; rests: number[]}[], left: number, right: number, unit: number): number[] {
  const lines = [left];
  bars.slice(1).forEach((next, i) => {
    const before = bars[i], last = lines[i], evenly = last + (right - last) / (bars.length - i);
    // a rest that homr saw beyond the notes of the other bar is ignored
    const x = middle([...before.steps, ...before.rests], [...next.steps, ...next.rests], BETWEEN * unit) ?? middle(before.steps, next.steps, 0);
    lines.push(x !== null && x > last && x < right ? x : evenly);
  });
  return [...lines, right];
}

/** Null if there isn't more than `least` space between the two. */
function middle(before: number[], after: number[], least: number): number | null {
  const from = Math.max(...before), to = Math.min(...after);
  return Number.isFinite(to - from) && to - from > least ? (from + to) / 2 : null;
}

/** The staves with some space around them, and all of the note heads on ledger lines. */
function heightOf({edge, unit}: System, heads: RawScan["heads"], height: number) {
  const top = Math.min(...edge.map(([upper]) => upper[1] - AROUND * unit), ...heads.map(head => head.y - unit));
  const bottom = Math.max(...edge.map(([, lower]) => lower[1] + AROUND * unit), ...heads.map(head => head.y + unit));
  return {top: Math.max(0, top / height), bottom: Math.min(1, bottom / height)};
}

/** Where each staff is with all of its heads, also those that reach into the next one. In between, the staves meet in the middle. */
function stavesOf({edge, unit, staves}: System, heads: RawScan["heads"], first: number, {top, bottom}: {top: number; bottom: number}, height: number) {
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const upper = mean(edge.map(([[, y]]) => y)) + 2 * unit, lower = mean(edge.map(([, [, y]]) => y)) - 2 * unit;
  const all = Array.from({length: staves}, (_, i) => heads.filter(head => head.staff === first + i));
  const middles = all.map((heads, i) => heads.length ? mean(heads.map(head => head.y + (head.height - 4) * unit / 2)) : upper + (lower - upper) * i / Math.max(1, staves - 1));
  return all.map((heads, i) => ({
    top: i ? Math.min((middles[i - 1] + middles[i]) / 2, ...heads.map(head => head.y - unit)) / height : top,
    bottom: i < staves - 1 ? Math.max((middles[i] + middles[i + 1]) / 2, ...heads.map(head => head.y + unit)) / height : bottom,
  }));
}

/** MusicXML's way to say that something isn't printed. */
function markGuesses(parts: Element[], timePrinted: boolean[]) {
  parts.forEach((part, i) => {
    if (!timePrinted[i]) for (const time of part.querySelectorAll(":scope > measure:first-child time")) time.setAttribute("print-object", "no");
  });
}
