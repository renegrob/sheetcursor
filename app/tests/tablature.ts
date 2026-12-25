// Draws made-up tablature as it looks in print and in photos, with what homr's scan tells of such a page.
import type {RawScan} from "../src/scanner/protocol.ts";

type Sign = number | "X";
/** `frets`: by string, 1 is the thin one. `beams`: of the stem to its left and right; no stem without it. `half`: a half note's short stem. */
export interface Struck { x: number; frets: Record<number, Sign>; beams?: [number, number]; dot?: "stem" | "number"; tied?: boolean | "thick"; half?: boolean }
export interface Rest { x: number; rest: "whole" | "half" | "quarter" }
export interface Tab { signs: (Struck | Rest)[]; missed?: number[]; stemsBelow?: boolean; repeats?: number[]; arrows?: number[] }
/** `through`: the strings go through the numbers. `apart`: dots stand further from what they belong to. `strokes`: signs for the pick right above the stems. `heavy`: thick beams with little between them. `bend`: how far the middle of the page is lower, in pixels. */
export interface Print { font?: string; through?: boolean; bend?: number; blur?: number; size?: number; paper?: string; strings?: string; apart?: boolean; strokes?: boolean; heavy?: boolean }

export const SPACE = 26, UNIT = 17, LEFT = 60, RIGHT = 1540, WIDTH = 1600;
const BLACK = "#222";

/** Systems of a staff with notes, unless `alone`, and tab staves below it. `bars`: where the bar lines are, for all systems. */
export function drawTablature(systems: Tab[][], bars: number[], {font = "Arial", through = false, bend = 0, blur = 0, size = 0.72, paper = "#fff", strings = BLACK, apart = false, strokes = false, heavy = false}: Print = {}, alone = false) {
  const staffHeight = 5 * SPACE, each = staffHeight + 5 * SPACE, notes = alone ? 0 : 4 * UNIT + 5 * SPACE, system = (tabs: number) => notes + tabs * each + 40;
  const height = systems.reduce((sum, tabs) => sum + system(tabs.length), 80);
  const flat = new OffscreenCanvas(WIDTH, height), c = flat.getContext("2d")!;
  c.fillStyle = paper; c.fillRect(0, 0, WIDTH, height);
  c.fillStyle = c.strokeStyle = BLACK; c.textAlign = "center"; c.textBaseline = "alphabetic";
  const line = (x1: number, y1: number, x2: number, y2: number, width = 2) => { c.lineWidth = width; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  const sag = (x: number) => bend * (1 - ((x - WIDTH / 2) / (WIDTH / 2)) ** 2);
  const scan: Pick<RawScan, "systems" | "barLines"> = {systems: [], barLines: []}, tops: number[] = [];

  let y = 80;
  systems.forEach((tabs, index) => {
    const upper = y;
    if (!alone) {
      for (let i = 0; i < 5; i++) line(LEFT, y + i * UNIT, RIGHT, y + i * UNIT);
      for (const x of bars) { line(x, y, x, y + 4 * UNIT, 3); scan.barLines.push({x, top: y + sag(x), bottom: y + 4 * UNIT + sag(x), system: index}); }
      y += notes;
    }
    for (const {signs, missed = [], stemsBelow, repeats = [], arrows = []} of tabs) {
      const top = y, stringY = (string: number) => top + (string - 1) * SPACE;
      tops.push(top);
      c.strokeStyle = strings;
      for (let i = 1; i <= 6; i++) line(LEFT, stringY(i), RIGHT, stringY(i));
      c.strokeStyle = BLACK;
      line(LEFT, top, LEFT, top + staffHeight, 3);
      c.font = `bold ${SPACE * 1.5}px ${font}`;
      [..."TAB"].forEach((letter, i) => c.fillText(letter, LEFT + 32, top + SPACE * (1.8 + 1.35 * i)));
      bars.forEach((x, i) => {
        line(x, top, x, top + staffHeight, 3);
        if (!missed.includes(i)) scan.barLines.push({x, top: top + sag(x), bottom: top + staffHeight + sag(x), system: index});
      });
      for (const x of repeats) {
        line(x, top, x, top + staffHeight, 9);
        line(x + 10, top, x + 10, top + staffHeight);
        for (const row of [2, 4]) { c.beginPath(); c.arc(x + 20, stringY(row) + SPACE / 2 , 4, 0, 7); c.fill(); }
      }
      c.font = `bold ${SPACE * size / 0.72}px ${font}`;
      for (const x of arrows) { c.lineWidth = 2; c.beginPath(); c.moveTo(x, stringY(2)); c.quadraticCurveTo(x + 30, stringY(2), x + 34, top - 40); c.stroke(); }
      const [near, far] = stemsBelow ? [staffHeight + SPACE * 0.55, staffHeight + SPACE * 2.2] : [-SPACE * 0.55, -SPACE * 2.2], inwards = stemsBelow ? -1 : 1;
      signs.forEach((sign, i) => {
        const {x} = sign;
        if ("rest" in sign) {
          const middle = stringY(3);
          if (sign.rest === "quarter") {
            c.lineWidth = 6; c.beginPath(); c.moveTo(x - 4, middle - 14); c.lineTo(x + 5, middle); c.lineTo(x - 4, middle + 12); c.lineTo(x + 6, middle + 26);
            c.quadraticCurveTo(x - 10, middle + 20, x + 1, middle + 38); c.stroke();
          } else c.fillRect(x - 9, sign.rest === "whole" ? middle + 1 : middle + SPACE - 10, 18, 10);
          return;
        }
        for (const [string, fret] of Object.entries(sign.frets)) {
          const text = String(fret), wide = c.measureText(text).width, at = stringY(Number(string));
          if (!through) { c.fillStyle = paper; c.fillRect(x - wide / 2 - 2, at - 11, wide + 4, 22); c.fillStyle = BLACK; }
          c.fillText(text, x, at + SPACE * size / 2);
          if (sign.dot === "number") { c.beginPath(); c.arc(x + wide / 2 + (apart ? 9 : 5), at - (apart ? 12 : 7), 2.6, 0, 7); c.fill(); }
          if (sign.tied) { c.lineWidth = 2; c.beginPath(); const from = signs[i - 1].x; c.ellipse((from + x) / 2, at + 4, (x - from) / 2 - wide / 2, 6, 0, 0.2, 2.94); c.stroke(); if (sign.tied === "thick") c.fill(); }
        }
        if (!sign.beams) return;
        line(x, top + (sign.half ? near - inwards * SPACE * 0.75 : near), x, top + far);
        if (sign.dot === "stem") { c.beginPath(); c.arc(x + (apart ? 14 : 9), top + near + inwards * (apart ? 4 : -4), 3, 0, 7); c.fill(); }
        if (strokes) { const from = top + far - inwards * 7, to = from - inwards * 16; line(x - 8, from, x - 8, to, 5); line(x - 10, to, x + 10, to, 5); line(x + 8, from, x + 8, to, 5); }
        const beam = (from: number, to: number, count: number) => { for (let n = 0; n < count; n++) line(from, top + far + inwards * (3 + 11 * n), to, top + far + inwards * (3 + 11 * n), heavy ? 8 : 6); };
        const next = signs[i + 1], after = next && "beams" in next && next.beams ? next : null, [left, right] = sign.beams, joined = after ? Math.min(right, after.beams![0]) : 0;
        if (after) beam(x, after.x, joined);
        const extra = (count: number, done: number, side: number) => { for (let n = done; n < count; n++) line(x, top + far + inwards * (3 + 11 * n), x + side * 14, top + far + inwards * (3 + 11 * n), heavy ? 8 : 6); };
        extra(right, joined, 1);
        const before = signs[i - 1], given = before && "beams" in before && before.beams ? Math.min(before.beams[1], left) : 0;
        extra(left, given, -1);
      });
      y += each;
    }
    const lower = tabs.length ? tops.at(-1)! + staffHeight : upper + 4 * UNIT;
    scan.systems.push({unit: UNIT, staves: tabs.length + (alone ? 0 : 1), edge: Array.from({length: 9}, (_, i) => {
      const x = LEFT + (RIGHT - LEFT) * i / 8;
      return [[x, upper + sag(x)], [x, lower + sag(x)]];
    })});
    y += 40;
  });

  const page = new OffscreenCanvas(WIDTH, height), p = page.getContext("2d", {willReadFrequently: true})!;
  p.fillStyle = paper; p.fillRect(0, 0, WIDTH, height);
  if (blur) p.filter = `blur(${blur}px)`;
  if (bend) for (let x = 0; x < WIDTH; x += 4) p.drawImage(flat, x, 0, 4, height, x, sag(x), 4, height);
  else p.drawImage(flat, 0, 0);
  const raw: RawScan = {xml: "", width: WIDTH, height, timePrinted: [], heads: [], sure: null, ...scan};
  return {raw, page, picture: p.getImageData(0, 0, WIDTH, height), tops};
}

export const XS = [200, 340, 480, 620, 860, 1020, 1180, 1340];

/** Two bars in each system, with a high E on each beat above the tab lines, as homr would read them. */
export function scanned(systems: Tab[][], xs = XS) {
  const drawn = drawTablature(systems, [800, RIGHT]);
  const xml = systems.map((_, s) => [0, 1].map(bar => `<measure>${bar || !s ? "" : `<print new-system="yes"/>`}${bar || s ? "" :
    `<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>`}${
    xs.slice(4 * bar, 4 * bar + 4).map(x => `<note><!--imgpos: ${x}, 100--><pitch><step>E</step><octave>5</octave></pitch><duration>1</duration></note>`).join("")}</measure>`).join("")).join("");
  return {...drawn, raw: {...drawn.raw, xml: `<score-partwise><part id="P1">${xml}</part></score-partwise>`}};
}
