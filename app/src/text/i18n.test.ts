import {afterEach, describe, expect, test, vi} from "vitest";
import de from "./de.ts";
import fr from "./fr.ts";
import it from "./it.ts";
import {followLanguage, language, pickLanguage, t} from "./i18n.svelte.ts";

afterEach(() => {
  followLanguage(() => "en");
  vi.restoreAllMocks();
});

test("values are filled into the text", () => {
  expect(t("Page {page} of {title}", {page: 1, title: "Für Elise"})).toBe("Page 1 of Für Elise");
  expect(t("{a}, {b}", {a: "{b}", b: 0})).toBe("{b}, 0");
});

test("the first of the browser's languages that the app has is taken, unless the user chose one", () => {
  expect(pickLanguage("auto", ["de-CH", "en"])).toBe("de");
  expect(pickLanguage("auto", ["rm", "fr-CH"])).toBe("fr");
  expect(pickLanguage("auto", ["ja"])).toBe("en");
  expect(pickLanguage("it", ["de-CH"])).toBe("it");
});

test("the texts follow the choice, and with automatic the browser again", () => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["fr-CH"]);
  let choice: "auto" | "de" = "de";
  followLanguage(() => choice);
  expect([language(), t("Bar {bar}, step {step}", {bar: 3, step: 1})]).toEqual(["de", "Takt 3, Schritt 1"]);
  choice = "auto";
  expect([language(), t("Right")]).toEqual(["fr", "Droite"]);
  expect(t("not translated {x}", {x: 1})).toBe("not translated 1");
});

describe("the translations", () => {
  const files = import.meta.glob<string>(["../**/*.{ts,svelte}", "!../**/*.test.ts", "!./*.ts"], {query: "?raw", import: "default", eager: true});
  const code = Object.values(files).join("\n");
  const used = [...new Set([...code.matchAll(/\b(?:t|english)\(\s*("(?:[^"\\]|\\.)*")/g)].map(([, text]) => JSON.parse(text) as string))].sort();
  const values = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(([value]) => value).sort();

  test("t() gets a text in quotes or a variable, whose texts are marked with english()", () => {
    expect(used.length).toBeGreaterThan(50);
    expect([...code.matchAll(/\bt\((?!\s*"|\))[^)]*\)?/g)].map(([call]) => call).filter(call => !/^t\([\w.]+[,)]/.test(call))).toEqual([]);
  });

  test.each([["German", de], ["French", fr], ["Italian", it]])("%s has every text with its values, and nothing else", (_, texts) => {
    expect(Object.keys(texts).sort()).toEqual(used);
    for (const [english, text] of Object.entries(texts)) expect([english, values(text)]).toEqual([english, values(english)]);
  });

  test("punctuation is part of the texts, as French has a no-break space before a colon", () => {
    expect([...code.matchAll(/\bt\([^)]*\)+\}\s*[:;.!?].*/g)].map(([text]) => text)).toEqual([]);
    expect(Object.values(fr).filter(text => /[^\u00a0][:;!?]/.test(text))).toEqual([]);
  });

  test("the law differs by country, so no text speaks of fair use", () => {
    expect([...used, ...[de, fr, it].flatMap(texts => Object.values(texts))].filter(text => /fair[ -]use/i.test(text))).toEqual([]);
  });

  test("German is written as in Switzerland", () => {
    expect(Object.values(de).filter(text => /[ß„“”]/.test(text))).toEqual([]);
  });
});
