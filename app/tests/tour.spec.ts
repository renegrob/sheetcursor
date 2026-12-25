import type {Page} from "@playwright/test";
import {existsSync} from "node:fs";
import {SCANNER} from "../scripts/scanner-files.ts";
import {expect, openExample, test} from "./app.ts";

test.use({contextOptions: {reducedMotion: "reduce"}});

const button = (page: Page, name: string) => page.getByRole("button", {name, exact: true});
const welcome = (page: Page) => page.getByRole("region", {name: "Introduction"});
const card = (page: Page) => page.locator(".card");
const inCard = (page: Page, name: string) => card(page).getByRole("button", {name, exact: true});
const title = (page: Page) => card(page).getByRole("heading");
const pressed = (page: Page, name: string) => expect(button(page, name)).toHaveAttribute("aria-pressed", "true");
const atStart = (page: Page) => expect(page.getByText("Bar 0, step 1", {exact: true})).toBeVisible();
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("sheetcursor-settings") ?? "{}").pieces ?? {});

async function startTour(page: Page, topic?: string) {
  await page.goto("./");
  await welcome(page).getByRole("button", {name: "Start the tour"}).click();
  await expect(card(page)).toBeFocused();  // once the example is open
  if (!topic) return;
  await inCard(page, "Topics").click();
  await inCard(page, topic).click();
}

test.describe("the welcome line", () => {
  test("offers the tour in the library, without taking the focus, and not in practice", async ({page}) => {
    await page.goto("./");
    await expect(welcome(page)).toContainText("New here? Take a short tour.");
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(welcome(page)).toBeVisible();
    await openExample(page);
    await expect(welcome(page)).toHaveCount(0);
  });

  for (const [name, action, cards] of [["closed", "Close the introduction", 0], ["used", "Start the tour", 1]] as const) {
    test(`once it was ${name}, it stays away`, async ({page}) => {
      await page.goto("./");
      await welcome(page).getByRole("button", {name: action}).click();
      await expect(welcome(page)).toHaveCount(0);
      await expect(card(page)).toHaveCount(cards);
      await page.goto("./");
      await expect(page.getByRole("link", {name: "Für Elise"})).toBeVisible();
      await expect(welcome(page)).toHaveCount(0);
    });
  }
});

test("the card stays put while the band moves, but not where the band comes under it", async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await openExample(page);
  while (!await page.getByText("Bar 7, step 1", {exact: true}).count()) await page.keyboard.press("ArrowRight");  // in the second line
  await button(page, "Help").click();
  await button(page, "Start the tour").click();
  const places = await page.evaluate(async () => {
    const cards = new Set<string>(), bands = new Set<string>();
    for (const start = performance.now(); performance.now() - start < 6000;) {
      await new Promise(requestAnimationFrame);
      const {left, top} = document.querySelector(".card")!.getBoundingClientRect();
      cards.add(`${left} ${top}`);
      bands.add((document.querySelector(".band") as HTMLElement).style.left);
    }
    return {cards: cards.size, bands: bands.size};
  });
  expect(places).toEqual({cards: 1, bands: 5});

  await inCard(page, "Show again").click();  // the band is back where the card was placed for it
  const covered = () => page.evaluate(() => {
    const [card, band] = [".card", ".band"].map(name => document.querySelector(name)!.getBoundingClientRect());
    return card.left < band.right && card.right > band.left && card.top < band.bottom && card.bottom > band.top;
  });
  const before = await page.evaluate(() => {
    const [card, band] = [".card", ".band"].map(name => document.querySelector(name)!.getBoundingClientRect());
    document.querySelector(".scroller")!.scrollTop += band.top - card.top;
    const moved = document.querySelector(".band")!.getBoundingClientRect();
    return card.left < moved.right && card.right > moved.left && card.top < moved.bottom && card.bottom > moved.top;
  });
  expect(before).toBe(true);
  await expect.poll(covered).toBe(false);
});

test("the buttons, the list and the keys go through the topics", async ({page}) => {
  await startTour(page);
  await expect(card(page)).toBeFocused();
  await expect(title(page)).toHaveText("Your place on the sheet");
  await inCard(page, "Next").click();
  await expect(title(page)).toHaveText("Step by step");
  await inCard(page, "Back").click();
  await expect(title(page)).toHaveText("Your place on the sheet");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(title(page)).toHaveText("Note names and keys");
  await page.keyboard.press("ArrowLeft");
  await expect(title(page)).toHaveText("Step by step");

  await inCard(page, "Topics").click();
  await expect(card(page).getByRole("listitem")).toHaveText(["Your place on the sheet", "Step by step", "Note names and keys", "Play",
    "Tempo and metronome", "Left, both, right", "Practise a passage", "Sustain pedal", "Play along", "More room for the sheet", "Correct notes", "Settings and keys", "Your own sheet music"]);
  await inCard(page, "More room for the sheet").click();
  await expect(title(page)).toHaveText("More room for the sheet");
  await expect(card(page).getByRole("listitem")).toHaveCount(0);
  await expect(page.locator(".keys")).toHaveCount(0);
  await expect(page.locator(".keys")).toHaveCount(1);
  await inCard(page, "Show again").press("Space");  // presses the button instead of playing
  await expect(page.locator(".keys")).toHaveCount(0);
  await inCard(page, "End tour").click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.locator(".keys")).toHaveCount(1);
});

test("Escape ends the tour, everything is as before, and the focus returns", async ({page}) => {
  await startTour(page);
  await page.keyboard.press("Escape");
  await expect(button(page, "Help")).toBeFocused();  // the button in the library is gone
  await button(page, "Help").click();
  await page.getByRole("dialog", {name: "Help"}).getByRole("button", {name: "Tempo and metronome"}).click();
  await pressed(page, "Metronome");
  await expect(page.getByText("= 43")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByText("= 72")).toBeVisible();
  await expect(button(page, "Metronome")).toHaveAttribute("aria-pressed", "false");
  await expect(button(page, "Play")).toBeVisible();
  await atStart(page);
  await expect(button(page, "Help")).toBeFocused();
  expect(await saved(page)).toEqual({});
});

test.describe("another control ends the tour and does its job from the state before", () => {
  test("a button", async ({page}) => {
    await startTour(page, "Tempo and metronome");
    await pressed(page, "Metronome");
    await button(page, "Metronome").click();
    await expect(card(page)).toHaveCount(0);
    await pressed(page, "Metronome");  // it was off before
    await expect(button(page, "Play")).toBeVisible();
    await atStart(page);
  });

  test("the slider", async ({page}) => {
    await startTour(page, "Tempo and metronome");
    await expect(page.getByText("= 43")).toBeVisible();
    const slider = page.getByRole("slider"), box = (await slider.boundingBox())!;
    await page.mouse.click(box.x + box.width - 3, box.y + box.height / 2);
    await expect(card(page)).toHaveCount(0);
    await expect(slider).toHaveValue("200");
    expect(await saved(page)).toEqual({"fuer-elise": {tempo: 200}});
  });

  test("the slider, although the controls move when the loop ends", async ({page}) => {
    await page.setViewportSize({width: 1440, height: 900});
    await startTour(page, "Practise a passage");
    await expect(page.locator(".loop-bar")).toHaveCount(2);
    const slider = page.getByRole("slider"), box = (await slider.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(100);
    expect(Math.abs(Number(await slider.inputValue()) - 115)).toBeLessThan(4);  // the middle of 30 to 200
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, {steps: 4});
    const meant = await slider.inputValue();
    expect(Number(meant)).toBeGreaterThan(120);
    await page.mouse.up();
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator(".loop-bar")).toHaveCount(0);
    await expect(slider).toHaveValue(meant);
    expect(await saved(page)).toEqual({"fuer-elise": {tempo: Number(meant)}});
  });

  test("a press on the slider that changes nothing", async ({page}) => {
    await startTour(page, "Tempo and metronome");
    await expect(page.getByText("= 43")).toBeVisible();
    const slider = page.getByRole("slider"), box = (await slider.boundingBox())!;
    await page.mouse.move(box.x + 8 + (box.width - 16) * 13 / 170, box.y + box.height / 2);  // on the knob
    await page.mouse.down();
    await page.mouse.up();
    await expect(card(page)).toHaveCount(0);
  });

  test("a bar list, which stays with its loop", async ({page}) => {
    await startTour(page, "Practise a passage");
    const list = page.getByRole("combobox", {name: "Loop to bar"}), box = (await list.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(card(page)).toHaveCount(0);
    await expect(list).toBeFocused();
    await expect(page.locator(".loop-bar")).toHaveCount(2);
    await list.selectOption("4");
    await expect(page.locator(".loop-bar")).toHaveCount(4);
  });

  test("a bar list with the keyboard, which stays with its loop too", async ({page}) => {
    await startTour(page, "Practise a passage");
    const list = page.getByRole("combobox", {name: "Loop to bar"});
    await list.focus();
    await expect(page.locator(".loop-bar")).toHaveCount(2);
    await page.keyboard.press("ArrowDown");
    await expect(card(page)).toHaveCount(0);
    await expect(list).toBeFocused();
    await expect(page.locator(".loop-bar").first()).toBeVisible();
  });

  test("a click without a press before it, as from assistive technology, on Pause", async ({page}) => {
    await startTour(page, "Play");
    await button(page, "Pause").evaluate((pause: HTMLElement) => pause.click());
    await expect(card(page)).toHaveCount(0);
    await page.waitForTimeout(200);
    await expect(button(page, "Play")).toBeVisible();
  });

  test("a tap on the slider and at once one on Play: both count", async ({page}) => {
    await startTour(page, "Settings and keys");
    await page.evaluate(() => {
      const slider = document.querySelector<HTMLInputElement>("input[type=range]")!;
      slider.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
      slider.value = "120";
      slider.dispatchEvent(new Event("input", {bubbles: true}));
      slider.dispatchEvent(new PointerEvent("pointerup", {bubbles: true}));  // the change event comes later
      const play = document.querySelector<HTMLElement>("button.play")!;
      play.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
      play.dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true, detail: 1}));
    });
    await expect(card(page)).toHaveCount(0);
    await expect(button(page, "Pause")).toBeVisible();
    await expect(page.getByRole("slider")).toHaveValue("120");
  });

  for (const before of ["paused", "playing"]) {
    for (const [shown, topic, then] of [["Pause", "Play", "Play"], ["Play", "Settings and keys", "Pause"]]) {
      for (const press of ["click", "Space"]) {
        test(`${press} while it shows ${shown}, ${before} before the tour`, async ({page}) => {
          await openExample(page);
          if (before === "playing") await button(page, "Play").click();
          await button(page, "Help").click();
          await page.getByRole("dialog", {name: "Help"}).getByRole("button", {name: topic, exact: true}).click();
          await expect(card(page)).toBeFocused();
          if (press === "click") await page.locator("button.play").and(button(page, shown)).click();
          else {
            await expect(button(page, shown)).toBeVisible();
            await page.keyboard.press("Space");
          }
          await expect(card(page)).toHaveCount(0);
          await page.waitForTimeout(200);
          await expect(button(page, then)).toBeVisible();
        });
      }
    }
  }

  test("a press on Pause pauses, also if the demonstration ends before the button is let go", async ({page}) => {
    await startTour(page, "Play");
    const box = (await button(page, "Pause").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(button(page, "Play")).toBeVisible();
    await page.mouse.up();
    await expect(card(page)).toHaveCount(0);
    await page.waitForTimeout(200);
    await expect(button(page, "Play")).toBeVisible();
  });

  test("a key", async ({page}) => {
    await startTour(page, "Left, both, right");
    await pressed(page, "Left");
    await page.keyboard.press("h");
    await expect(card(page)).toHaveCount(0);
    await pressed(page, "Right");  // after both
  });

  test("an arrow key on the slider", async ({page}) => {
    await startTour(page, "More room for the sheet");
    await page.getByRole("slider").press("ArrowRight");
    await expect(card(page)).toHaveCount(0);
    await expect(page.getByText("= 73")).toBeVisible();
  });

  test("a tap on the sheet", async ({page}) => {
    await startTour(page, "Practise a passage");
    await expect(page.locator(".loop-bar")).toHaveCount(2);
    const sheet = page.getByRole("img", {name: "Page 1 of Für Elise"}), box = (await sheet.boundingBox())!;
    await sheet.click({position: {x: box.width * 0.35, y: box.height * 0.15}});  // the start of bar 2
    await expect(card(page)).toHaveCount(0);
    await expect(page.getByText("Bar 2, step 1", {exact: true})).toBeVisible();
    await expect(page.locator(".loop-bar")).toHaveCount(0);
  });
});

test("the text is read out, and nothing is animated for those who don't want it", async ({page}) => {
  await startTour(page);
  await expect(card(page).locator("[aria-live='polite']")).toContainText("The yellow band shows where you are.");
  await expect(card(page)).toHaveAccessibleName("Your place on the sheet");
  await inCard(page, "Next").click();
  await expect(page.locator("[data-pressed]")).toHaveCount(1);
  for (let look = 0; look < 10; look++) {
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await page.waitForTimeout(50);
  }
});

test("Help lists the topics, folds open what it explains, and starts the tour", async ({page}) => {
  await openExample(page);
  await button(page, "Help").click();
  const help = page.getByRole("dialog", {name: "Help"});
  await expect(help.getByRole("list").first().getByRole("button")).toHaveCount(13);
  for (const [question, answers] of [
    ["What reading sheet music needs", ["Chrome or Edge", "Android", "only once", ...existsSync(SCANNER) ? [/about 2\d\d MB/] : []]],
    ["How to take a good photo", ["flat", "straight above", "even light", "whole page"]],
    ["What the marks on pieces and pages mean", ["Not checked yet", "at least one page", "Probably not read well", "Not backed up", "Yes, it's saved", "about half"]],
    ["How to correct notes", ["pencil", "arrow keys", "Undo", "Back to the scan"]],
    ["How to change a repeat", ["how often"]],
    ["Where your sheet music is, and how to back it up", ["only in this browser", "private window", "Export everything", "another device", "Import"]],
    ["What the two downloads are for", ["MusicXML", "MIDI", "neither is a backup"]],
    ["What it can't do yet", ["read with some mistakes", "handwritten", "Tablature", "Pedal marks", "D.S., D.C. and coda", "only two instruments", "guitar's neck"]],
    ["Keys while you practise", ["Right arrow or Page Down", "Left arrow or Page Up", "Space bar"]],
  ] as const) {
    const fold = help.getByRole("group").filter({hasText: question});
    for (const answer of answers) await expect(fold.getByText(answer).first()).toBeHidden();
    await fold.getByText(question).click();
    for (const answer of answers) await expect(fold.getByText(answer).first()).toBeVisible();
  }
  await expect(help.getByRole("rowheader")).toHaveText(["Right arrow or Page Down", "Left arrow or Page Up", "Space bar", "L", "H", "K", "V", "1 – 9", "M", "T", "P", "A", "E"]);
  await help.getByRole("button", {name: "Practise a passage"}).click();
  await expect(help).toBeHidden();
  await expect(title(page)).toHaveText("Practise a passage");

  await button(page, "Help").click();  // another control too
  await expect(card(page)).toHaveCount(0);
  await help.getByRole("button", {name: "Start the tour"}).click();
  await expect(title(page)).toHaveText("Your place on the sheet");
});

test("the topic on one's own sheet music points at the way to the library, which works then", async ({page}) => {
  await startTour(page, "Your own sheet music");
  await expect(card(page)).toContainText("“Add sheet music”");
  const [frame, link] = await Promise.all([page.locator(".frame"), page.locator(".back")].map(async place => (await place.boundingBox())!));
  expect(frame).toEqual(link);
  await page.getByRole("link", {name: "Back to library"}).click();
  await expect(card(page)).toHaveCount(0);
  await expect(button(page, "Add sheet music")).toBeVisible();
});
