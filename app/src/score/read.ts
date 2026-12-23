// Reads homr's MusicXML of one page.
import {placeSteps} from "./places.ts";
import {english} from "../text/english.ts";
import {ScoreError, TICKS, type Bar, type Layout, type Meter, type Note, type PageScore, type Row} from "./types.ts";

export {ScoreError};

const SEMITONES = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};

export const midi = (n: Pick<Note, "step" | "alter" | "octave">) => 12 * (n.octave + 1) + SEMITONES[n.step] + n.alter;

const text = (el: Element, selector: string) => el.querySelector(selector)?.textContent ?? "";

/** What one bar collects from all parts. Times stay unrounded until the end, so that they don't drift. */
interface Draft {
  end: number;
  meter: Meter | null;
  repeatStart: boolean;
  repeatEnd: number;
  endingStart: number[];
  endingStop: boolean;
}

export function readPage(xml: string, layout: Layout): PageScore {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new ScoreError(english("not readable as XML"));
  const parts = [...doc.querySelectorAll("score-partwise > part")];
  if (!parts.some(part => part.querySelector("measure"))) throw new ScoreError(english("no part with a bar"));

  const drafts: Draft[] = [], notes: Note[] = [], pedal: PageScore["pedal"] = [];
  const rows = rowsOf(parts);
  parts.forEach((part, p) => {
    let divisions = 1;
    part.querySelectorAll(":scope > measure").forEach((measure, bar) => {
      const draft = drafts[bar] ??= {end: 0, meter: null, repeatStart: false, repeatEnd: 0, endingStart: [], endingStop: false};
      let now = 0, previous = 0;  // the next note's start, and the last one's for its chord
      const ticks = (el: Element, selector: string) => Number(text(el, selector)) * TICKS / divisions;
      for (const el of measure.children) {
        if (el.tagName === "attributes") {
          divisions = Number(text(el, "divisions")) || divisions;
          draft.meter ??= meterOf(el);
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
          draft.end = Math.max(draft.end, end);
          const pitch = el.querySelector("pitch");
          if (!pitch) continue;
          const staff = Number(text(el, "staff")) || 1, at = Math.round(start);
          notes.push({
            id: 0, bar, at, length: Math.round(end) - at, row: rows[p](staff), staff,
            step: text(pitch, "step") as Note["step"], alter: Number(text(pitch, "alter")), octave: Number(text(pitch, "octave")),
            tieStart: el.querySelector(`tie[type="start"], tied[type="start"]`) !== null,
            tieStop: el.querySelector(`tie[type="stop"], tied[type="stop"]`) !== null,
            ...(grace && {graceTo: at}),
            x: placeOf(el, layout),
          });
        }
      }
    });
  });

  notes.sort((a, b) => a.bar - b.bar || a.at - b.at);
  notes.forEach((note, id) => note.id = id);
  pedal.sort((a, b) => a.bar - b.bar || a.at - b.at);
  return placeSteps({bars: barsOf(drafts), notes, pedal}, layout);
}

/** For each part the row of each of its staves. */
function rowsOf(parts: Element[]): ((staff: number) => Row)[] {
  const staves = parts.map(part => Math.max(1, ...[...part.querySelectorAll("staves, staff")].map(el => Number(el.textContent))));
  let voices = 0;
  return staves.map(count => {
    if (count > 1) return staff => staff === 1 ? "R" : "L";
    const row: Row = parts.length === 1 ? "R" : `V${++voices}`;
    return () => row;
  });
}

/** Null without a time signature of a whole number of beats over a note value from a whole to a 32nd. */
function meterOf(attributes: Element): Meter | null {
  const time = attributes.querySelector("time");
  if (!time || time.querySelectorAll("beats").length !== 1) return null;
  const beats = Number(text(time, "beats")), beatType = Number(text(time, "beat-type"));
  return Number.isInteger(beats) && beats > 0 && [1, 2, 4, 8, 16, 32].includes(beatType) ? {beats, beatType} : null;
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
  let inForce: Meter = {beats: 4, beatType: 4};  // for an empty bar before any time signature
  const bars = drafts.map(draft => {
    inForce = draft.meter ?? inForce;
    return {
      length: Math.round(draft.end) || inForce.beats * 4 * TICKS / inForce.beatType, meter: draft.meter,
      repeatStart: draft.repeatStart, repeatEnd: draft.repeatEnd, endings: [] as number[],
    };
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
function placeOf(note: Element, layout: Layout) {
  for (const node of note.childNodes) {
    const found = node.nodeType === Node.COMMENT_NODE && /imgpos:\s*([\d.]+)/.exec(node.textContent!);
    if (found) return Number(found[1]) / layout.width;
  }
  return null;
}
