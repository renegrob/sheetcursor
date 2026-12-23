// Where the card of the tour stands.
export interface Box { left: number; top: number; right: number; bottom: number }
interface Size { width: number; height: number }
interface Place { left: number; top: number }

const GAP = 14, EDGE = 8;  // pixels to what it leaves free, and to the edge of the screen
const PHONE = 680;

/** Whether the card can stand on some side of the control without covering it. */
export function hasRoom({width, height}: Size, screen: Size, control: Box) {
  return Math.max(control.top, screen.height - control.bottom) >= height + GAP + EDGE ||
    Math.max(control.left, screen.width - control.right) >= width + GAP + EDGE;
}

/** `free`: what the card should not cover, the most important first. The first is the marked control, if there is one.
    `now`: where the card stands; it stays there while it doesn't cover that control. */
export function placeCard({width, height}: Size, screen: Size, free: Box[], now?: Place): Place {
  const covered = ({left, top}: Place) => free.map(box =>
    Math.max(0, Math.min(left + width, box.right) - Math.max(left, box.left)) *
    Math.max(0, Math.min(top + height, box.bottom) - Math.max(top, box.top)));
  const mostLeft = Math.max(EDGE, screen.width - width - EDGE), mostTop = Math.max(EDGE, screen.height - height - EDGE);
  const inside = ({left, top}: Place) => left >= EDGE && left <= mostLeft && top >= EDGE && top <= mostTop;
  if (now && inside(now) && !covered(now)[0]) return now;

  const lefts = [EDGE, mostLeft], tops = [mostTop, EDGE];
  for (const {left, right, top, bottom} of free) {
    lefts.push((left + right - width) / 2, left - GAP - width, right + GAP);
    tops.push((top + bottom - height) / 2, top - GAP - height, bottom + GAP);
  }
  const control = screen.width >= PHONE ? free[0] : undefined;  // on a phone an edge is better than close to the control
  const away = ({left, top}: Place) => control ? Math.hypot(
    Math.max(control.left - left - width, left - control.right, 0), Math.max(control.top - top - height, top - control.bottom, 0)) : 0;
  const cost = (place: Place) => [...covered(place), away(place)];
  const places = tops.flatMap(top => lefts.map(left =>
    ({left: Math.min(Math.max(left, EDGE), mostLeft), top: Math.min(Math.max(top, EDGE), mostTop)})));
  return places.reduce((best, next) => less(cost(next), cost(best)) ? next : best);
}

/** Compares by the first number that differs. */
function less(a: number[], b: number[]) {
  const i = a.findIndex((value, i) => value !== b[i]);
  return i >= 0 && a[i] < b[i];
}
