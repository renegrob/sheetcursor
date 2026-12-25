// Guitar tablature on a page where homr missed a staff. The systems then have different numbers of staves, and homr strings all staves
// into one part, each as a line of its own. So the tab staves become lines too, with a C clef and hardly a note. Where homr finds
// all staves, the tab has a part of its own, which src/score/read.ts leaves out.
import type {RawScan} from "./protocol.ts";

/** What homr would have found on the page without its tab staves: each other staff is a line. Any other page stays as it is. */
export function withoutTab(raw: RawScan): RawScan {
  const doc = new DOMParser().parseFromString(raw.xml, "application/xml"), parts = doc.querySelectorAll("score-partwise > part");
  if (parts.length !== 1) return raw;
  const lines: Element[][] = [[]];  // the bars of each staff: none if homr read none, then its mark stands in the next bar
  for (const measure of parts[0].querySelectorAll(":scope > measure")) {
    for (const _ of measure.querySelectorAll(":scope > print[new-system=yes]")) lines.push([]);
    lines.at(-1)!.push(measure);
  }
  const systemOf = raw.systems.flatMap(({staves}, system) => Array<number>(staves).fill(system));  // for each staff
  let sign: string | null | undefined;  // homr writes a clef only where it changes
  const inC = lines.map(line => (sign = [...line[0]?.querySelectorAll("clef > sign") ?? []].at(-1)?.textContent ?? sign) === "C");
  const music = lines.flatMap((_, staff) => inC[staff] || !lines[staff].length ? [] : [staff]), tab = lines.filter((_, staff) => inC[staff]).flat();
  if (lines.length !== systemOf.length || inC[0] || !tab.length || pitches(tab) >= tab.length) return raw;

  const systems = music.map(staff => staffAlone(raw, staff, raw.systems[systemOf[staff]]));
  if (!systems.every(system => system !== null)) return raw;
  music.forEach((staff, i) => {
    if (staff && !lines[staff - 1].length) dropStrays(lines[staff][0], lines[music[i - 1]]?.[0]);
  });
  lines.forEach((line, staff) => {
    const above = music.findLast(other => other < staff);
    if (inC[staff] && above !== undefined && systemOf[above] === systemOf[staff]) addRepeats(lines[above], line);
  });
  leaveOut(lines, inC);
  const left = (heads: RawScan["heads"]) => heads.filter(({staff}) => music.includes(staff)).map(head => ({...head, staff: music.indexOf(head.staff)}));
  return {
    ...raw, systems, sure: null,  // that counts the notes that are gone
    xml: new XMLSerializer().serializeToString(doc),
    heads: left(raw.heads), ...(raw.far && {far: left(raw.far)}),
    barLines: systems.flatMap(({edge}, system) => raw.barLines
      .filter(line => line.system === systemOf[music[system]] && crosses(line, edge)).map(line => ({...line, system}))),
  };
}

const pitches = (bars: Element[]) => bars.reduce((sum, bar) => sum + bar.querySelectorAll("pitch").length, 0);

/** The staff as a system. Its heads tell where it is between the system's edges; null if it has none. */
function staffAlone({heads}: RawScan, staff: number, {edge, unit}: RawScan["systems"][number]): RawScan["systems"][number] | null {
  const places = heads.filter(head => head.staff === staff).map(({x, y, height}) => {
    const [[, top], [, bottom]] = nearest(edge, x);
    return (y + height * unit / 2 - top) / (bottom - top);  // of its lowest line
  }).sort((a, b) => a - b);
  if (!places.length) return null;
  const place = places[places.length >> 1];
  return {unit, staves: 1, edge: edge.map(([[left, top], [right, bottom]]) => {
    const low = top + place * (bottom - top);
    return [[left, low - 4 * unit], [right, low]];
  })};
}

/** Whether a bar line covers at least half of the staff. */
function crosses({x, top, bottom}: RawScan["barLines"][number], edge: RawScan["systems"][number]["edge"]): boolean {
  const [[, upper], [, lower]] = nearest(edge, x);
  return Math.min(bottom, lower) - Math.max(top, upper) > (lower - upper) / 2;
}

const nearest = (edge: RawScan["systems"][number]["edge"], x: number) => edge.reduce((a, b) => Math.abs(b[0][0] - x) < Math.abs(a[0][0] - x) ? b : a);

/** homr may see a repeat sign only on the tab. With another number of bars nobody knows which bar it belongs to. */
function addRepeats(line: Element[], tab: Element[]) {
  if (line.length !== tab.length) return;
  tab.forEach((bar, i) => {
    for (const repeat of bar.querySelectorAll("barline > repeat")) {
      if (!line[i].querySelector(`repeat[direction=${repeat.getAttribute("direction")}]`)) line[i].append(repeat.parentElement!.cloneNode(true));
    }
  });
}

/** The first bar after staves without bars has their clefs, keys and repeat signs too; its own come last. A repeat that starts there and in the
 * first bar of the line before is a sign of that line, seen on its tab. */
function dropStrays(bar: Element, before?: Element) {
  for (const kind of ["clef", "key"]) for (const stray of [...bar.querySelectorAll(`attributes > ${kind}`)].slice(0, -1)) stray.remove();
  const start = "repeat[direction=forward]";
  if (before?.querySelector(start)) bar.querySelector(start)?.parentElement!.remove();
}

/** homr writes a key only where it changes, so the next line takes over the one of a tab staff. */
function leaveOut(lines: Element[][], inC: boolean[]) {
  let key: Element | null = null;
  lines.forEach((line, staff) => {
    if (inC[staff]) {
      key = line.flatMap(bar => [...bar.querySelectorAll("attributes > key")]).at(-1) ?? key;
      for (const bar of line) bar.remove();
    } else {
      const attributes = line[0]?.querySelector("attributes");
      if (key && attributes && !attributes.querySelector("key")) attributes.prepend(key);
      key = null;
    }
  });
}
