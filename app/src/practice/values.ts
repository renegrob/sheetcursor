// Note values, as the length of a note is written.
import {TICKS} from "../score/types.ts";

export const VALUES = [1, 2, 4, 8, 16, 32] as const;  // whole, half, quarter ...
/** `triplet`: three of them take the time of two. */
export interface Value { value: typeof VALUES[number]; dotted: boolean; triplet: boolean }

/** In ticks. */
export const lengthOf = ({value, dotted, triplet}: Value) => TICKS * 4 / value * (dotted ? 3 / 2 : 1) * (triplet ? 2 / 3 : 1);

/** Null for a length that takes more than one note to write. */
export function valueOf(length: number): Value | null {
  const all = VALUES.flatMap(value => [{value, dotted: false, triplet: false}, {value, dotted: true, triplet: false}, {value, dotted: false, triplet: true}]);
  return all.find(value => lengthOf(value) === length) ?? null;
}
