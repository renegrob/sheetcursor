// A piece as a file for other apps, with the notes, tempo and pedal of the practice screen, and in a MIDI file its order.
import {notesOf} from "../library/open.ts";
import type {Library} from "../library/library.svelte.ts";
import {Practice} from "../practice/practice.svelte.ts";
import type {Settings} from "../settings/settings.svelte.ts";
import {midiFile} from "./midi.ts";
import {musicXml} from "./musicxml.ts";

export type Format = "musicxml" | "midi";

/** With the pages whose notes are read. */
export async function fileOf(library: Library, settings: Settings, id: string, format: Format): Promise<File> {
  const {about, pages} = await notesOf(library, id);
  const practice = new Practice({...about, pages: pages.map(page => ({...page, picture: ""}))}, settings);
  const piece = {...about, tempo: practice.tempo, instrument: practice.instrument, sound: practice.soundId}, {timeline, pedalSpans, order} = practice;
  return format === "midi"
    ? new File([midiFile(piece, timeline, pedalSpans, order)], fileName(about.title, "mid"), {type: "audio/midi"})
    : new File([musicXml(piece, timeline, pedalSpans)], fileName(about.title, "musicxml"), {type: "application/vnd.recordare.musicxml+xml"});
}

/** The title without what file systems refuse: some characters, a dot at either end, Windows' own names, and more than 255 bytes. */
export function fileName(title: string, ending: string): string {
  const clean = title.replace(/[\p{Cc}\p{Cs}\\/:*?"<>|]+/gu, " ").replace(/\s+/g, " ");
  const chars = [...clean.replace(/^[\s.]+/, "")];
  while (new TextEncoder().encode(chars.join("")).length > 200) chars.pop();
  const name = chars.join("").replace(/[\s.]+$/, "") || "SheetCursor";
  return `${name}${/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? "_" : ""}.${ending}`;
}

export function save(file: File) {
  const address = URL.createObjectURL(file);
  Object.assign(document.createElement("a"), {href: address, download: file.name}).click();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);  // some browsers read it only after a question
}
