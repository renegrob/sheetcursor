// Writes the notes that the app plays as a MusicXML 4.0 score, for notation programs. Each voice is a part; the instrument
// is one part, with a staff for each hand.
import {INSTRUMENTS, SOUNDS, type Instrument, type SoundId} from "../instruments/instruments.ts";
import {midi} from "../score/read.ts";
import {TICKS, type Clef, type Row} from "../score/types.ts";
import {tempoUnit} from "../timeline/beats.ts";
import type {TimedBar, TimedNote, Timeline} from "../timeline/timeline.ts";
import {voiceName, voicesAndHands} from "./rows.ts";
import {groupMarks, SHORTEST, valuesOf, type Value} from "./values.ts";

export interface About { title: string; composer?: string; tempo: number; instrument?: Instrument; sound?: SoundId }  // tempo: quarter notes per minute

/** Notes that start and end together within one bar; a grace note is alone, and ends where it starts. */
interface Chord { from: number; to: number; notes: TimedNote[] }
/** Something in a voice. `value` as in groupMarks(), which gives `mark`. */
interface Item { value: Value | null | undefined; xml: (mark: string) => string }

const tag = (name: string, content: string | number) => `<${name}>${content}</${name}>`;

/** Also without the characters that XML doesn't allow. */
const escaped = (text: string) => text.replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
  .replace(/[&<>]/g, char => `&#${char.charCodeAt(0)};`);

/** `pedal`: from when to when it is down, one after the other. */
export function musicXml({title, composer, tempo, instrument = INSTRUMENTS.piano, sound = instrument.sounds[0]}: About, t: Timeline, pedal: [number, number][]): string {
  const {voices, hands} = voicesAndHands(t);
  const parts = [...voices.map((row, i) => ({name: voiceName(voices, i), rows: [row]})), ...(hands.length ? [{name: instrument.name, rows: hands}] : [])];
  const written = parts.map(({rows}, i) =>
    `<part id="P${i + 1}">\n${partOf(t, rows, i ? "" : tempoMark(t, tempo), rows === hands ? pedal : [], rows === hands ? instrument.lower : 0)}\n</part>`);
  // programs play a piano if nothing else is said
  const player = (id: string) => SOUNDS[sound].program ? `<score-instrument id="${id}">${tag("instrument-name", instrument.name)}</score-instrument>` +
    `<midi-instrument id="${id}">${tag("midi-program", SOUNDS[sound].program + 1)}</midi-instrument>` : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
<work>${tag("work-title", escaped(title))}</work>
<identification>${composer ? `<creator type="composer">${escaped(composer)}</creator>` : ""}<encoding><software>SheetCursor</software></encoding></identification>
<part-list>${parts.map(({name, rows}, i) => `<score-part id="P${i + 1}">${tag("part-name", name)}${rows === hands ? player(`P${i + 1}-I1`) : ""}</score-part>`).join("")}</part-list>
${written.join("\n")}
</score-partwise>
`;
}

/** With plain clefs, and the notes as they look under them: how far it sounds lower is said for the whole part. */
const asWritten = (t: Timeline): Timeline => ({...t,
  notes: t.notes.map(note => ({...note, octave: note.octave - Math.min(0, note.clefOctave ?? 0)})),
  bars: t.bars.map(bar => ({...bar, printed: {...bar.printed, clefs: bar.printed.clefs.map(clef => ({...clef, octave: Math.max(0, clef.octave)}))}}))});

/** `lower`: how many semitones lower than written it sounds. */
function partOf(piece: Timeline, rows: Row[], tempo: string, pedal: [number, number][], lower: number): string {
  const t = lower ? asWritten(piece) : piece;
  const chords = rows.map(row => chordsOf(t, row)), clefs = rows.map((row, i) => clefsOf(t, row, rows.length > 1 ? i + 1 : 0));
  const times = timesOf(t.bars);
  let key: number | null = null;
  return t.bars.map((bar, b) => {
    const signs = [
      b ? "" : tag("divisions", TICKS),
      bar.printed.key === null || bar.printed.key === key ? "" : tag("key", tag("fifths", key = bar.printed.key)),
      times[b] === times[b - 1] ? "" : times[b],
      b || rows.length === 1 ? "" : tag("staves", rows.length),
      ...clefs.flatMap(all => all[b].filter(clef => clef.at === 0).map(clef => clef.xml)),
      b || !lower ? "" : tag("transpose", tag("chromatic", -(lower % 12) || 0) + tag("octave-change", -Math.floor(lower / 12))),
    ].join("");
    const music = rows.flatMap((_, i) => {
      const later = clefs[i][b].filter(clef => clef.at > 0), voices = voicesOf(chords[i][b]);
      return voices.map((voice, v) => {
        // voices 1 to 4 are on the first staff and 5 to 8 on the second, as programs expect; more are rare
        const place = tag("voice", 1 + 4 * i + v % 4 + 8 * Math.floor(v / 4)), staff = rows.length > 1 ? tag("staff", i + 1) : "";
        return voiceOf(bar, voice, place, staff, v === 0, v === 0 ? later : []);
      });
    }).join(tag("backup", tag("duration", bar.length)));
    return `<measure number="${bar.number}"${bar.number ? "" : ` implicit="yes"`}>${leftLine(t.bars, b)}${signs && tag("attributes", signs)}` +
      `${b ? "" : tempo}${pedalMarks(pedal, bar, rows.length)}${music}${rightLine(t.bars, b)}</measure>`;
  }).join("\n");
}

function tempoMark(t: Timeline, tempo: number): string {
  const unit = tempoUnit(t.bars[0]?.meter ?? {beats: 4, beatType: 4}), [type, dot] = unit.note === "dotted-quarter" ? ["quarter", "<beat-unit-dot/>"] : [unit.note, ""];
  return `<direction placement="above"><direction-type>${tag("metronome", tag("beat-unit", type) + dot + tag("per-minute", Math.round(tempo * TICKS / unit.ticks)))}` +
    `</direction-type><sound tempo="${Number(tempo.toFixed(3))}"/></direction>`;
}

/** For each bar the time signature. One that isn't printed is marked so; where there is none so far, it is the 4/4 that the app counts with. */
function timesOf(bars: TimedBar[]): string[] {
  let known = false;
  return bars.map(({meter, printed}) => {
    known ||= printed.meter !== null;
    return `<time${known && !meter.guessed ? "" : ` print-object="no"`}>${tag("beats", meter.beats)}${tag("beat-type", meter.beatType)}</time>`;
  });
}

/** For each bar the clefs that are new there. The first bar has one in any case: the usual one,
 * unless the staff starts later, with its own. `number` is the staff's, or 0 if it is the only one. */
function clefsOf(t: Timeline, row: Row, number: number): {at: number; xml: string}[][] {
  const write = ({sign, line, octave}: Pick<Clef, "sign" | "line" | "octave">) => `<clef${number ? ` number="${number}"` : ""}>` +
    `${tag("sign", sign)}${line ? tag("line", line) : ""}${octave ? tag("clef-octave-change", octave) : ""}</clef>`;
  const found = t.bars.map(({page, length, printed}) => {
    const part = t.rows[page].findIndex(staves => staves.includes(row)), staff = (t.rows[page][part]?.indexOf(row) ?? -1) + 1;
    return printed.clefs.filter(clef => clef.part === part && clef.staff === staff)
      .map(clef => ({at: Math.min(clef.at, length), xml: write(clef)})).sort((a, b) => a.at - b.at);
  });
  if (found[0] && !found[0].some(clef => clef.at === 0)) {
    const usual = write(row === "L" ? {sign: "F", line: 4, octave: 0} : {sign: "G", line: 2, octave: 0});
    const b = found.findIndex(clefs => clefs.length), first = b < 0 ? Infinity : t.bars[b].start + found[b][0].at;
    const early = b < 0 || t.notes.some(note => note.row === row && note.start < first);
    found[0].unshift({at: 0, xml: early ? usual : found[b][0].xml});
  }
  let last = "";
  return found.map(clefs => clefs.filter(({xml}) => {
    const isNew = xml !== last;
    last = xml;
    return isNew;
  }));
}

/** For each bar the chords of a row, in order. A note that goes on over a bar line is in each of its bars. */
function chordsOf(t: Timeline, row: Row): Chord[][] {
  const bars = t.bars.map((): Chord[] => []);
  for (const note of t.notes) {
    if (note.row !== row) continue;
    if (note.graceTo !== undefined) {
      bars[note.bar].push({from: note.start, to: note.start, notes: [note]});
      continue;
    }
    for (let b = note.bar; b < bars.length && t.bars[b].start < note.end; b++) {
      const from = Math.max(note.start, t.bars[b].start), to = Math.min(note.end, t.bars[b].start + t.bars[b].length);
      // a pitch that sounds twice stays two notes, in two voices
      const chord = bars[b].find(c => c.from === from && c.to === to && c.from < c.to && !c.notes.some(n => midi(n) === midi(note)));
      if (chord) chord.notes.push(note);
      else bars[b].push({from, to, notes: [note]});
    }
  }
  return bars.map(chords => chords.sort((a, b) => a.from - b.from));
}

const top = (chord: Chord) => Math.max(...chord.notes.map(midi));
const last = (voice: Chord[]) => top(voice.at(-1)!);
const nearest = (voices: Chord[][], chord: Chord) =>
  voices.reduce((a, b) => Math.abs(last(b) - top(chord)) < Math.abs(last(a) - top(chord)) ? b : a);

/** What overlaps goes to another voice, and each voice goes on where it is nearest. The highest is the first; there is always one. */
function voicesOf(chords: Chord[]): Chord[][] {
  const voices: Chord[][] = [];
  for (const [from, together] of Map.groupBy(chords, chord => chord.from)) {
    const graces = together.filter(chord => chord.to === from), main = together.filter(chord => chord.to > from).sort((a, b) => top(b) - top(a));
    let free = voices.filter(voice => voice.at(-1)!.to <= from).sort((a, b) => last(b) - last(a));
    const started = main.map((chord, i) => {
      // when all that are free are needed, they stay in their order
      const voice = !free.length ? [] : main.length - i >= free.length ? free[0] : nearest(free, chord);
      if (!voice.length) voices.push(voice);
      free = free.filter(other => other !== voice);
      voice.push(chord);
      return voice;
    });
    if (!graces.length) continue;
    // together in one voice, or their order would be lost
    if (started.length) nearest(started, graces.at(-1)!).splice(-1, 0, ...graces);
    else if (free.length) nearest(free, graces[0]).push(...graces);
    else voices.push(graces);
  }
  const height = (voice: Chord[]) => voice.reduce((sum, chord) => sum + top(chord), 0) / voice.length;
  return voices.length ? voices.sort((a, b) => height(b) - height(a)) : [[]];
}

/** A voice from the start of its bar to the end. Only the `first` of a staff shows its rests, and has the clefs within the bar. */
function voiceOf(bar: TimedBar, chords: Chord[], voice: string, staff: string, first: boolean, clefs: {at: number; xml: string}[]): string {
  const items: Item[] = [], end = bar.start + bar.length, waiting = [...clefs];
  let now = bar.start;

  const add = (item: Item, ticks: number) => {
    items.push(item);
    now += ticks;
    // a clef within a note is written after it, by going back
    while (waiting.length && bar.start + waiting[0].at <= now) {
      const {at, xml} = waiting.shift()!, back = now - bar.start - at, move = tag("duration", back), clef = tag("attributes", xml);
      items.push({value: undefined, xml: () => back ? tag("backup", move) + clef + tag("forward", move) : clef});
    }
  };
  const rest = (until: number) => {
    if (first) return addRests(until);
    // Another voice's gaps stay empty. But a group needs all of its notes, so in its beat there are rests that aren't shown.
    const from = now - bar.start, to = until - bar.start;
    const open = from % SHORTEST ? Math.min(to, Math.ceil(from / TICKS) * TICKS) : from;
    const close = to % SHORTEST ? Math.max(open, Math.floor(to / TICKS) * TICKS) : to;
    addRests(bar.start + open);
    if (close > open) add({value: null, xml: () => tag("forward", tag("duration", close - open))}, close - open);
    addRests(until);
  };
  const addRests = (until: number) => {
    for (const value of valuesOf(now - bar.start, until - now)) {
      add({value, xml: mark => (first ? "<note>" : `<note print-object="no">`) + `<rest/>${lengthOf(value, voice)}${staff}${notations([], mark)}</note>`}, value.ticks);
    }
  };

  if (!chords.length) {
    const whole = `<rest measure="yes"/>${tag("duration", bar.length)}${voice}${staff}`;
    add({value: null, xml: () => tag("note", whole)}, bar.length);
  }
  for (const {from, to, notes} of chords) {
    rest(from);
    if (from === to) {
      add({value: undefined, xml: () => tag("note", `<grace/>${pitchOf(notes[0])}${voice}${tag("type", "eighth")}${staff}`)}, 0);
      continue;
    }
    for (const value of valuesOf(from - bar.start, to - from)) {
      const start = now, stop = now + value.ticks;
      add({value, xml: mark => notes.map((note, i) => {
        const ties = [...(note.start < start ? ["stop"] : []), ...(note.end > stop ? ["start"] : [])];
        return tag("note", `${i ? "<chord/>" : ""}${pitchOf(note)}${lengthOf(value, voice, ties)}${note.muted ? tag("notehead", "x") : ""}${staff}${notations(ties, i ? "" : mark)}`);
      }).join("")}, value.ticks);
    }
  }
  rest(end);
  const marks = groupMarks(items.map(item => item.value));
  return items.map((item, i) => item.xml(marks[i])).join("");
}

const pitchOf = ({step, alter, octave}: TimedNote) => tag("pitch", tag("step", step) + (alter ? tag("alter", alter) : "") + tag("octave", octave));

const lengthOf = ({ticks, type, dots, group}: Value, voice: string, ties: string[] = []) =>
  `${tag("duration", ticks)}${ties.map(type => `<tie type="${type}"/>`).join("")}${voice}${tag("type", type)}${"<dot/>".repeat(dots)}` +
  (group ? tag("time-modification", tag("actual-notes", group[0]) + tag("normal-notes", group[1])) : "");

const notations = (ties: string[], mark: string) => ties.length || mark ?
  tag("notations", ties.map(type => `<tied type="${type}"/>`).join("") + (mark && `<tuplet type="${mark}"/>`)) : "";

/** All are written at the start of their bar, with their distance from there. */
function pedalMarks(pedal: [number, number][], bar: TimedBar, staff: number): string {
  const end = bar.start + bar.length, inBar = (time: number) => time >= bar.start && time < end;
  return pedal.filter(([from, to]) => to > from).flatMap(([from, to], i, spans) => [
    ...(inBar(from) ? [{time: from, type: spans[i - 1]?.[1] === from ? "change" : "start"}] : []),
    ...(to > bar.start && to <= end && spans[i + 1]?.[0] !== to ? [{time: to, type: "stop"}] : []),
  ]).map(({time, type}) => `<direction placement="below"><direction-type><pedal type="${type}" line="yes"/></direction-type>` +
    `${time > bar.start ? tag("offset", time - bar.start) : ""}${staff > 1 ? tag("staff", staff) : ""}</direction>`).join("");
}

/** An ending goes on in the next bar if that has the same numbers and no repeat sign is between them. */
const goesOn = (bars: TimedBar[], b: number) => !!bars[b] && !!bars[b + 1] && !bars[b].printed.repeatEnd &&
  String(bars[b].printed.endings) === String(bars[b + 1].printed.endings);

function leftLine(bars: TimedBar[], b: number): string {
  const {repeatStart, endings} = bars[b].printed;
  return barline("left", "heavy-light", endings.length && !goesOn(bars, b - 1) ? ending(endings, "start") : "",
    repeatStart ? `<repeat direction="forward"/>` : "");
}

function rightLine(bars: TimedBar[], b: number): string {
  const {repeatEnd, endings} = bars[b].printed;
  return barline("right", "light-heavy", endings.length && !goesOn(bars, b) ? ending(endings, "stop") : "",
    repeatEnd ? `<repeat direction="backward"${repeatEnd === 2 ? "" : ` times="${repeatEnd}"`}/>` : "");
}

const ending = (numbers: number[], type: string) => `<ending number="${numbers.join(", ")}" type="${type}"/>`;

const barline = (location: string, style: string, ending: string, repeat: string) => ending || repeat ?
  `<barline location="${location}">${repeat && tag("bar-style", style)}${ending}${repeat}</barline>` : "";
