// Where the band stands for each moment of a page. homr's positions are rough, so they are tidied up.
import {ScoreError, type Layout, type Note, type PageScore} from "./types.ts";

const APART = 0.003;  // the least distance between two moments of a bar

/** Notes that start together share a position, and positions grow within each bar. */
export function placeSteps(page: PageScore, layout: Layout): PageScore {
  const lines = layout.systems.flatMap(system => system.bars.slice(1).map((right, i) => [system.bars[i], right]));
  if (page.bars.length > lines.length) {
    throw new ScoreError(`${page.bars.length} bars, but the layout has only ${lines.length}`);
  }
  const notes = page.notes.map(note => ({...note}));
  page.bars.forEach((_, bar) => {
    const starts = [...Map.groupBy(notes.filter(n => n.bar === bar), n => n.at)].sort(([a], [b]) => a - b).map(([, together]) => together);
    const xs = fill(starts.map(middle), ...lines[bar] as [number, number]);
    starts.forEach((together, i) => {
      if (i) xs[i] = Math.max(xs[i], xs[i - 1] + APART);
      for (const note of together) note.x = xs[i];
    });
  });
  return {...page, notes};
}

function middle(notes: Note[]) {
  const xs = notes.flatMap(n => n.x ?? []).sort((a, b) => a - b);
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
