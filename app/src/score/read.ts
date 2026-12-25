// Reads homr's MusicXML of one page.
import {STRINGS} from "../instruments/fingering.ts";
import {correct, type Edit} from "./correct.ts";
import {placeCorrected, placeSteps} from "./places.ts";
import {english} from "../text/english.ts";
import {ScoreError, TICKS, type Bar, type Clef, type Layout, type Meter, type Note, type PageScore, type Rest} from "./types.ts";

export {ScoreError};

const SEMITONES = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};

export const midi = (n: Pick<Note, "step" | "alter" | "octave">) => 12 * (n.octave + 1) + SEMITONES[n.step] + n.alter;

/** When each staff ends, of those that have something in the bar. */
export const staffEnds = ({ends}: Bar): number[] =>
  [...Map.groupBy(ends, ({part, staff}) => `${part} ${staff}`).values()].map(voices => Math.max(...voices.map(({end}) => end)));

/** Whether every staff that has something in the bar lasts as long as the time signature says. */
export const addsUp = (bar: Bar, {beats, beatType}: Meter) => staffEnds(bar).every(end => end === beats * 4 * TICKS / beatType);

const text = (el: Element, selector: string) => el.querySelector(selector)?.textContent ?? "";

/** What one bar collects from all parts. Times stay unrounded until the end, so that they don't drift. */
interface Draft {
  source: number;
  ends: Map<string, Bar["ends"][number]>;
  meter: Meter | null;
  repeatStart: boolean;
  repeatEnd: number;
  endingStart: number[];
  endingStop: boolean;
  key: number | null;
  clefs: Clef[];
}

/** `edits`: what the user has corrected. */
export function readPage(xml: string, layout: Layout, edits: Edit[] = []): PageScore {
  const seen = readNotes(xml, layout.width), placed = placeSteps(seen, layout);
  markUnsure(placed.notes, layout.far);
  setStrings(placed.notes, layout.strings);
  return {...placeCorrected(correct(placed, edits), placed, seen, layout), ...(layout.tab && {tab: true})};
}

/** Where a head stands that homr's model never learned to read, the lowest or highest note is probably meant. */
function markUnsure(notes: Note[], far: Layout["far"] = []) {
  for (const {bar, at, part, staff, low} of far) {
    const there = notes.filter(note => note.bar === bar && note.at === at && note.part === part && note.staff === staff && note.graceTo === undefined);
    const outermost = there.sort((a, b) => midi(a) - midi(b)).at(low ? 0 : -1);
    if (outermost) outermost.unsure = true;
  }
}

const NEAR = 0.012;  // of the picture's width: tablature stands so exactly below its notes

/** What the tablature below the notes says, where it says the same note. A guitar can be written an octave higher than it sounds, or as it sounds. */
function setStrings(notes: Note[], strings: Layout["strings"] = []) {
  for (const {bar, x, string, fret} of strings) {
    const same = notes.filter(note => note.bar === bar && note.string === undefined && [0, 12].includes(midi(note) - STRINGS[string] - fret) && Math.abs(note.x! - x) < NEAR);
    if (same.length) same.reduce((best, note) => Math.abs(note.x! - x) < Math.abs(best.x! - x) ? note : best).string = string;
  }
}

/** The page with the places as homr gave them, for a picture of this width. */
export function readNotes(xml: string, width: number): PageScore {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new ScoreError(english("not readable as XML"));
  const all = [...doc.querySelectorAll("score-partwise > part")];
  if (!all.some(part => part.querySelector("measure"))) throw new ScoreError(english("no part with a bar"));
  const parts = withoutTablature(all);

  const numbers = new Map([...doc.querySelectorAll("score-partwise > part > measure > note")].map((el, i) => [el, numberIn(el) ?? i]));
  const drafts: Draft[] = [], notes: Note[] = [], rests: Rest[] = [], pedal: PageScore["pedal"] = [];
  parts.forEach((part, p) => {
    let divisions = 1;
    part.querySelectorAll(":scope > measure").forEach((measure, bar) => {
      const draft = drafts[bar] ??= {source: numberIn(measure) ?? bar, ends: new Map(), meter: null, repeatStart: false, repeatEnd: 0, endingStart: [], endingStop: false,
        key: null, clefs: []};
      let now = 0, previous = 0;  // the next note's start, and the last one's for its chord
      const ticks = (el: Element, selector: string) => Number(text(el, selector)) * TICKS / divisions;
      for (const el of measure.children) {
        if (el.tagName === "attributes") {
          divisions = Number(text(el, "divisions")) || divisions;
          const meter = meterOf(el);
          if (!draft.meter || (draft.meter.guessed && meter && !meter.guessed)) draft.meter = meter;  // another part may have it printed
          draft.key ??= keyOf(el);
          draft.clefs.push(...clefsOf(el, p, Math.round(now)));
        } else if (el.tagName === "backup") {
          now = Math.max(0, now - ticks(el, "duration"));
        } else if (el.tagName === "forward") {
          now += ticks(el, "duration");
        } else if (el.tagName === "barline") {
          readBarline(el, draft);
        } else if (el.tagName === "direction") {
          const at = Math.max(0, Math.round(now + ticks(el, ":scope > offset")));
          for (const mark of el.querySelectorAll("pedal")) {
            const type = mark.getAttribute("type");
            if (type === "stop" || type === "change") pedal.push({bar, at, down: false});
            if (type === "start" || type === "change") pedal.push({bar, at, down: true});
          }
        } else if (el.tagName === "note") {
          const grace = el.querySelector("grace") !== null;
          const start = !grace && el.querySelector("chord") ? previous : now;
          const end = start + (grace ? 0 : ticks(el, "duration"));
          if (!el.querySelector("chord") && !grace) [previous, now] = [start, end];
          const staff = Number(text(el, "staff")) || 1, voice = Number(text(el, "voice")) || 1, at = Math.round(start);
          const key = `${p} ${staff} ${voice}`;
          draft.ends.set(key, {part: p, staff, voice, end: Math.max(draft.ends.get(key)?.end ?? 0, end)});
          if (el.querySelector("rest")) rests.push({bar, at, part: p, staff, x: placeOf(el, width)});
          const pitch = el.querySelector("pitch"), step = pitch && text(pitch, "step");
          if (!step || !/^[A-G]$/.test(step)) continue;  // an import can have anything there, and downloads are written from it
          notes.push({
            id: 0, source: numbers.get(el)!, bar, at, length: Math.round(end) - at, part: p, staff, voice,
            step: step as Note["step"], alter: Number(text(pitch, "alter")), octave: Number(text(pitch, "octave")),
            tieStart: el.querySelector(`tie[type="start"], tied[type="start"]`) !== null,
            tieStop: el.querySelector(`tie[type="stop"], tied[type="stop"]`) !== null,
            ...(grace && {graceTo: at}),
            x: placeOf(el, width),
            ...(el.querySelector("technical > string") && {string: 6 - Number(text(el, "technical > string"))}),
            ...(el.hasAttribute("unsure") && {unsure: true}), ...(text(el, "notehead") === "x" && {muted: true}),
          });
        }
      }
    });
  });

  notes.sort((a, b) => a.bar - b.bar || a.at - b.at);
  notes.forEach((note, id) => note.id = id);
  pedal.sort((a, b) => a.bar - b.bar || a.at - b.at);
  const lines = parts.findIndex(part => part.id.startsWith("tab"));  // see withTab()
  return {bars: barsOf(drafts), notes, rests, pedal, parts: parts.map(stavesOf), ...(parts.length < all.length && {tab: true}), ...(lines >= 0 && {lines})};
}

/** pageOf() writes the numbers that notes and bars have in the scan as "n12" and "m3". */
const numberIn = (el: Element) => /^[nm](\d+)$/.exec(el.id)?.slice(1).map(Number)[0];

const stavesOf = (part: Element) => Math.max(1, ...[...part.querySelectorAll("staves, staff")].map(el => Number(el.textContent)));

/** homr takes guitar tablature for staves with a C clef and hardly a note. They are left out where another part has notes. */
function withoutTablature(parts: Element[]): Element[] {
  const hasNotes = (part: Element) => part.querySelectorAll("pitch").length >= Math.max(1, part.querySelectorAll("measure").length);
  const onlyC = (part: Element) => {
    const signs = [...part.querySelectorAll("clef > sign")];
    return signs.length > 0 && signs.every(sign => sign.textContent === "C");
  };
  return parts.some(hasNotes) ? parts.filter(part => hasNotes(part) || !onlyC(part)) : parts;
}

function keyOf(attributes: Element): number | null {
  const fifths = text(attributes, "key > fifths");
  return fifths ? Number(fifths) : null;
}

function clefsOf(attributes: Element, part: number, at: number): Clef[] {
  return [...attributes.querySelectorAll("clef")].map(clef => ({
    at, part, staff: Number(clef.getAttribute("number")) || 1, sign: text(clef, "sign") as Clef["sign"],
    line: Number(text(clef, "line")), octave: Number(text(clef, "clef-octave-change")),
  })).filter(({sign}) => /^[A-Za-z]+$/.test(sign));  // as with the notes
}

/** Null without a time signature of a whole number of beats over a note value from a whole to a 32nd. */
function meterOf(attributes: Element): Meter | null {
  const time = attributes.querySelector("time");
  if (!time || time.querySelectorAll("beats").length !== 1) return null;
  const beats = Number(text(time, "beats")), beatType = Number(text(time, "beat-type"));
  return Number.isInteger(beats) && beats > 0 && [1, 2, 4, 8, 16, 32].includes(beatType)
    ? {beats, beatType, ...(time.getAttribute("print-object") === "no" && {guessed: true})} : null;
}

function readBarline(barline: Element, draft: Draft) {
  const repeat = barline.querySelector("repeat");
  if (repeat?.getAttribute("direction") === "forward") draft.repeatStart = true;
  if (repeat?.getAttribute("direction") === "backward") draft.repeatEnd = Number(repeat.getAttribute("times")) || 2;
  for (const ending of barline.querySelectorAll("ending")) {
    if (ending.getAttribute("type") !== "start") draft.endingStop = true;
    else draft.endingStart = (ending.getAttribute("number")?.match(/\d+/g) ?? []).map(Number);
  }
}

function barsOf(drafts: Draft[]): Bar[] {
  const bars = drafts.map(({source, ends, meter, repeatStart, repeatEnd, key, clefs}): Bar => {
    const rounded = [...ends.values()].map(voice => ({...voice, end: Math.round(voice.end)}));
    return {source, length: Math.max(0, ...rounded.map(({end}) => end)), ends: rounded, meter, repeatStart, repeatEnd, endings: [], key, clefs};
  });
  drafts.forEach((draft, first) => {
    if (!draft.endingStart.length) return;
    for (let bar = first; bar <= lastOfEnding(drafts, first); bar++) bars[bar].endings = draft.endingStart;
  });
  return bars;
}

/** homr writes endings without their end: then a repeat sign or the next ending closes them, else they are one bar. */
function lastOfEnding(drafts: Draft[], first: number) {
  for (let bar = first; bar < drafts.length; bar++) {
    const next = drafts[bar + 1];
    if (drafts[bar].endingStop || drafts[bar].repeatEnd || next?.endingStart.length) return bar;
    if (next?.repeatStart) break;
  }
  return first;
}

/** homr notes where it saw each note: a comment "imgpos: X, Y" in pixels of the picture. */
function placeOf(note: Element, width: number) {
  for (const node of note.childNodes) {
    const found = node.nodeType === Node.COMMENT_NODE && /imgpos:\s*([\d.]+)/.exec(node.textContent!);
    if (found) return Number(found[1]) / width;
  }
  return null;
}
