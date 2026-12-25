import type {Row} from "../score/types.ts";
import type {Timeline} from "../timeline/timeline.ts";

/** All rows that the piece has staves for, from top to bottom: the voices, then right and left. */
export function voicesAndHands(t: Timeline): {voices: Row[]; hands: Row[]} {
  const all = new Set(t.rows.flat(2));
  return {
    voices: [...all].filter(row => row.startsWith("V")).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))),
    hands: (["R", "L"] as const).filter(row => all.has(row)),
  };
}

export const voiceName = (voices: Row[], i: number) => voices.length > 1 ? `Voice ${i + 1}` : "Voice";
