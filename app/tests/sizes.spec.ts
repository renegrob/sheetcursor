// The layouts, from a wide screen to a small phone, in every language.
import type {Page} from "@playwright/test";
import {expect, test, useVoicePage} from "./app.ts";

test.use({contextOptions: {reducedMotion: "reduce"}});

const LANGUAGES = ["en", "de", "fr", "it"];
const FILES = "**/pieces/fuer-elise";
const card = (page: Page) => page.locator(".card");

interface Saved { language?: string; welcomed?: boolean }

async function open(page: Page, [width, height]: number[], saved: Saved = {}) {
  await page.addInitScript(saved => localStorage.setItem("sheetcursor-settings", JSON.stringify(saved)), {welcomed: true, ...saved});
  await page.setViewportSize({width, height});
  await page.goto("./");
  await expect(page.locator(".band")).toBeVisible();
}

/** The example as a piece of three pages. */
async function severalPages(page: Page) {
  await page.route(`${FILES}/piece.json`, route => route.fulfill({json: {title: "Made up", tempo: 72, pages: ["page-1", "page-2", "page-3"]}}));
  await page.route(/\/page-[23]\./, async route => route.fulfill({response: await route.fetch({url: route.request().url().replace(/page-[23]/, "page-1")})}));
}

/** What is wrong with the layout. */
const faults = (page: Page) => page.evaluate(() => {
  const faults: string[] = [];
  const name = (el: Element) => `${el.tagName} ${el.getAttribute("aria-label") ?? el.textContent.trim()}`.slice(0, 60);
  const seen = (el: Element) => el.checkVisibility({visibilityProperty: true}) && el.getClientRects().length > 0;
  const all = [...document.querySelectorAll("body *")].filter(el => seen(el) && !el.closest(".scroller > *, .only-heard, svg"));
  for (const el of all) {
    const box = el.getBoundingClientRect();
    if (box.left < -0.5 || box.right > innerWidth + 0.5) faults.push(`wider than the window: ${name(el)}`);
    if (box.top < -0.5 || box.bottom > innerHeight + 0.5) faults.push(`below the window: ${name(el)}`);
  }
  for (const button of all.filter(el => el.matches("button"))) {
    const box = button.getBoundingClientRect(), text = document.createRange();
    text.selectNodeContents(button);
    const inside = [...text.getClientRects()].every(line => line.left >= box.left - 0.5 && line.right <= box.right + 0.5 && line.top >= box.top - 0.5 && line.bottom <= box.bottom + 0.5);
    if (!inside || button.scrollWidth > button.clientWidth) faults.push(`cut off: ${name(button)}`);
  }
  // other texts stand in their own box, and the chosen entry of a list beside its arrow
  for (const el of all.filter(el => el.matches(".place, .tempo, .row b, .row small, .note"))) {
    const box = el.getBoundingClientRect(), text = document.createRange();
    text.selectNodeContents(el);
    const {left, right} = text.getBoundingClientRect();
    if (left < box.left - 0.5 || right > box.right + 0.5) faults.push(`cut off: ${name(el)}`);
  }
  const canvas = document.createElement("canvas").getContext("2d")!, arrow = 14;
  for (const list of all.filter(el => el instanceof HTMLSelectElement)) {
    const {font, paddingLeft, paddingRight} = getComputedStyle(list);
    canvas.font = font;
    const room = list.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - arrow;
    if (canvas.measureText(list.selectedOptions[0].text).width > room) faults.push(`cut off: ${name(list)}`);
  }
  if (document.querySelector(".scroller")!.getBoundingClientRect().height < innerHeight / 4) faults.push("the sheet is too low");
  return faults;
});

/** What the card of the tour covers or lacks. */
const cardFaults = (page: Page) => page.evaluate(() => {
  const box = (name: string) => document.querySelector(name)?.getBoundingClientRect();
  const card = box(".card")!, frame = box(".frame"), band = box(".band")!;
  if (!frame) return ["no frame"];
  const covers = (other: DOMRect) => card.left < other.right && card.right > other.left && card.top < other.bottom && card.bottom > other.top;
  const {scrollWidth, clientWidth, scrollHeight, clientHeight} = document.querySelector(".card")!;
  return [
    covers(frame) && "covers what it marks",
    innerHeight > 600 && covers(band) && "covers the band",  // a low screen has no room beside it
    (scrollWidth > clientWidth || scrollHeight > clientHeight) && "cut off",
    (frame.top < 0 || frame.bottom > innerHeight) && "what it marks is off the screen",
  ].filter(Boolean);
});

for (const [width, height, touch] of [[1440, 900, false], [1024, 768, true], [768, 1024, true], [390, 844, true], [844, 390, true]] as const) {
  test.describe(`${width} x ${height}`, () => {
    test.use({hasTouch: touch});
    for (const language of LANGUAGES) {
      test(`everything fits, with and without the welcome line: ${language}`, async ({page}) => {
        await open(page, [width, height], {language, welcomed: false});
        expect(await faults(page)).toEqual([]);
        await page.locator("section .close").click();
        expect(await faults(page)).toEqual([]);
      });
    }
  });
}

for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024], [390, 844], [844, 390], [667, 375], [320, 568]]) {
  for (const language of LANGUAGES) {
    test(`the tour's card leaves free what it marks, ${width} x ${height}: ${language}`, async ({page}) => {
      await open(page, [width, height], {language, welcomed: false});
      await page.locator("section button").first().click();
      for (let number = 1; number <= 10; number++) {
        await expect(card(page).locator("small")).toHaveText(new RegExp(`^${number} \\S+ 10$`));
        for (let look = 0; look < 3; look++) {
          await page.waitForTimeout(150);  // the demonstration goes on meanwhile
          expect([number, await cardFaults(page), await faults(page)]).toEqual([number, [], []]);
        }
        await card(page).locator(".next").click();
      }
    });
  }
}

test("on a phone the card stays put while the band moves along its line", async ({page}) => {
  await open(page, [390, 844], {welcomed: false});
  await page.locator("section button").first().click();
  const places = await page.evaluate(async () => {
    const cards = new Set<string>(), bands = new Set<string>();
    for (const start = performance.now(); performance.now() - start < 4000;) {
      await new Promise(requestAnimationFrame);
      cards.add(document.querySelector(".card")!.getAttribute("style")!);
      bands.add((document.querySelector(".band") as HTMLElement).style.left);
    }
    return {cards: cards.size, bands: bands.size};
  });
  expect(places).toEqual({cards: 1, bands: 4});
});

/** The lines the controls stand on, as names from left to right. */
const linesOfControls = (page: Page) => page.evaluate(() => {
  const lines: {middle: number; names: string[]}[] = [];
  for (const el of document.querySelectorAll(".controls :is(button, input, select)")) {
    if (!el.checkVisibility()) continue;
    const box = el.getBoundingClientRect(), middle = (box.top + box.bottom) / 2;
    const line = lines.find(line => Math.abs(line.middle - middle) < 10) ?? lines[lines.push({middle, names: []}) - 1];
    line.names.push(el.getAttribute("aria-label") ?? "");
  }
  return lines.map(line => line.names);
});

for (const voice of [false, true]) {
  for (const language of LANGUAGES) {
    test(`the controls stand on few lines, step and play first${voice ? ", with a voice" : ""}: ${language}`, async ({page}) => {
      if (voice) await useVoicePage(page);
      for (const [width, height, most, withLoop] of [[1440, 900, 1, 1], [1024, 768, 2, 2], [768, 1024, 2, 3], [390, 844, 3, 4], [320, 568, 3, 4], [844, 390, 2, 2], [667, 375, 2, 2]]) {
        await open(page, [width, height], {language});
        if (voice) await page.keyboard.press("v");
        for (let i = 0; i < 70; i++) await page.keyboard.press("ArrowRight");  // the texts are the longest
        await page.getByRole("slider").press("End");
        const look = async () => ({width, lines: await linesOfControls(page), faults: await faults(page)});
        const without = await look();
        expect(without).toMatchObject({width, faults: []});
        expect([width, without.lines.length <= most, without.lines]).toEqual([width, true, without.lines]);
        const first = await page.locator(".controls button").evaluateAll(buttons => buttons.slice(0, 3).map(button => button.getAttribute("aria-label")));
        expect(without.lines[0].slice(0, 3)).toEqual(first);
        await expect(page.locator(".controls button").nth(1)).toHaveClass(/play/);
        await page.locator("[data-tour='loop-button']").click();
        const looping = await look();
        expect(looping).toMatchObject({width, faults: []});
        expect([width, looping.lines.length <= withLoop, looping.lines]).toEqual([width, true, looping.lines]);
      }
    });
  }
}

/** The lines of the sheet that can be seen, which one has the band, and how they stand there. Every page has the same `systems`. */
const linesShown = (page: Page) => page.evaluate(async () => {
  const {systems}: {systems: {top: number; bottom: number}[]} = await (await fetch("pieces/fuer-elise/page-1.layout.json")).json();
  const sheet = document.querySelector(".scroller")!.getBoundingClientRect(), band = document.querySelector(".band")!.getBoundingClientRect();
  const lines: number[] = [], cut: number[] = [];  // counted through the piece
  let width = 0, lineHeight = 0, current = -1;
  for (const [i, sheetPage] of [...document.querySelectorAll(".page")].entries()) {
    const box = sheetPage.getBoundingClientRect(), view = sheetPage.closest(".view")!.getBoundingClientRect();
    width = box.width;
    lineHeight = (systems[0].bottom - systems[0].top) * box.height;
    const top = Math.max(view.top, sheet.top) - 0.5, bottom = Math.min(view.bottom, sheet.bottom) + 0.5;
    systems.forEach((system, line) => {
      const from = box.top + system.top * box.height, to = box.top + system.bottom * box.height;
      if (Math.abs(from - band.top) < 1) current = i * systems.length + line;
      if (from >= top && to <= bottom) lines.push(i * systems.length + line);
      else if (to > top + 1 && from < bottom - 1) cut.push(i * systems.length + line);
    });
  }
  const {scrollTop, scrollHeight, clientHeight} = document.querySelector(".scroller")!;
  return {lines, cut, current, width, bandAt: (band.top - sheet.top) / lineHeight, atEnd: scrollTop + clientHeight > scrollHeight - 1};
});

for (const [width, height, most] of [[679, 900, 3], [390, 844, 4], [320, 568, 3], [844, 390, 1]]) {
  test(`a phone shows the current line at the top and the next ones below it, its octaves and the hands stacked: ${width} x ${height}`, async ({page}) => {
    await severalPages(page);
    await open(page, [width, height]);
    const right = (await page.locator("[data-row='R'].row").boundingBox())!, left = (await page.locator("[data-row='L'].row").boundingBox())!;
    expect([right.x, right.y + right.height <= left.y]).toEqual([left.x, true]);

    const octaves = new Set<number>(), counts = new Set<number>();
    for (let line = 0; line < 12; line++) {
      const {lines, cut, current, bandAt, atEnd, ...at} = await linesShown(page);
      expect([at.width, current, lines.includes(line)]).toEqual([width, line, true]);
      if (!atEnd) {  // nothing is left of the line before
        expect([lines[0], cut.filter(other => other < line)]).toEqual([line, []]);
        expect(bandAt).toBeLessThan(0.3);
        counts.add(lines.length);
      }
      octaves.add(await page.locator(".key").count());
      if (line === 11) break;
      const lit = page.locator(".key.struck");
      for (let steps = 0; steps < 60 && (await linesShown(page)).current === line; steps++) {
        await page.keyboard.press("ArrowRight");
        expect(await lit.count()).toBe(await page.locator(".row .note.struck").count());  // no note is off the keyboard
      }
    }
    expect(Math.max(...counts)).toBe(most);
    expect(octaves.size).toBeGreaterThan(1);
    expect(Math.min(...octaves)).toBeLessThan(61);
  });
}

test("on a phone a tap goes to the place under the finger, also on a following line", async ({page}) => {
  await open(page, [390, 844]);
  const tap = async (line: number) => {
    const {top, height} = await page.locator(".scroller").evaluate(sheet => ({top: sheet.getBoundingClientRect().top, height: sheet.querySelector(".band")!.getBoundingClientRect().height}));
    await page.mouse.click(390 * 0.9, top + height * (line * 1.39 + 0.7));
    return {line: (await linesShown(page)).current, x: await page.locator(".band").evaluate(band => parseFloat(band.style.left))};
  };
  const near = await tap(0);
  expect([near.line, near.x > 75]).toEqual([0, true]);
  const next = await tap(1);
  expect([next.line, next.x > 75]).toEqual([1, true]);
});

for (const [motion, moves] of [["reduce", false], ["no-preference", true]] as const) {
  test(`on a phone the next line moves to the top, with motion ${motion}`, async ({page}) => {
    await page.emulateMedia({reducedMotion: motion});
    await severalPages(page);
    await open(page, [390, 844]);
    await page.evaluate(() => {
      const tops: number[] = Object.assign(window, {tops: []}).tops;
      const look = () => {
        tops.push(document.querySelector(".band")!.getBoundingClientRect().top);
        requestAnimationFrame(look);
      };
      look();
    });
    const top = await page.locator(".band").evaluate(band => band.getBoundingClientRect().top);
    for (let i = 0; i < 60 && (await linesShown(page)).current !== 1; i++) await page.keyboard.press("ArrowRight");
    await expect.poll(() => page.locator(".band").evaluate(band => band.getBoundingClientRect().top)).toBeLessThan(top + 5);
    const between = await page.evaluate(top => (window as unknown as {tops: number[]}).tops.filter(at => at > top + 10).length, top);
    expect(between > 2).toBe(moves);
  });
}

test("after a resize or rotation the current line is scrolled back into view", async ({page}) => {
  await severalPages(page);
  await open(page, [1440, 900]);
  const visible = () => page.evaluate(() => {
    const band = document.querySelector(".band")!.getBoundingClientRect(), sheet = document.querySelector(".scroller")!.getBoundingClientRect();
    return band.top >= sheet.top && band.bottom <= sheet.bottom;
  });
  for (let i = 0; i < 250; i++) await page.keyboard.press("ArrowRight");  // on the second page
  await expect(page.getByRole("img", {name: "Page 2 of Made up"})).toBeInViewport();
  expect(await visible()).toBe(true);
  for (const [width, height] of [[768, 1024], [1024, 768], [390, 844], [844, 390], [1300, 600]]) {
    await page.setViewportSize({width, height});
    await expect.poll(visible).toBe(true);
  }
});

test("a line too high for the window can be scrolled, and stepping along it leaves it there", async ({page}) => {
  await open(page, [844, 390], {welcomed: false});  // the welcome line takes the room
  const scrolled = () => page.locator(".scroller").evaluate(sheet => sheet.scrollTop);
  await page.locator(".scroller").evaluate(sheet => sheet.scrollTo(0, 50));
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  expect(await scrolled()).toBe(50);
});

const scrolledTo = (page: Page) => page.locator(".scroller").evaluate(sheet => sheet.scrollTop);
const place = (page: Page) => page.locator(".place").textContent();
const play = (page: Page) => page.getByRole("button", {name: "Play", exact: true});

/** Waits until the band has moved on. */
async function playsOn(page: Page, steps = 3) {
  for (let i = 0; i < steps; i++) {
    const before = await place(page);
    await expect.poll(() => place(page)).not.toBe(before);
  }
}

test.describe("scrolling with a finger", () => {
  test.use({hasTouch: true, isMobile: true, viewport: {width: 390, height: 844}});

  /** A real finger over the middle of the sheet. It moves in small parts, from where it was put down. */
  async function fingerOver(page: Page, offset = 0) {
    const {x, y, width, height} = (await page.locator(".scroller").boundingBox())!;
    const devtools = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", moved?: number) => devtools.send("Input.dispatchTouchEvent",
      {type, touchPoints: moved === undefined ? [] : [{x: x + width / 2, y: y + height / 2 + offset + moved}]});
    return {
      put: () => touch("touchStart", 0),
      move: async (distance: number) => { for (let i = 1; i <= 8; i++) await touch("touchMove", distance * i / 8); },
      lift: async () => { await touch("touchEnd"); await devtools.detach(); },
    };
  }

  /** Moves the sheet: down, to what is before, with a positive distance. */
  async function swipe(page: Page, distance: number) {
    const before = await scrolledTo(page), finger = await fingerOver(page, -distance / 2);
    await finger.put();
    await finger.move(distance);
    await page.waitForTimeout(100);  // held still, so that the sheet doesn't glide on
    await finger.lift();
    expect((before - await scrolledTo(page)) / distance).toBeGreaterThan(0.5);
  }

  /** Taps the middle of a line that can be seen, counted through the piece. */
  async function tapLine(page: Page, line: number, x = 0.5) {
    const at = await page.evaluate(async line => {
      const {systems} = await (await fetch("pieces/fuer-elise/page-1.layout.json")).json(), {top, bottom} = systems[line % systems.length];
      const box = document.querySelectorAll(".page")[Math.floor(line / systems.length)].getBoundingClientRect();
      return {width: box.width, y: box.top + (top + bottom) / 2 * box.height};
    }, line);
    await page.touchscreen.tap(at.width * x, at.y);
  }

  /** On the first line of the second page. */
  async function openFurtherOn(page: Page) {
    await page.clock.install();
    await severalPages(page);
    await open(page, [390, 844]);
    for (let i = 0; i < 131; i++) await page.keyboard.press("ArrowRight");
    expect(await linesShown(page)).toMatchObject({current: 4, lines: [4, 5, 6, 7]});
  }

  const atTop = (page: Page, line: number) => expect.poll(async () => {
    const {current, lines} = await linesShown(page);
    return [current, lines[0]];
  }, {timeout: 4000}).toEqual([line, line]);  // sooner than after a scroll by hand

  test("earlier lines can be reached and tapped, and until then the sheet stays where it was moved", async ({page}) => {
    await openFurtherOn(page);
    const before = await place(page);
    await swipe(page, 300);
    const there = await scrolledTo(page);
    expect(await place(page)).toBe(before);  // that was no tap
    await page.getByRole("button", {name: "Piano", exact: true}).tap();
    await expect(page.locator(".keys")).toHaveCount(0);
    await page.keyboard.press("l");
    await expect(page.locator(".loop-bar")).toHaveCount(2);
    expect(await scrolledTo(page)).toBe(there);
    await page.keyboard.press("l");
    await page.keyboard.press("ArrowRight");
    await atTop(page, 4);

    await swipe(page, 300);
    await tapLine(page, 2);
    await atTop(page, 2);
    const rest = await scrolledTo(page);
    await swipe(page, 60);
    await tapLine(page, 2);  // the same place again
    await expect.poll(() => scrolledTo(page)).toBe(rest);
    await swipe(page, 60);
    await play(page).tap();
    await expect.poll(() => scrolledTo(page)).toBe(rest);
    expect(await page.evaluate(() => [scrollY, getComputedStyle(document.querySelector(".scroller")!).overscrollBehaviorY])).toEqual([0, "contain"]);
  });

  test("while it plays the sheet stays where the finger moved it, and follows 5 seconds later or after a tap", async ({page}) => {
    await openFurtherOn(page);
    await play(page).tap();
    await swipe(page, 300);
    const there = await scrolledTo(page);
    await playsOn(page);
    expect(await scrolledTo(page)).toBe(there);
    await page.clock.fastForward(5000);
    await expect.poll(async () => (await linesShown(page)).lines[0]).toBeGreaterThanOrEqual(4);

    await swipe(page, 300);
    await tapLine(page, 2, 0.88);  // in the last bar of the line
    await atTop(page, 2);
    await atTop(page, 3);  // the app's own scrolling doesn't keep it from following
  });

  test("while it plays a finger holds the sheet as long as it is down, and 5 seconds more", async ({page}) => {
    await openFurtherOn(page);
    await play(page).tap();
    const finger = await fingerOver(page, -150);
    await finger.put();
    await finger.move(300);
    await playsOn(page, 1);
    const there = await scrolledTo(page);
    await page.clock.fastForward(6000);
    await playsOn(page);
    expect(await scrolledTo(page)).toBe(there);
    await finger.lift();
    await playsOn(page);
    expect(await scrolledTo(page)).toBe(there);
    await page.clock.fastForward(5000);
    await expect.poll(async () => (await linesShown(page)).lines[0]).toBeGreaterThanOrEqual(4);

    await swipe(page, 300);
    await tapLine(page, 2, 0.6);
    await atTop(page, 2);
    const rest = await scrolledTo(page), resting = await fingerOver(page);
    await resting.put();
    await expect.poll(async () => (await linesShown(page)).current).toBe(3);
    expect(await scrolledTo(page)).toBe(rest);
    await resting.lift();
  });

  test("a step where there is none, at either end of the piece, brings the current line back too", async ({page}) => {
    await severalPages(page);
    await open(page, [390, 844]);
    await swipe(page, -300);
    await page.keyboard.press("ArrowLeft");
    await atTop(page, 0);
    for (let i = 0; i < 392; i++) await page.keyboard.press("ArrowRight");
    const end = await scrolledTo(page);
    await swipe(page, 300);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => scrolledTo(page)).toBe(end);
  });

  test("a finger stops the smooth scrolling and takes the sheet along", async ({page}) => {
    await page.emulateMedia({reducedMotion: "no-preference"});
    await severalPages(page);
    await open(page, [390, 844]);
    await page.locator(".scroller").evaluate(sheet => sheet.scrollTo(0, 900));
    const from = await scrolledTo(page), finger = await fingerOver(page, 100);
    await play(page).tap();  // the first line is far up
    await expect.poll(() => scrolledTo(page), {intervals: [10]}).toBeLessThan(from);
    await finger.put();
    await finger.move(-200);
    await page.waitForTimeout(100);
    const there = await scrolledTo(page);
    expect(there).toBeGreaterThan(250);  // more than the finger alone does from the top
    await playsOn(page);
    expect(await scrolledTo(page)).toBe(there);
    await finger.lift();
    await playsOn(page);
    expect(await scrolledTo(page)).toBe(there);
  });
});

for (const [how, scroll] of [
  ["the wheel", async page => { await page.mouse.move(700, 300); await page.mouse.wheel(0, 5000); }],
  ["the scroll bar", async page => {  // the browser of the tests hides it, so only its events: a press at the right edge, and a scroll
    await page.mouse.move(1435, 300);
    await page.mouse.down();
    await playsOn(page, 1);  // held for a moment, while the music goes on
    await page.locator(".scroller").evaluate(sheet => sheet.scrollTo(0, 5000));
    await page.mouse.up();
  }],
  ["the keyboard", async page => { await page.locator(".scroller").focus(); await page.keyboard.press("End"); }],
] as [string, (page: Page) => Promise<void>][]) {
  test(`on a wide screen too, playing leaves the sheet for 5 seconds where it was moved with ${how}`, async ({page}) => {
    await page.clock.install();
    await severalPages(page);
    await open(page, [1440, 900]);
    await play(page).click();
    await playsOn(page, 1);
    await page.locator(".scroller").evaluate(sheet => { sheet.tabIndex = -1; });  // to be focused by the test
    await scroll(page);
    await expect.poll(() => scrolledTo(page)).toBeGreaterThan(1500);
    const there = await scrolledTo(page);
    await playsOn(page);
    expect(await scrolledTo(page)).toBeGreaterThanOrEqual(there);
    await page.clock.fastForward(5000);
    await expect(page.locator(".band")).toBeInViewport({ratio: 1});
  });
}

test("on a wide screen a click beside the page doesn't keep the sheet from following", async ({page}) => {
  await open(page, [1440, 700]);
  await page.evaluate(() => {
    const page = document.querySelector(".page")!, box = page.getBoundingClientRect();
    page.dispatchEvent(new MouseEvent("click", {clientX: box.left + box.width * 0.75, clientY: box.top + box.height * 0.4, bubbles: true}));  // the end of line 2
  });
  const before = await scrolledTo(page);
  await play(page).click();
  await playsOn(page, 1);
  await page.mouse.click(5, 300);
  expect(await scrolledTo(page)).toBe(before);
  await expect.poll(() => scrolledTo(page), {timeout: 4000}).toBeGreaterThan(before + 20);
});

test("on a phone the message about a page without its picture stays in view along its lines", async ({page}) => {
  await severalPages(page);
  await page.route(`${FILES}/page-2.jpg`, route => route.abort());
  await open(page, [390, 844]);
  for (let i = 0; i < 220; i++) await page.keyboard.press("ArrowRight");
  expect((await linesShown(page)).lines[0]).toBe(6);  // the third of the second page
  await expect(page.getByRole("alert")).toBeInViewport({ratio: 1});
});

test("names stand on lit keys only where they fit", async ({page}) => {
  await open(page, [390, 844], {language: "it"});
  const seen = new Set<boolean>();
  for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) {
    await page.setViewportSize({width, height});
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("ArrowRight");
      const names = await page.evaluate(() => [...document.querySelectorAll(".key span")].map(name => {
        const key = name.parentElement!, box = key.getBoundingClientRect(), text = document.createRange();
        text.selectNodeContents(name);
        const lines = [...text.getClientRects()];
        return {
          shown: name.checkVisibility({visibilityProperty: true}),
          inside: lines.every(line => line.left >= box.left - 0.5 && line.right <= box.right + 0.5),
          spare: key.clientWidth - Math.max(...lines.map(line => line.width)),
        };
      }));
      for (const {shown, inside, spare} of names) {
        if (shown) expect(inside).toBe(true);
        else expect(spare).toBeLessThan(2);  // the app measures in whole pixels, so a name that only just fits may be hidden
        seen.add(shown);
      }
    }
  }
  expect([...seen].sort()).toEqual([false, true]);
});

test("a piece with only voices has no switch for the piano", async ({page}) => {
  const part = (id: string) => `<part id="${id}"><measure><note><!--imgpos: 300, 200--><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration></note></measure></part>`;
  await page.route(`${FILES}/page-1.musicxml`, route => route.fulfill({body: `<score-partwise>${part("P1")}${part("P2")}</score-partwise>`}));
  await open(page, [390, 844]);
  await expect(page.getByRole("button", {name: "Voice", exact: true})).toBeVisible();
  for (const gone of [page.getByRole("button", {name: "Piano", exact: true}), page.getByRole("group", {name: "Hands"}), page.locator(".keys")]) await expect(gone).toHaveCount(0);
  await page.keyboard.press("k");
  await expect(page.locator(".keys")).toHaveCount(0);
});

/** The small text that can be seen and has too little contrast to what is behind it. */
const paleTexts = (page: Page) => page.evaluate(() => {
  const canvas = new OffscreenCanvas(1, 1).getContext("2d", {willReadFrequently: true})!;
  /** The colours painted over each other, the last on top. */
  const mix = (colours: string[]) => {
    canvas.reset();
    for (const colour of ["#fff", ...colours]) {
      canvas.fillStyle = colour;
      canvas.fillRect(0, 0, 1, 1);
    }
    return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const light = (rgb: number[]) => {
    const [r, g, b] = rgb.map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const pale = new Set<string>();
  let count = 0;
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode.textContent!.trim(), el = texts.currentNode.parentElement!;
    if (!text || el.closest("script, style, .only-heard") || !el.checkVisibility({visibilityProperty: true, opacityProperty: true})) continue;
    count++;
    const behind: string[] = [];
    for (let at: Element | null = el; at; at = at.matches("dialog, [popover], .card") ? null : at.parentElement) behind.unshift(getComputedStyle(at).backgroundColor);
    const [a, b] = [light(mix([...behind, getComputedStyle(el).color])), light(mix(behind))].sort((a, b) => b - a);
    const contrast = (a + 0.05) / (b + 0.05);
    if (contrast < 4.5) pale.add(`${text.slice(0, 30)}: ${contrast.toFixed(2)}`);
  }
  return {count: count > 5, pale: [...pale]};
});

test("small text has enough contrast, wherever it stands", async ({page}) => {
  const good = {count: true, pale: []};
  await open(page, [1440, 900], {welcomed: false});
  expect(await paleTexts(page)).toEqual(good);
  const held = page.locator(".key.held").first();
  for (let i = 0; i < 130 && !await held.count(); i++) await page.keyboard.press("ArrowRight");
  await expect(held).toBeVisible();
  for (const key of ["l", "t", "p", "m"]) await page.keyboard.press(key);
  expect(await paleTexts(page)).toEqual(good);
  const button = (name: string) => page.getByRole("button", {name, exact: true});
  for (const name of ["When the pedal changes", "Settings", "Help"]) {
    await button(name).click();
    expect([name, await paleTexts(page)]).toEqual([name, good]);
    await page.keyboard.press("Escape");
  }
  await button("Start the tour").click();
  await button("Topics").click();
  expect(await paleTexts(page)).toEqual(good);
});

for (const [width, height] of [[1024, 768], [390, 844], [844, 390]]) {
  test.describe(`with a finger, ${width} x ${height}`, () => {
    test.use({hasTouch: true});
    test("everything to tap is at least 44 pixels wide and high", async ({page}) => {
      await open(page, [width, height], {welcomed: false});
      const small = () => page.evaluate(() => [...document.querySelectorAll("button, select, input")]
        .filter(el => el.checkVisibility()).map(el => ({name: el.outerHTML.slice(0, 90), box: el.getBoundingClientRect()}))
        .filter(({box}) => box.width < 44 || box.height < 44).map(({name, box}) => `${name} ${box.width} x ${box.height}`));
      expect(await small()).toEqual([]);
      await page.locator("[data-tour='loop-button']").tap();
      await page.getByRole("button", {name: "When the pedal changes"}).tap();
      expect(await small()).toEqual([]);
      await page.keyboard.press("Escape");
      await page.getByRole("button", {name: "Start the tour"}).tap();
      expect(await small()).toEqual([]);
    });
  });
}

test("with the Tab key the focus can be seen on everything", async ({page}) => {
  await open(page, [1440, 900]);
  await page.locator("[data-tour='loop-button']").click();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  const unseen: string[] = [], stops = new Set<string>();
  for (let i = 0; i < 22; i++) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => {
      const el = document.activeElement!, {outlineStyle, outlineWidth, outlineOffset} = getComputedStyle(el), box = el.getBoundingClientRect();
      if (el === document.body) return null;
      // the outline must not lie where a parent cuts it off
      const reach = parseFloat(outlineOffset) + parseFloat(outlineWidth);
      let cut = box.left - reach < 0 || box.right + reach > innerWidth || box.bottom + reach > innerHeight;
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        const around = parent.getBoundingClientRect();
        if (getComputedStyle(parent).overflow !== "visible" && parent !== document.documentElement &&
          (box.left - reach < around.left || box.right + reach > around.right || box.top - reach < around.top)) cut = true;
      }
      return {name: el.getAttribute("aria-label") ?? el.textContent.trim() ?? el.className, seen: outlineStyle !== "none" && parseFloat(outlineWidth) >= 2 && !cut};
    });
    if (!at) continue;
    stops.add(at.name);
    if (!at.seen) unseen.push(at.name);
  }
  expect(stops.size).toBeGreaterThanOrEqual(17);  // two in the top bar, 15 controls
  expect(unseen).toEqual([]);
});
