import type {Locator, Page} from "@playwright/test";
import {existsSync} from "node:fs";
import {SCANNER} from "../scripts/scanner-files.ts";
import {expect, openExample, test} from "./app.ts";

test.use({contextOptions: {reducedMotion: "reduce"}});

const button = (page: Page, name: string) => page.getByRole("button", {name, exact: true});
const list = (page: Page, name: string) => page.getByRole("combobox", {name, exact: true});
const chosen = (list: Locator) => list.locator("option:checked").textContent();
const rightHand = (page: Page) => page.locator(".row[data-row='R'] .note");
const lang = (page: Page) => page.locator("html").getAttribute("lang");
const language = (page: Page) => page.locator("select:has(option[value='fr'])");

async function openIn(page: Page, choice: string) {
  await openExample(page);
  await button(page, "Settings").click();
  await list(page, "Language").selectOption(choice);
}

test("a choice in the settings changes everything at once and is kept", async ({page}) => {
  await openExample(page);
  await expect(language(page)).toBeHidden();
  await button(page, "Settings").click();
  expect(await chosen(list(page, "Language"))).toBe("Automatic");
  await list(page, "Playing order").selectOption("With repeats");
  await list(page, "Language").selectOption("Deutsch");
  await expect(button(page, "Schritt vor")).toBeVisible();
  await expect(button(page, "Info und Lizenzen")).toBeVisible();
  await expect(page.getByRole("img", {name: "Seite 1 von Für Elise"})).toBeVisible();
  await expect(page.getByText("Takt 0, Schritt 1")).toBeVisible();
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "72 Viertelnoten pro Minute");
  expect(await lang(page)).toBe("de");

  await page.reload();
  await button(page, "Einstellungen").click();
  expect(await chosen(list(page, "Sprache"))).toBe("Deutsch");
  expect(await chosen(list(page, "Reihenfolge"))).toBe("Mit Wiederholungen");
  await expect(page).toHaveTitle("SheetCursor");
  await list(page, "Sprache").selectOption("Automatisch");
  expect(await lang(page)).toBe("en");
});

test("note names go with the language until the user picks some", async ({page}) => {
  await openExample(page);
  await expect(rightHand(page)).toHaveText("E5");
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  await expect(rightHand(page)).toHaveText("B4");
  await button(page, "Settings").click();
  await language(page).selectOption("Deutsch");
  await expect(rightHand(page)).toHaveText("H4");
  await language(page).selectOption("Français");
  await expect(rightHand(page)).toHaveText("Si4");
  expect(await chosen(list(page, "Noms des notes"))).toBe("Do, Ré, Mi (Do = C)");
  await language(page).selectOption("Italiano");
  await expect(rightHand(page)).toHaveText("Si4");
  await list(page, "Nomi delle note").selectOption("C, D, E");
  await language(page).selectOption("Deutsch");
  await expect(rightHand(page)).toHaveText("B4");
});

test.describe("in a browser set to Swiss German", () => {
  test.use({locale: "de-CH"});
  test("the app starts in German, also for the reason why a piece can't be shown", async ({page}) => {
    await page.route("**/page-1.musicxml", route => route.fulfill({body: "<nothing"}));
    await page.goto("./#piece/fuer-elise");
    await expect(page.getByRole("alert")).toHaveText("Dieses Stück kann nicht gezeigt werden: nicht als XML lesbar");
    expect(await lang(page)).toBe("de");
  });
});

test("with storage blocked the app opens and a choice lasts for the visit", async ({page}) => {
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", {get() { throw new DOMException("blocked", "SecurityError"); }}));
  await openIn(page, "Italiano");
  await expect(button(page, "Passo avanti")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(language(page)).toBeHidden();
  await button(page, "Impostazioni").click();
  expect(await chosen(language(page))).toBe("Italiano");
});

test("Escape closes one window after the other, and the focus returns to the button that opened it", async ({page}) => {
  await openExample(page);
  await button(page, "Settings").press("Enter");
  await button(page, "About and licences").press("Enter");
  const about = page.getByRole("dialog", {name: "About SheetCursor"}), credits = page.getByRole("dialog", {name: "Credits and licences"});
  await about.getByRole("button", {name: "All credits and licence texts"}).press("Enter");
  await expect(credits).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(credits).toBeHidden();
  await expect(about.getByRole("button", {name: "All credits and licence texts"})).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(about).toBeHidden();
  await expect(button(page, "About and licences")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button(page, "About and licences")).toBeHidden();
  await expect(button(page, "Settings")).toBeFocused();

  await page.keyboard.press("Enter");
  await button(page, "About and licences").click();
  await about.getByRole("button", {name: "Close this window"}).press("Space");
  await expect(about).toBeHidden();
  await expect(button(page, "Play")).toBeVisible();  // the space bar only pressed the button
});

test("the space bar on a focused button plays or pauses and does not press it", async ({page}) => {
  await openExample(page);
  await button(page, "Metronome").focus();
  await page.keyboard.press("Space");
  await expect(button(page, "Pause")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(button(page, "Play")).toBeVisible();
  await expect(button(page, "Metronome")).toHaveAttribute("aria-pressed", "false");
});

test("everything the app uses is credited, with its licence text", async ({page}) => {
  await openExample(page);
  await button(page, "Settings").click();
  await button(page, "About and licences").click();
  const about = page.getByRole("dialog", {name: "About SheetCursor"});
  await expect(about).toContainText("AGPL 3.0, without any warranty");
  await expect(about.getByRole("link", {name: "Source code"})).toHaveAttribute("href", "https://github.com/renegrob/sheetcursor");
  await expect(about.getByRole("link", {name: "Licence text"})).toHaveAttribute("href", "https://github.com/renegrob/sheetcursor/blob/main/LICENSE");
  await about.getByRole("button", {name: "All credits and licence texts"}).click();

  const entry = (name: string | RegExp) => page.getByRole("dialog", {name: "Credits and licences"}).getByRole("listitem")
    .filter({has: page.getByRole("link", {name})});
  for (const [name, facts, licence] of [
    ["SheetCursor", ["AGPL-3.0", "without any warranty"], "GNU AFFERO GENERAL PUBLIC LICENSE"],
    ["Upright Piano KW", ["CC0 1.0", "FreePats"], "CC0 1.0 Universal"],
    [/VCSL/, ["CC0 1.0", "metronome"], "CC0 1.0 Universal"],
    ["Leipzig", ["SIL Open Font License 1.1", "example"], "SIL OPEN FONT LICENSE Version 1.1"],
    [/^svelte /, ["MIT"], "Permission is hereby granted"],
    ["Xpdf", ["Apache-2.0", "PDF.js"], "Copyright 1996-2003 Glyph & Cog, LLC"],
    ["MurmurHash3", ["Apache-2.0", "PDF.js"], "Copyright 2014 Opera Software ASA"],
    ["core-js", ["MIT", "PDF.js"], "Denis Pushkarev"],
    [/^pdfjs-dist /, ["Apache-2.0"], "http://www.apache.org/licenses/"],
  ] as const) {
    for (const fact of facts) await expect(entry(name)).toContainText(fact);
    await expect(entry(name).getByText(licence)).toBeHidden();
    await entry(name).getByText("Licence text").click();
    await expect(entry(name).getByText(licence)).toBeVisible();
  }
  for (const fact of ["Mutopia Project", "Stelios Samelis", "Public domain", "Verovio"]) await expect(entry("Für Elise")).toContainText(fact);
});

const openAbout = async (page: Page) => {
  await page.goto("./");
  await button(page, "Settings").click();
  await button(page, "About and licences").click();
  return page.getByRole("dialog", {name: "About SheetCursor"});
};

test("what the scanner consists of is credited, with the licence texts that come with it, once read also offline", async ({page, context}) => {
  test.skip(!existsSync(SCANNER), "needs scanner/dist, see the README");
  const about = await openAbout(page);
  for (const notice of ["© 2026 the SheetCursor contributors", "Uses homr (https://github.com/liebharc/homr), licensed under AGPL-3.0", "homr model weights by the homr contributors"]) await expect(about).toContainText(notice);
  await about.getByRole("button", {name: "All credits and licence texts"}).click();
  const credits = page.getByRole("dialog", {name: "Credits and licences"});
  const entry = (name: string) => credits.locator("div > ul > li").filter({has: page.getByRole("link", {name, exact: true})});
  const read = async (name: string, title: string, text: string) => {
    await entry(name).getByText(title, {exact: true}).first().click();
    await expect(entry(name).getByText(text).first()).toBeVisible();
  };
  await read("homr", "Licence text: homr-LICENSE_EXCEPTION.md", "Additional permission under section 7");
  await read("homr model weights", "Licence text: cc-by-sa-4.0.txt", "Attribution-ShareAlike 4.0 International");
  await expect(entry("homr model weights")).toContainText("We repackaged the decoder");
  await expect(entry("FFmpeg 4.4.1").getByRole("link", {name: /^FFmpeg-n4.4.1.tar.gz/})).toHaveAttribute("href", /releases\/download\/.+\/FFmpeg-n4.4.1.tar.gz$/);
  await entry("OpenCV 4.11.0").getByText("What is built into it").click();
  const detectors = entry("OpenCV 4.11.0").getByRole("listitem").filter({hasText: "Detectors of faces, eyes and people"});
  await detectors.getByText("Licence text").click();
  for (const holder of ["Intel Corporation", "Joseph Howse", "Hannes Kruppa and Bernt Schiele"]) await expect(detectors).toContainText(holder);
  await entry("Pillow 12.2.0").getByText("What is built into it").click();
  await expect(entry("Pillow 12.2.0")).toContainText("FreeType 2.13.3");
  const zip = await entry("homr").getByRole("link", {name: /^homr_src.zip/}).getAttribute("href");
  expect((await page.request.get(zip!)).headers()["content-length"]).toMatch(/^\d{6}$/);

  await entry("homr").getByText("Licence text: homr-LICENSE_EXCEPTION.md").click();
  await context.setOffline(true);
  await read("homr", "Licence text: homr-LICENSE_EXCEPTION.md", "Additional permission under section 7");
  await read("oemer", "Licence text", "could not be loaded");
});

test("the licence texts are loaded only when they are asked for, and if that fails it says so", async ({page}) => {
  let asked = 0;
  await page.route("**/About-*.js", route => {
    asked++;
    return route.abort();
  });
  await openExample(page);
  await page.waitForLoadState("networkidle");
  expect(asked).toBe(0);
  await expect((await openAbout(page)).getByRole("alert")).toContainText("could not be loaded");
  expect(asked).toBeGreaterThan(0);
});

test("the app tells its version, and whether a newer one is online", async ({page}) => {
  const about = page.getByRole("dialog", {name: "About SheetCursor"}), {version} = await (await page.request.get("./version.json")).json();
  expect(version).toMatch(/^20\d\d-\d\d-\d\d \d\d:\d\d$/);
  await openAbout(page);
  await expect(about).toContainText(`Version ${version}`);
  await expect(about).toContainText("This is the latest version.");

  await page.route("**/version.json", route => route.fulfill({json: {version: "2999-01-01 12:00"}}));
  await openAbout(page);
  await expect(about).toContainText(`Version ${version}`);
  await expect(about).toContainText("Version 2999-01-01 12:00 is online.");
  await expect(about).not.toContainText("This is the latest version.");

  await page.route("**/version.json", route => route.abort());
  await openAbout(page);
  await expect(about).toContainText(`Version ${version}`);
  await expect(about).toContainText("Without a connection the app can't tell whether there is a newer one.");
});
