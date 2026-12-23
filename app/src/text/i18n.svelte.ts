// Every text people see or hear goes through here, written in English.

/** The language of the texts. */
export const language = () => "en";

/** The text, with each {name} replaced by its value. */
export function t(english: string, values: Record<string, string | number> = {}): string {
  return english.replace(/\{(\w+)\}/g, (_, name) => String(values[name]));
}
