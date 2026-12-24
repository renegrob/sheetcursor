// Lengths in ticks as note values: plain, dotted, or in groups such as triplets.
import {TICKS} from "../score/types.ts";

/** `group`: so many notes in the time of so many, such as [3, 2] in triplets. */
export interface Value { ticks: number; type: string; dots: number; group: readonly [number, number] | null }

const TYPES = ["breve", "whole", "half", "quarter", "eighth", "16th", "32nd", "64th", "128th"];
const GROUPS = [[3, 2], [5, 4], [7, 4]] as const;
export const SHORTEST = TICKS / 32;  // a 128th note; what starts or ends between these is in a group

const LONGEST_FIRST = (a: Value, b: Value) => b.ticks - a.ticks;
const lengths = TYPES.map((type, i) => ({type, ticks: 8 * TICKS / 2 ** i}));
const PLAIN = lengths.flatMap(({type, ticks}) => [1, 1.5, 1.75].map((times, dots): Value => ({ticks: ticks * times, type, dots, group: null})))
  .filter(({ticks}) => ticks % SHORTEST === 0).sort(LONGEST_FIRST);
const GROUPED = GROUPS.flatMap(group => lengths.map(({type, ticks}): Value => ({ticks: ticks * group[1] / group[0], type, dots: 0, group})));
const ALL = [...PLAIN, ...GROUPED].sort(LONGEST_FIRST);
const VALUES = new Map(ALL.map(value => [value.ticks, value]));

/** The note values that make up a length, for a note or rest that starts `from` ticks after the start of its bar. */
export function valuesOf(from: number, ticks: number): Value[] {
  if (!ticks) return [];
  const beat = TICKS - from % TICKS, even = from % SHORTEST === 0;
  const whole = VALUES.get(ticks);
  if (whole && (even || whole.group || ticks <= beat)) return [whole];
  // What starts or ends within a group is parted at the beat, where groups begin and end.
  const first = even && ticks % SHORTEST === 0 ? PLAIN.find(value => value.ticks < ticks)! : within(Math.min(ticks, beat));
  return [first, ...valuesOf(from + first.ticks, ticks - first.ticks)];
}

/** The first note value of a stretch within one beat. */
function within(ticks: number): Value {
  return VALUES.get(ticks) ?? ALL.find(value => value.ticks < ticks && VALUES.has(ticks - value.ticks))
    ?? PLAIN.find(value => value.ticks < ticks) ?? {ticks, type: TYPES.at(-1)!, dots: 0, group: null};
}

/**
 * Where groups start and stop. Programs take the notes of a group for plain ones unless it is marked, and a mark needs
 * all of its notes. `null` is a gap; what has no length, such as a grace note, is `undefined`.
 */
export function groupMarks(values: (Value | null | undefined)[]): ("start" | "stop" | "")[] {
  const marks = values.map((): "start" | "stop" | "" => "");
  let first = -1, sum = 0;
  values.forEach((value, i) => {
    if (value === undefined) return;
    if (first >= 0 && value?.group !== values[first]!.group) first = -1;
    if (!value?.group) return;
    if (first < 0) [first, sum] = [i, 0];
    sum += value.ticks;
    if (!VALUES.has(sum) || VALUES.get(sum)!.group) return;
    [marks[first], marks[i]] = ["start", "stop"];
    first = -1;
  });
  return marks;
}
