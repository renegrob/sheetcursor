import type {Locator, Page} from "@playwright/test";
import {expect, test} from "./app.ts";

test.use({contextOptions: {reducedMotion: "reduce"}});

const button = (page: Page, name: string) => page.getByRole("button", {name, exact: true});
const list = (page: Page, name: string) => page.getByRole("combobox", {name, exact: true});
const chosen = (list: Locator) => list.locator("option:checked").textContent();
const rightHand = (page: Page) => page.locator(".row[data-row='R'] .note");
const lang = (page: Page) => page.locator("html").getAttribute("lang");
const language = (page: Page) => page.locator("select:has(option[value='fr'])");

async function openIn(page: Page, choice: string) {
  await page.goto("./");
  await button(page, "Settings").click();
  await list(page, "Language").selectOption(choice);
}

test("a choice in the settings changes everything at once and is kept", async ({page}) => {
  await page.goto("./");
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
  await page.goto("./");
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
    await page.goto("./");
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
  await page.goto("./");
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
  await page.goto("./");
  await button(page, "Metronome").focus();
  await page.keyboard.press("Space");
  await expect(button(page, "Pause")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(button(page, "Play")).toBeVisible();
  await expect(button(page, "Metronome")).toHaveAttribute("aria-pressed", "false");
});

test("everything the app uses is credited, with its licence text", async ({page}) => {
  await page.goto("./");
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
  ] as const) {
    for (const fact of facts) await expect(entry(name)).toContainText(fact);
    await expect(entry(name).getByText(licence)).toBeHidden();
    await entry(name).getByText("Licence text").click();
    await expect(entry(name).getByText(licence)).toBeVisible();
  }
  for (const fact of ["Mutopia Project", "Stelios Samelis", "Public domain", "Verovio"]) await expect(entry("Für Elise")).toContainText(fact);
});

for (const [choice, settings, about] of [
  ["en", "Settings", "About and licences"], ["de", "Einstellungen", "Info und Lizenzen"],
  ["fr", "Réglages", "À propos et licences"], ["it", "Impostazioni", "Informazioni e licenze"],
]) {
  test(`on a phone everything fits in the width: ${choice}`, async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await openIn(page, choice);
    await page.keyboard.press("Escape");
    await page.getByRole("button", {name: /^(Loop|Boucle|Ripeti)$/}).click();
    await button(page, settings).click();
    await button(page, about).click();
    const outside = await page.evaluate(() => [...document.querySelectorAll("button, select, input, summary, a, h1, h2, dialog, [popover]")]
      .map(el => ({box: el.getBoundingClientRect(), text: el.outerHTML.slice(0, 80)}))
      .filter(({box}) => box.width && (box.left < 0 || box.right > innerWidth)).map(({text}) => text));
    expect(outside).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
}
