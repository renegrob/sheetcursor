// Puts the lines of tablature into the score of a page: each one with a rhythm of its own as a part, the others as strings for the notes above.
import {STRINGS} from "../instruments/fingering.ts";
import {TICKS, type Layout} from "../score/types.ts";
import type {PageTab, TabChord, TabLine} from "./read.ts";

export const FIRST_ID = 1e6;  // the numbers of its notes begin here, far beyond those of a scan. See Note.source
const UNSURE = 0.75;  // below that, a number is marked
const AROUND = 2.5;  // so many string spaces above and below the strings belong to a line
const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

interface Page { xml: string; layout: Layout }
type Fret = TabChord["frets"][number];

/** The very same page if there is no tablature on it. */
export function withTab(page: Page, tab?: PageTab): Page {
  if (!tab?.lines.length) return page;
  const {systems} = page.layout, own = systems.map((_, system) => tab.lines.filter(line => line.system === system && line.stems)), count = Math.max(0, ...own.map(lines => lines.length));
  const strings = tab.lines.filter(line => !line.stems && systems[line.system])
    .flatMap(line => line.bars.flatMap((chords, i) => chords.flatMap(({x, frets}) => frets.flatMap(({string, fret}) => fret === "X" ? [] : [{bar: firstBar(systems, line.system) + i, x, string: 6 - string, fret}]))));
  const keys = keysIn(page.xml);
  const parts = Array.from({length: count}, (_, i) => partOf(i, systems.flatMap((system, s) => own[s][i]?.bars ?? system.bars.slice(1).map(() => [])), keys, page.layout.width));
  return {
    xml: page.xml.replace("</score-partwise>", `${parts.join("")}</score-partwise>`),
    layout: {...page.layout, tab: true, ...(strings.length && {strings}),
      ...(count && {systems: systems.map((system, s) => ({...system, lines: Array.from({length: count}, (_, i) => own[s][i] ? extentOf(own[s], i) : null)}))})},
  };
}

const firstBar = (systems: Layout["systems"], system: number) => systems.slice(0, system).reduce((sum, {bars}) => sum + bars.length - 1, 0);

/** With its stems, but not into the next line. */
function extentOf(lines: TabLine[], i: number) {
  const {top, bottom} = lines[i], around = AROUND * (bottom - top) / 5, above = lines[i - 1], below = lines[i + 1];
  return {top: Math.max(top - around, above ? (above.bottom + top) / 2 : 0), bottom: Math.min(bottom + around, below ? (bottom + below.top) / 2 : 1)};
}

/** The key in force in each bar, as sharps, or flats below 0. */
function keysIn(xml: string): number[] {
  let key = 0;
  const first = new DOMParser().parseFromString(xml, "application/xml").querySelector("score-partwise > part");
  return [...first?.querySelectorAll(":scope > measure") ?? []].map(measure => key = Number(measure.querySelector("key > fifths")?.textContent ?? key));
}

/** The clef has an 8 below it, so the notes are written as low as they sound. */
function partOf(line: number, bars: TabChord[][], keys: number[], width: number): string {
  const signs = `<attributes><divisions>${TICKS}</divisions><clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef></attributes>`;
  return `<part id="tab${line + 1}">${bars.map((chords, bar) => {
    let now = 0;
    const notes = chords.map((chord, i) => {
      const gap = chord.at - now, goesOn = !!chords[i + 1]?.tied;
      now = chord.at + chord.length;
      return rest(gap) + chord.frets.map((fret, n) => noteOf({...chord, x: chord.x * width}, fret, n > 0, goesOn, (keys[bar] ?? 0) < 0, FIRST_ID * (line + 1) + 1000 * bar + 10 * i + fret.string)).join("");
    }).join("");
    return `<measure>${bar ? "" : signs}${notes}</measure>`;
  }).join("")}</part>`;
}

const rest = (length: number) => length > 0 ? `<forward><duration>${length}</duration></forward>` : "";

/** `id` stays the same as long as the tablature isn't read again. */
function noteOf({x, length, tied}: TabChord, {string, fret, sure}: Fret, chord: boolean, goesOn: boolean, flats: boolean, id: number): string {
  const pitch = STRINGS[6 - string] + (fret === "X" ? 0 : fret), [step, sign] = (flats ? FLATS : SHARPS)[pitch % 12];
  return `<note id="n${id}"${sure < UNSURE ? ` unsure="yes"` : ""}><!--imgpos: ${x}-->${chord ? "<chord/>" : ""}<pitch><step>${step}</step>` +
    `${sign ? `<alter>${sign === "#" ? 1 : -1}</alter>` : ""}<octave>${Math.floor(pitch / 12) - 1}</octave></pitch><duration>${length}</duration>` +
    `${tied ? `<tie type="stop"/>` : ""}${goesOn ? `<tie type="start"/>` : ""}${fret === "X" ? "<notehead>x</notehead>" : ""}` +
    `<notations><technical><string>${string}</string></technical></notations></note>`;
}
