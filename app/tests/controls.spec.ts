import type {Page} from "@playwright/test";
import {fileURLToPath} from "node:url";
import {expect, test} from "./app.ts";

test.use({contextOptions: {reducedMotion: "reduce"}});

const PAGE = "**/pieces/fuer-elise/page-1";
const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const button = (page: Page, name: string) => page.getByRole("button", {name, exact: true});
const group = (page: Page, name: string) => page.getByRole("group", {name, exact: true});
const pressed = (page: Page, name: string) => button(page, name).getAttribute("aria-pressed");
const list = (page: Page, name: string) => page.getByRole("combobox", {name});
const chosen = (page: Page, name: string) => list(page, name).locator("option:checked").textContent();

/** A page with a voice, and without pedal marks, in place of the example. */
async function openWithVoice(page: Page) {
  await page.route(`${PAGE}.jpg`, route => route.fulfill({path: file("../../proof/web/images/faehrmann-scan.png")}));
  await page.route(`${PAGE}.layout.json`, route => route.fulfill({path: file("pages/faehrmann.layout.json")}));
  await page.route(`${PAGE}.musicxml`, route => route.fulfill({path: file("../../proof/tests/stored/faehrmann-scan.musicxml")}));
  await page.goto("./");
  await expect(button(page, "Voice")).toBeVisible();  // keys do nothing before
}

/** The example in another time signature. */
async function openIn(page: Page, beats: number, beatType: number) {
  await page.route(`${PAGE}.musicxml`, async route => {
    const response = await route.fetch(), body = (await response.text())
      .replace(/<beats>\d+<\/beats>\s*<beat-type>\d+<\/beat-type>/g, `<beats>${beats}</beats><beat-type>${beatType}</beat-type>`);
    await route.fulfill({response, body});
  });
  await page.goto("./");
}

test("every control has a name, a tooltip and enough height, and nothing is out of reach", async ({page}) => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({width, height});
    await page.goto("./");
    await button(page, "Loop").click();
    const controls = page.locator(".controls").locator("button:visible, select, input");
    await expect(controls).toHaveCount(15);
    for (const control of await controls.all()) {
      await expect(control).toHaveAccessibleName(/\w/);
      expect(await control.evaluate(el => el.closest("[title]")?.getAttribute("title"))).toBeTruthy();
      await control.scrollIntoViewIfNeeded();
      const box = (await control.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect([box.x >= 0, box.x + box.width <= width, box.y + box.height <= height]).toEqual([true, true, true]);
    }
  }
});

test("the place is told by bar and step", async ({page}) => {
  await page.goto("./");
  await expect(page.getByText("Bar 0, step 1", {exact: true})).toBeVisible();
  await button(page, "Step forward").click();
  await button(page, "Step forward").click();
  await expect(page.getByText("Bar 1, step 1", {exact: true})).toBeVisible();
});

test("the switches tell their state", async ({page}) => {
  await page.goto("./");
  for (const [name, on] of [["Metronome", "false"], ["Loop", "false"], ["Piano", "true"], ["Sustain pedal", "true"]]) {
    expect(await pressed(page, name)).toBe(on);
    await button(page, name).click();
    expect(await pressed(page, name)).toBe(on === "true" ? "false" : "true");
  }
  await expect(button(page, "Voice")).toHaveCount(0);
  await button(page, "Mute the notes").click();
  await button(page, "Turn the notes on").click();
  await expect(button(page, "Mute the notes")).toBeVisible();
});

test("the tempo is given in quarter notes", async ({page}) => {
  await page.goto("./");
  const slider = page.getByRole("slider", {name: "Tempo"});
  await expect(slider).toHaveAttribute("aria-valuetext", "72 quarter notes per minute");
  expect([await slider.getAttribute("min"), await slider.getAttribute("max")]).toEqual(["30", "200"]);
  await expect(page.getByText("= 72")).toBeVisible();
  await slider.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "73 quarter notes per minute");
  await expect(page.getByText("= 73")).toBeVisible();
});

for (const [beats, beatType, shown, text] of [[6, 8, 48, "dotted quarter"], [2, 2, 36, "half"]] as const) {
  test(`in ${beats}/${beatType} the tempo is given in ${text} notes`, async ({page}) => {
    await openIn(page, beats, beatType);
    const slider = page.getByRole("slider", {name: "Tempo"});
    await expect(slider).toHaveAttribute("aria-valuetext", `${shown} ${text} notes per minute`);
    await slider.press("End");
    await expect(slider).toHaveAttribute("aria-valuetext", `200 ${text} notes per minute`);
  });
}

test("a loop shades its bars, and its ends move each other along", async ({page}) => {
  await page.goto("./");
  await expect(list(page, "Loop from bar")).toHaveCount(0);
  await button(page, "Loop").click();
  const ends = async () => [await chosen(page, "Loop from bar"), await chosen(page, "Loop to bar")];
  expect(await ends()).toEqual(["0", "1"]);
  await expect(page.locator(".loop-bar")).toHaveCount(2);
  await list(page, "Loop from bar").selectOption("4");
  expect(await ends()).toEqual(["4", "4"]);
  await list(page, "Loop to bar").selectOption("7");  // bars 4 and 5 end the first line
  expect(await ends()).toEqual(["4", "7"]);
  await expect(page.locator(".loop-bar")).toHaveCount(4);
  await list(page, "Loop to bar").selectOption("2");
  expect(await ends()).toEqual(["2", "2"]);

  // the shade lies over its bar, between the bar lines of the layout
  const {left, right} = await page.locator(".loop-bar").evaluate(bar => {
    const box = bar.getBoundingClientRect(), sheet = bar.parentElement!.getBoundingClientRect();
    return {left: (box.left - sheet.left) / sheet.width, right: (box.right - sheet.left) / sheet.width};
  });
  expect([left, right].map(x => Number(x.toFixed(3)))).toEqual([0.34, 0.474]);
  await button(page, "Loop").click();
  await expect(page.locator(".loop-bar")).toHaveCount(0);
});

test("one hand can be shown alone", async ({page}) => {
  await page.goto("./");
  const hands = group(page, "Hands");
  await expect(hands.getByRole("button")).toHaveText(["Left", "Both", "Right"]);
  await expect(hands.getByRole("button", {pressed: true})).toHaveText("Both");
  await button(page, "Left").click();
  await expect(hands.getByRole("button", {pressed: true})).toHaveText("Left");
  await expect(group(page, "Right")).toHaveCount(0);
  await expect(group(page, "Left")).toBeVisible();
});

test("without the piano its rows, hands and keyboard are gone and the sheet has the space", async ({page}) => {
  await page.goto("./");
  const height = async (what = ".scroller") => (await page.locator(what).boundingBox())!.height;
  const before = await height(), piano = await height("section:has(.row)") + await height(".keys");
  await button(page, "Piano").click();
  for (const gone of [group(page, "Left"), group(page, "Right"), group(page, "Hands"), page.locator(".keys")]) await expect(gone).toHaveCount(0);
  expect(await height()).toBeGreaterThanOrEqual(Math.floor(before + piano));
  await button(page, "Piano").click();
  await expect(group(page, "Hands")).toBeVisible();
});

const CHANGES = "When the pedal changes";
const rules = (page: Page) => page.getByRole("menu", {name: "The pedal changes"}).getByRole("menuitemradio");
const rule = (page: Page, name: string) => page.getByRole("menuitemradio", {name, exact: true});

test("the arrow on the pedal button offers when it changes, and a choice also switches it on", async ({page}) => {
  await page.goto("./");
  await expect(rules(page)).toHaveCount(0);
  await button(page, CHANGES).click();
  await expect(rules(page)).toHaveText(["as marked on the sheet", "with the harmony", "every bar", "every bar and new bass note"]);
  await expect(rule(page, "as marked on the sheet")).toBeChecked();
  await rule(page, "every bar").click();
  await expect(rules(page)).toHaveCount(0);
  await expect(button(page, "Sustain pedal")).toHaveAttribute("title", /every bar/);

  await button(page, "Sustain pedal").click();
  expect(await pressed(page, "Sustain pedal")).toBe("false");
  await button(page, CHANGES).click();
  await expect(rule(page, "every bar")).toBeChecked();
  await rule(page, "with the harmony").click();
  expect(await pressed(page, "Sustain pedal")).toBe("true");
  await button(page, CHANGES).click();
  await expect(rules(page).and(page.locator("[aria-checked=true]"))).toHaveText(["with the harmony"]);
});

test("the pedal's menu works with the keyboard, and the practice keys wait while it is open", async ({page}) => {
  await page.goto("./");
  const arrow = button(page, CHANGES);
  await arrow.press("Enter");
  await expect(rule(page, "as marked on the sheet")).toBeFocused();
  for (const key of ["ArrowRight", "PageDown", "l", "p"]) await page.keyboard.press(key);
  await expect(page.getByText("Bar 0, step 1", {exact: true})).toBeVisible();
  expect([await pressed(page, "Loop"), await pressed(page, "Sustain pedal")]).toEqual(["false", "true"]);

  await page.keyboard.press("ArrowUp");  // round to the last one
  await expect(rule(page, "every bar and new bass note")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await expect(rules(page)).toHaveCount(0);
  await expect(arrow).toBeFocused();
  await expect(button(page, "Play")).toBeVisible();

  await page.keyboard.press("Enter");
  await expect(rule(page, "with the harmony")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(rules(page)).toHaveCount(0);
  await expect(arrow).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(rule(page, "with the harmony")).toBeChecked();
});

test("the pedal's menu opens above its button inside the window, and a click elsewhere closes it", async ({page}) => {
  for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) {
    await page.setViewportSize({width, height});
    await page.goto("./");
    await button(page, CHANGES).click();
    await expect(rules(page)).toHaveCount(4);
    const menu = (await page.getByRole("menu").boundingBox())!, arrow = (await button(page, CHANGES).boundingBox())!;
    expect([menu.x >= 0, menu.y >= 0, menu.x + menu.width <= width, menu.y + menu.height <= arrow.y]).toEqual([true, true, true, true]);
    await page.getByRole("heading", {name: "Für Elise"}).click();
    await expect(rules(page)).toHaveCount(0);
  }
});

test("the voice has a row of its own, also where it rests, and stays without the piano", async ({page}) => {
  await openWithVoice(page);
  await button(page, CHANGES).click();
  await expect(rules(page)).toHaveText(["with the harmony", "every bar", "every bar and new bass note"]);  // no marks
  await page.keyboard.press("Escape");
  await expect(group(page, "Voice")).toHaveCount(0);
  await button(page, "Voice").click();
  expect(await pressed(page, "Voice")).toBe("true");
  const voice = group(page, "Voice"), seen = new Set<string>();
  for (let i = 0; i < 60 && seen.size < 2; i++) {
    seen.add(await voice.getByText("rest", {exact: true}).count() ? "rest" : "note");
    await page.keyboard.press("ArrowRight");
  }
  expect([...seen].sort()).toEqual(["note", "rest"]);
  await button(page, "Piano").click();
  await expect(voice).toBeVisible();
  await button(page, "Voice").click();
  await expect(voice).toHaveCount(0);
});

test("a note says when it is held or a grace note, not only by its look", async ({page}) => {
  await page.route("**/piece.json", async route => { await new Promise(done => setTimeout(done, 1000)); await route.continue(); });
  await openWithVoice(page);
  const held = page.locator(".note.held").first();
  for (let i = 0; i < 60 && !await held.count(); i++) await page.keyboard.press("ArrowRight");
  await expect(held).toHaveText(/held$/);
});

test("without sound it says so", async ({page}) => {
  await page.addInitScript(() => { AudioContext.prototype.resume = () => new Promise(() => {}); });
  await page.goto("./");
  const status = page.getByRole("status");  // there from the start, or screen readers miss the change
  await expect(status).toHaveText("");
  expect(await status.evaluate(line => getComputedStyle(line).position)).toBe("absolute");  // takes no room
  await button(page, "Play").click();
  await expect(status).toHaveText("No sound: this browser doesn't play any here.");
  await button(page, "Pause").click();
  await expect(status).toHaveText("");
});

test("a picture that fails to load gives its reason, and the rest can be used", async ({page}) => {
  await page.route(`${PAGE}.jpg`, route => route.abort());
  await page.goto("./");
  await expect(page.getByRole("alert")).toHaveText("Page 1 can't be shown: its picture could not be loaded.");
  await button(page, "Step forward").click();
  await expect(group(page, "Right")).toHaveText(/D♯5$/);
  await page.setViewportSize({width: 390, height: 844});  // where only a part of the page is shown
  for (let i = 0; i < 60; i++) await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("alert")).toBeInViewport({ratio: 1});
});
