import type {Page} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {expect, openExample, test} from "./app.ts";

test.use({contextOptions: {reducedMotion: "reduce"}});  // the band and the sheet are at their place at once

const row = (page: Page, name: string) => page.getByRole("group", {name, exact: true});
const sheet = (page: Page) => page.getByRole("img", {name: "Page 1 of Für Elise"});

/** The band as fractions of the page's picture, and whether all of it can be seen. */
const band = (page: Page) => page.evaluate(() => {
  const band = document.querySelector(".band")!, box = band.getBoundingClientRect();
  const sheet = band.parentElement!.getBoundingClientRect(), window = band.closest(".scroller")!.getBoundingClientRect();
  return {
    x: ((box.left + box.right) / 2 - sheet.left) / sheet.width,
    top: (box.top - sheet.top) / sheet.height, bottom: (box.bottom - sheet.top) / sheet.height,
    visible: box.top >= window.top && box.bottom <= window.bottom,
  };
});

/** Where the MusicXML says the heads of each moment are, in pixels of the picture. */
const printedHeads = (page: Page, xml: string) => page.evaluate(xml => {
  const moments: {x: number; y: number}[][] = [];
  for (const measure of new DOMParser().parseFromString(xml, "text/xml").querySelectorAll("measure")) {
    const inBar = new Map<number, {x: number; y: number}[]>();
    let time = 0, start = 0;
    for (const item of measure.children) {
      const duration = Number(item.querySelector(":scope > duration")?.textContent ?? 0);
      if (item.tagName === "backup") time -= duration;
      if (item.tagName === "forward") time += duration;
      if (item.tagName !== "note" || item.querySelector("grace")) continue;
      if (!item.querySelector("chord")) {
        start = time;
        time += duration;
      }
      if (item.querySelector("rest, tie[type=stop]")) continue;
      const [, x, y] = /imgpos: ([\d.]+), ([\d.]+)/.exec(item.innerHTML)!;
      inBar.set(start, [...inBar.get(start) ?? [], {x: Number(x), y: Number(y)}]);
    }
    moments.push(...[...inBar].sort(([a], [b]) => a - b).map(([, heads]) => heads));
  }
  return moments;
}, xml);

test("the app opens on the first note of the example", async ({page}) => {
  await openExample(page);
  await expect(page.getByRole("heading", {name: "Für Elise"})).toBeVisible();
  await expect(sheet(page)).toBeVisible();
  await expect(row(page, "Right")).toHaveText(/^Right\s*E5$/);
  await expect(row(page, "Left")).toHaveText(/^Left\s*rest$/);
  await expect(page.locator(".key.struck")).toHaveText("E");
  await expect(page.locator(".key.held")).toHaveCount(0);
});

test("a tap on the sheet goes to that place", async ({page}) => {
  await openExample(page);
  const box = (await sheet(page).boundingBox())!;
  await sheet(page).click({position: {x: box.width * 0.35, y: box.height * 0.15}});  // the start of bar 2
  await expect(row(page, "Right")).toHaveText(/^Right\s*A4$/);
  await expect(row(page, "Left")).toHaveText(/^Left\s*A2$/);
  const {x} = await band(page);
  expect([x > 0.33981, x < 0.47414]).toEqual([true, true]);  // the bar lines of the layout
});

test("the band stands on the note heads at every step, and the sheet scrolls along", async ({page}) => {
  await openExample(page);
  await expect(page.locator(".band")).toBeVisible();
  const folder = new URL("../public/pieces/fuer-elise/", import.meta.url);
  const {width, height} = JSON.parse(await readFile(new URL("page-1.layout.json", folder), "utf8"));
  const moments = await printedHeads(page, await readFile(new URL("page-1.musicxml", folder), "utf8"));
  expect(moments).toHaveLength(131);

  const wrong: unknown[] = [];
  for (const [step, heads] of moments.entries()) {
    if (step) await page.keyboard.press("ArrowRight");
    const at = await band(page);
    const near = heads.some(head => Math.abs(head.x / width - at.x) < 0.01);
    const onLine = heads.every(head => head.y / height > at.top && head.y / height < at.bottom);
    if (!near || !onLine || !at.visible) wrong.push({step, at, heads});
  }
  expect(wrong).toEqual([]);

  await page.keyboard.press("ArrowLeft");
  const {x} = await band(page);
  expect(moments[129].some(head => Math.abs(head.x / width - x) < 0.01)).toBe(true);
});

test("the band is only on the staff of the chosen hand", async ({page}) => {
  await openExample(page);
  const both = await band(page);
  await page.keyboard.press("h");
  await expect.poll(async () => (await band(page)).bottom).toBeLessThan(both.bottom - 0.05);
  const right = await band(page);
  await page.keyboard.press("h");
  await expect.poll(async () => (await band(page)).top).toBeGreaterThan(both.top + 0.05);
  const left = await band(page);
  expect(right.top).toBeCloseTo(both.top, 4);
  expect(left.bottom).toBeCloseTo(both.bottom, 4);
});

test("a piece that is no music shows its reason", async ({page}) => {
  await page.route("**/page-1.musicxml", route => route.fulfill({body: "<nothing"}));
  await page.goto("./#piece/fuer-elise");
  await expect(page.getByRole("alert")).toHaveText("This piece can't be shown: not readable as XML");
  await page.getByRole("link", {name: "Back to library"}).click();
  await expect(page.getByRole("link", {name: "Für Elise"})).toBeVisible();
});
