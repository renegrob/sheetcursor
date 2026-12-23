// The layouts, from a wide screen to a small phone, in every language.
import type {Page} from "@playwright/test";
import {expect, test} from "./app.ts";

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

for (const language of LANGUAGES) {
  test(`the controls stand on few lines, step and play first: ${language}`, async ({page}) => {
    for (const [width, height, most, withLoop] of [[1440, 900, 1, 1], [390, 844, 3, 4], [320, 568, 3, 4]]) {
      await open(page, [width, height], {language});
      const lines = await linesOfControls(page);
      expect(lines.length).toBeLessThanOrEqual(most);
      const first = await page.locator(".controls button").evaluateAll(buttons => buttons.slice(0, 3).map(button => button.getAttribute("aria-label")));
      expect(lines[0].slice(0, 3)).toEqual(first);
      await expect(page.locator(".controls button").nth(1)).toHaveClass(/play/);
      await page.locator("[data-tour='loop-button']").click();
      expect((await linesOfControls(page)).length).toBeLessThanOrEqual(withLoop);
      expect(await faults(page)).toEqual([]);
    }
  });
}

for (const [width, height] of [[679, 900], [390, 844], [844, 390]]) {
  test(`a phone shows the current line, its octaves and the hands stacked: ${width} x ${height}`, async ({page}) => {
    await severalPages(page);
    await open(page, [width, height]);
    const {systems} = await page.evaluate(() => fetch("pieces/fuer-elise/page-1.layout.json").then(response => response.json()));
    /** The part of the picture that can be seen, as fractions of its height, and how wide it is. */
    const shown = () => page.evaluate(() => {
      const visible = [...document.querySelectorAll(".page")].filter(page => page.checkVisibility());
      const box = visible[0].getBoundingClientRect(), view = visible[0].closest(".view")!.getBoundingClientRect();
      const sheet = document.querySelector(".scroller")!.getBoundingClientRect();
      const band = document.querySelector(".band")!.getBoundingClientRect();
      return {pages: visible.length, width: box.width, top: (view.top - box.top) / box.height, bottom: (view.bottom - box.top) / box.height,
        band: band.top >= sheet.top - 1 && band.bottom <= sheet.bottom + 1};
    });
    const keys = () => page.locator(".key").count();
    const right = (await page.locator("[data-row='R'].row").boundingBox())!, left = (await page.locator("[data-row='L'].row").boundingBox())!;
    expect([right.x, right.y + right.height <= left.y]).toEqual([left.x, true]);

    const octaves = new Set<number>();
    for (const line of [0, 1, 2, 3, 4]) {
      const at = await shown(), system = systems[line % 4];
      expect(at).toMatchObject({pages: 1, width, band: true});
      expect([at.top <= system.top, at.bottom >= system.bottom]).toEqual([true, true]);
      if (line % 4) expect(at.top).toBeGreaterThan(systems[line % 4 - 1].bottom);
      if (line % 4 < 3) expect(at.bottom).toBeLessThan(systems[line % 4 + 1].top);
      octaves.add(await keys());
      const lit = page.locator(".key.struck");
      for (let steps = 0; steps < 60 && Math.abs((await shown()).top - at.top) < 0.001; steps++) {
        await page.keyboard.press("ArrowRight");
        const names = await page.locator(".row .note.struck").count();
        expect(await lit.count()).toBe(names);  // no note is off the keyboard
      }
    }
    expect(octaves.size).toBeGreaterThan(1);
    expect(Math.min(...octaves)).toBeLessThan(61);

    // a tap goes to the place under the finger
    const view = (await page.locator(".view:visible").boundingBox())!, before = await shown();
    await page.locator(".view:visible").click({position: {x: view.width * 0.9, y: view.height / 2}});
    expect((await shown()).top).toBeCloseTo(before.top);
    expect(await page.locator(".band").evaluate(band => parseFloat(band.style.left))).toBeGreaterThan(75);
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
  await page.locator(".scroller").evaluate(sheet => sheet.scrollTo(0, sheet.scrollHeight));
  const lowest = await scrolled();
  expect(lowest).toBeGreaterThan(30);
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  expect(await scrolled()).toBe(lowest);
});

test("names stand on lit keys only where they fit", async ({page}) => {
  await open(page, [390, 844], {language: "it"});
  const seen = new Set<boolean>();
  for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) {
    await page.setViewportSize({width, height});
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("ArrowRight");
      for (const {shown, fits} of await page.evaluate(() => [...document.querySelectorAll(".key span")].map(name => ({
        shown: name.checkVisibility({visibilityProperty: true}), fits: name.scrollWidth <= name.parentElement!.offsetWidth})))) {
        expect(shown).toBe(fits);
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
