// Names of notes. They follow the printed sharp or flat, so an E flat is never called D sharp.
import type {Note} from "../score/types.ts";
import type {Language} from "./i18n.svelte.ts";

export type NameStyle = "plain" | "german" | "solfege";
export type Pitch = Pick<Note, "step" | "alter" | "octave">;

/** What the user picked, or else what is usual in the language. */
export const styleFor = (picked: NameStyle | "auto", language: Language): NameStyle =>
  picked === "auto" ? USUAL[language] : picked;

const USUAL: Record<Language, NameStyle> = {en: "plain", de: "german", fr: "solfege", it: "solfege"};
const SOLFEGE = {C: "Do", D: "Re", E: "Mi", F: "Fa", G: "Sol", A: "La", B: "Si"};

const signs = (alter: number) => (alter > 0 ? "♯" : "♭").repeat(Math.abs(alter));

function german({step, alter}: Pitch): string {
  if (step === "B" && alter === -1) return "B";
  const letter = step === "B" ? "H" : step;
  if (alter >= 0) return letter + "is".repeat(alter);
  const flats = "es".repeat(-alter);
  return step === "E" || step === "A" ? letter + flats.slice(1) : letter + flats;  // Es, As
}

export function noteName(pitch: Pitch, style: NameStyle, language: string): string {
  if (style === "german") return german(pitch);
  if (style === "plain") return pitch.step + signs(pitch.alter);
  return (language === "fr" && pitch.step === "D" ? "Ré" : SOLFEGE[pitch.step]) + signs(pitch.alter);
}

/** With the octave: C4 is middle C in every language. */
export const fullName = (pitch: Pitch, style: NameStyle, language: string): string =>
  noteName(pitch, style, language) + pitch.octave;
