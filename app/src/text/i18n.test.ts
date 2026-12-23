import {expect, test} from "vitest";
import {t} from "./i18n.svelte.ts";

test("values are filled into the text", () => {
  expect(t("Page {page} of {title}", {page: 1, title: "Für Elise"})).toBe("Page 1 of Für Elise");
  expect(t("{a}, {b}", {a: "{b}", b: 0})).toBe("{b}, 0");
});
