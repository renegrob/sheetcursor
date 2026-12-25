// What the user has corrected on a page. The scan stays as it is, and the edits are applied to its notes one after the other.
import type {Bar, Note, PageScore} from "./types.ts";

type Added = Pick<Note, "source" | "at" | "length" | "part" | "staff" | "voice" | "step" | "alter" | "octave">;

/**
 * Notes and bars are named by their `source`; an added note has one below 0. Edits of one action share `when`, and later ones have
 * a higher one. `string`: of the neck, 0 is the thickest.
 */
export type Edit = {when: number} & (
  | {kind: "pitch"; note: number; step: Note["step"]; alter: number; octave: number; string?: number}
  | {kind: "length"; note: number; length: number}
  | {kind: "move"; note: number; by: number}
  | {kind: "hand"; notes: number[]; hand: "R" | "L"}
  | {kind: "tie"; note: number; start?: boolean; stop?: boolean}
  | {kind: "delete"; note: number}
  | {kind: "add"; note: Added; bar: number; push: number; full?: number}  // push: how much later the notes after it start. full: how long the bar is, if nothing was read in it
  | {kind: "repeat"; bar: number; start?: boolean; times?: number}  // what isn't given stays; times 0: no repeat ends here
  | {kind: "right"; note?: number; bar?: number});  // the user says so

/** A new page; the one given stays as it is. An edit whose note or bar isn't there does nothing. */
export function correct(page: PageScore, edits: Edit[]): PageScore {
  if (!edits.length) return page;
  const bars: Bar[] = page.bars.map(bar => ({...bar, ends: bar.ends.map(end => ({...end}))}));
  let notes: Note[] = page.notes.map(note => ({...note}));
  const noteOf = (source?: number) => notes.find(note => note.source === source);
  const barOf = (source?: number) => bars.findIndex(bar => bar.source === source);

  type Voice = Pick<Note, "bar" | "part" | "staff" | "voice">;
  const inVoice = (a: Voice) => (b: Note) => a.bar === b.bar && a.part === b.part && a.staff === b.staff && a.voice === b.voice;

  function endAt(voice: Voice, change: (end: number) => number) {
    const bar = bars[voice.bar];
    let found = bar.ends.find(end => end.part === voice.part && end.staff === voice.staff && end.voice === voice.voice);
    if (!found) bar.ends.push(found = {part: voice.part, staff: voice.staff, voice: voice.voice, end: 0});
    found.end = change(found.end);
    bar.length = Math.max(...bar.ends.map(({end}) => end));
  }

  /** Moves the notes of a voice that start at a time or later, and its end. */
  function shift(voice: Voice, from: number, by: number, but: Note[] = []) {
    for (const note of notes.filter(inVoice(voice))) {
      if (note.at < from || but.includes(note)) continue;
      note.at += by;
      if (note.graceTo !== undefined) note.graceTo += by;
    }
    endAt(voice, end => end + by);
  }

  function changeLength(note: Note, length: number) {
    const chord = notes.filter(inVoice(note)).filter(({at, length, graceTo}) => at === note.at && length === note.length && graceTo === undefined);
    shift(note, note.at + note.length, length - note.length, chord);
    for (const one of chord) one.length = length;
  }

  function move(note: Note, by: number) {
    const before = notes.filter(inVoice(note)).filter(({at}) => at < note.at).map(({at, length}) => at + length);
    shift(note, note.at, Math.max(by, Math.min(0, Math.max(0, ...before) - note.at)));
  }

  function add(note: Added, bar: number, push: number, full = 0) {
    if (bar < 0 || !(note.staff <= page.parts[note.part])) return;
    const added: Note = {...note, id: 0, bar, tieStart: false, tieStop: false, x: null};
    if (push) shift(added, note.at, push);
    endAt(added, end => Math.max(end, note.at + note.length, full));
    notes.push(added);
  }

  for (const edit of edits) {
    if (edit.kind === "add") {
      add(edit.note, barOf(edit.bar), edit.push, edit.full);
    } else if (edit.kind === "hand") {
      for (const note of notes) if (edit.notes.includes(note.source)) note.hand = edit.hand;
    } else if (edit.kind === "repeat") {
      const bar = bars[barOf(edit.bar)];
      if (bar && edit.start !== undefined) bar.repeatStart = edit.start;
      if (bar && edit.times !== undefined) bar.repeatEnd = edit.times;
    } else {
      const note = noteOf(edit.note), bar = edit.kind === "right" ? bars[barOf(edit.bar)] : undefined;
      if (bar) bar.right = true;
      if (!note) continue;
      if (edit.kind === "pitch") {
        const {step, alter, octave, string} = edit;
        Object.assign(note, {step, alter, octave});
        delete note.muted;
        if (string === undefined) delete note.string;
        else note.string = string;
      } else if (edit.kind === "tie") {
        note.tieStart = edit.start ?? note.tieStart;
        note.tieStop = edit.stop ?? note.tieStop;
        continue;
      } else if (edit.kind === "delete") {
        notes = notes.filter(other => other !== note);
      } else if (note.graceTo === undefined) {  // a grace note has no time of its own
        if (edit.kind === "length") changeLength(note, edit.length);
        if (edit.kind === "move") move(note, edit.by);
      }
      delete note.unsure;
    }
  }
  notes.sort((a, b) => a.bar - b.bar || a.at - b.at);
  notes.forEach((note, id) => note.id = id);
  return {...page, bars, notes};
}

/** Whether something from an import is an edit. */
export function isEdit(value: unknown): value is Edit {
  const edit = value as Record<string, any> | null;
  if (!edit || !whole(edit.when)) return false;
  switch (edit.kind) {
    case "pitch": return whole(edit.note) && isPitch(edit) && (edit.string === undefined || whole(edit.string, 0, 11));
    case "length": return whole(edit.note) && whole(edit.length, 1);
    case "move": return whole(edit.note) && whole(edit.by);
    case "hand": return Array.isArray(edit.notes) && edit.notes.every(note => whole(note)) && ["R", "L"].includes(edit.hand);
    case "tie": return whole(edit.note) && isSwitch(edit.start) && isSwitch(edit.stop);
    case "delete": return whole(edit.note);
    case "add": return whole(edit.bar, 0) && whole(edit.push, 0) && (edit.full === undefined || whole(edit.full, 1)) && isAdded(edit.note);
    case "repeat": return whole(edit.bar, 0) && isSwitch(edit.start) && (edit.times === undefined || edit.times === 0 || whole(edit.times, 2, 8));
    case "right": return (edit.note === undefined || whole(edit.note)) && (edit.bar === undefined || whole(edit.bar, 0));
    default: return false;
  }
}

const whole = (value: unknown, least = -Infinity, most = Infinity) => Number.isSafeInteger(value) && value as number >= least && value as number <= most;
const isSwitch = (value: unknown) => value === undefined || typeof value === "boolean";
const isPitch = ({step, alter, octave}: Record<string, unknown>) =>
  typeof step === "string" && /^[A-G]$/.test(step) && whole(alter, -2, 2) && whole(octave, -1, 10);
const isAdded = (note: Record<string, unknown> | undefined) => !!note && isPitch(note) && whole(note.source, -Infinity, -1) && whole(note.at, 0)
  && whole(note.length, 1) && whole(note.part, 0) && whole(note.staff, 1) && whole(note.voice, 1);
