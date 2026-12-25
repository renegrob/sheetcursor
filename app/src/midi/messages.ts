// What a MIDI keyboard says, as far as the app needs it.
/** `time`: of performance.now(), in milliseconds. */
export type KeyEvent = {kind: "down" | "up"; midi: number; time: number} | {kind: "pedal"; down: boolean; time: number};

const PEDAL = 64;  // the number of its controller

/** Null for anything else than keys and the sustain pedal. The low half of the first byte is the channel. */
export function keyEventOf(data: Uint8Array, time: number): KeyEvent | null {
  const [status, number, value] = data;
  if (value === undefined) return null;
  switch (status & 0xF0) {
    case 0x90: return {kind: value ? "down" : "up", midi: number, time};
    case 0x80: return {kind: "up", midi: number, time};
    case 0xB0: return number === PEDAL ? {kind: "pedal", down: value >= 64, time} : null;
    default: return null;
  }
}
