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
  page.bars.forEach((_, bar) => {
    const steps = stepsOf(notes.filter(n => n.bar === bar)), starts = steps.map(([, together]) => together);
    const [left, right] = lines[bar];
    const seen = steps.map(([at, together]) => layout.steps?.[bar]?.[at] ?? middle(together)).map(x => x === null ? null : Math.min(Math.max(x, left), right));
    const xs = fill(seen, left, right);
    for (let i = 1; i < xs.length; i++) xs[i] = Math.max(xs[i], xs[i - 1] + APART);
    starts.forEach((together, i) => {
      const x = Math.min(xs[i], right - APART * (xs.length - 1 - i));  // room for the later ones
      for (const note of together) note.x = x;
    });
  });
  return {...page, notes};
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
