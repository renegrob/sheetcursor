// Every text people see or hear goes through here, written in English.
import de from "./de.ts";
import fr from "./fr.ts";
import it from "./it.ts";

const TEXTS: Record<string, Record<string, string>> = {en: {}, de, fr, it};

export type Language = "en" | "de" | "fr" | "it";
export type LanguageChoice = "auto" | Language;

/** The chosen language, or else the first of the wanted ones that the app has. Swiss German counts as German. */
export function pickLanguage(choice: LanguageChoice, wanted: readonly string[]): Language {
  if (choice !== "auto") return choice;
  const known = wanted.map(tag => tag.split("-")[0].toLowerCase()).find(tag => tag in TEXTS);
  return known as Language | undefined ?? "en";
}

let choice = $state.raw<() => LanguageChoice>(() => "auto");

/** From now on the texts are in the language that `source` returns, also when that changes. */
export function followLanguage(source: () => LanguageChoice) { choice = source; }

/** The language of the texts. */
export const language = (): Language => pickLanguage(choice(), navigator.languages);

/** The text in the user's language, or in English if it has no translation, with each {name} replaced by its value. */
export function t(english: string, values: Record<string, string | number> = {}): string {
  return fill(TEXTS[language()][english] ?? english, values);
}

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, name) => String(values[name]));
