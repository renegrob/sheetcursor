// Lines the steps of a scanned line up with its printed note heads. Where homr saw a note is an estimate, which can be off by
// several heads; where it located the heads is exact, but it doesn't tell which note a head belongs to.

const APART = 1;  // heads closer than this, in staff spaces, are one column
const TOO_FAR = 8;  // in staff spaces: a step rather has no column than one this far away

/** The places of the columns of heads, from left to right. */
export function columnsOf(heads: number[], unit: number): number[] {
  const columns: number[][] = [];
  for (const x of heads.toSorted((a, b) => a - b)) {
    const last = columns.at(-1);
    if (last && x - mean(last) < APART * unit) last.push(x);
    else columns.push([x]);
  }
  return columns.map(mean);
}

const mean = (xs: number[]) => xs.reduce((sum, x) => sum + x, 0) / xs.length;

/**
 * The column of each step, or null. `steps` are the places where homr saw the notes of each step. Both are in order, and
 * stay so: of all such pairings this is the one with the shortest distances.
 */
export function match(steps: number[][], columns: number[], unit: number): (number | null)[] {
  // cost[i][j]: of the best pairing of the first i steps with the first j columns
  const cost = [new Array<number>(columns.length + 1).fill(0)];
  const distance = (step: number, column: number) => Math.min(...steps[step].map(x => Math.abs(x - columns[column])));
  for (let i = 1; i <= steps.length; i++) {
    const row = [cost[i - 1][0] + TOO_FAR * unit];
    for (let j = 1; j <= columns.length; j++) {
      row.push(Math.min(cost[i - 1][j] + TOO_FAR * unit, row[j - 1], cost[i - 1][j - 1] + distance(i - 1, j - 1)));
    }
    cost.push(row);
  }
  const found = new Array<number | null>(steps.length).fill(null);
  for (let i = steps.length, j = columns.length; i > 0 && j > 0;) {
    if (cost[i][j] === cost[i][j - 1]) j--;
    else if (cost[i][j] === cost[i - 1][j] + TOO_FAR * unit) i--;
    else found[--i] = columns[--j];
  }
  return found;
}
