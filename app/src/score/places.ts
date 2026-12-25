// Where the band stands for each moment of a page. homr's positions are rough, so they are tidied up.
import {english} from "../text/english.ts";
import {ScoreError, type Layout, type Note, type PageScore} from "./types.ts";

const APART = 0.003;  // the least distance between two moments of a bar

/** Notes that start together share a position, and positions grow within each bar. */
export function placeSteps(page: PageScore, layout: Layout): PageScore {
  const lines = layout.systems.flatMap(system => system.bars.slice(1).map((right, i) => [system.bars[i], right]));
  if (page.bars.length > lines.length) {
    throw new ScoreError(english("{bars} bars, but the layout has only {places}"), {bars: page.bars.length, places: lines.length});
  }
  const notes = page.notes.map(note => ({...note}));
  for (const [line, own] of Map.groupBy(notes, note => lineOf(page, note))) placeLine(own, page.bars.length, lines, line ? undefined : layout.steps);
  return {...page, notes};
}

/** 0 for the notes, and a number for each line of tablature. A rhythm that is read wrong in one must not move the steps of another. */
const lineOf = ({lines}: PageScore, {part}: Note) => lines === undefined ? 0 : Math.max(0, part - lines + 1);

function placeLine(notes: Note[], bars: number, lines: number[][], known: Layout["steps"]) {
  for (let bar = 0; bar < bars; bar++) {
    const steps = stepsOf(notes.filter(n => n.bar === bar)), starts = steps.map(([, together]) => together);
    const [left, right] = lines[bar];
    const seen = steps.map(([at, together]) => known?.[bar]?.[at] ?? middle(together)).map(x => x === null ? null : Math.min(Math.max(x, left), right));
    const xs = fill(seen, left, right);
    for (let i = 1; i < xs.length; i++) xs[i] = Math.max(xs[i], xs[i - 1] + APART);
    starts.forEach((together, i) => {
      const x = Math.min(xs[i], right - APART * (xs.length - 1 - i));  // room for the later ones
      for (const note of together) note.x = x;
    });
  }
}

/**
 * Places the notes of a corrected page. `placed` is the page before, and `seen` has the places as homr gave them. A step stays where it
 * was, and a note that now starts with another one stands there too. Alone it stands where homr saw it: its old step can be another's.
 */
export function placeCorrected(page: PageScore, placed: PageScore, seen: PageScore, layout: Layout): PageScore {
  if (page === placed) return page;
  const before = new Map(placed.notes.map(note => [note.source, note.at])), xs = new Map(seen.notes.map(({source, x}) => [source, x]));
  const stepOf = (note: Note) => `${lineOf(page, note)} ${note.bar} ${note.at}`;
  const stays = ({source, at, graceTo}: Note) => graceTo === undefined && before.get(source) === at;
  const steps = Map.groupBy(page.notes, stepOf), known = new Set([...steps].flatMap(([step, notes]) => notes.some(stays) ? [step] : []));
  const notes = page.notes.map(note => stays(note) ? note : {...note, x: known.has(stepOf(note)) ? null : xs.get(note.source) ?? null});
  return placeSteps({...page, notes}, {...layout, steps: undefined});
}

/** The notes of a bar that start together, by their time. */
export const stepsOf = (notes: Note[]) => [...Map.groupBy(notes, n => n.at)].sort(([a], [b]) => a - b);

/** Where homr saw the notes of a step. Grace notes stand before their step, so they count only where there is nothing else. */
export function seenAt(notes: Note[]): number[] {
  const main = notes.filter(n => n.graceTo === undefined);
  return (main.length ? main : notes).flatMap(n => n.x ?? []);
}

function middle(notes: Note[]) {
  const xs = seenAt(notes).sort((a, b) => a - b);
  return xs.length ? xs[(xs.length - 1) >> 1] : null;
}

/** Puts the unknown positions evenly between the known ones, or the bar lines. */
function fill(xs: (number | null)[], left: number, right: number): number[] {
  const known = [[-1, left], ...xs.flatMap((x, i) => x === null ? [] : [[i, x]]), [xs.length, right]];
  return known.slice(1).flatMap(([to, b], k) => {
    const [from, a] = known[k];
    return Array.from({length: to - from}, (_, i) => a + (b - a) * (i + 1) / (to - from));
  }).slice(0, xs.length);
}
