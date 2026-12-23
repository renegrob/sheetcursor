// The order in which the bars are played. D.S., D.C. and coda jumps are not followed, because homr doesn't report them.
import type {Bar} from "../score/types.ts";

export function playingOrder(bars: Bar[]): number[] {
  const order: number[] = [];
  let back = 0, pass = 1;  // where a repeat goes back to, and which time through this is
  for (let i = 0; i < bars.length; i++) {
    const {repeatStart, repeatEnd, endings} = bars[i];
    // a new repeated section: at its start sign, or after the last ending
    const afterEndings = () => pass > 1 && !endings.length && bars[i - 1].endings.length > 0;
    if (i > back && (repeatStart || afterEndings())) [back, pass] = [i, 1];
    // The first time through, every ending is played: there may be no first one to take instead.
    if (pass > 1 && endings.length && !endings.includes(pass)) continue;
    order.push(i);
    if (!repeatEnd) continue;
    // An ending for the times 1 and 2 goes back twice; also as often as a later ending asks for.
    if (pass < Math.max(repeatEnd, endings.length + 1) || endings.length && comesLater(bars, i, pass + 1)) {
      pass++;
      i = back - 1;
    } else if (!endings.length) [back, pass] = [i + 1, 1];
  }
  return order;
}

/** Whether one of the endings that follow is for this time through. */
function comesLater(bars: Bar[], from: number, pass: number) {
  for (let i = from + 1; i < bars.length && bars[i].endings.length && !bars[i].repeatStart; i++) {
    if (bars[i].endings.includes(pass)) return true;
  }
  return false;
}
