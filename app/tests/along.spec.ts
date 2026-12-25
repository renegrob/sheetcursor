// Playing along with a MIDI keyboard.
import type {Page} from "@playwright/test";
import {expect, openExample, test} from "./app.ts";
import {plug, press, release, useMidi} from "./midi.ts";

test.use({contextOptions: {reducedMotion: "reduce"}});

const place = (page: Page) => page.locator(".place");
const button = (page: Page) => page.getByRole("button", {name: "Play along", exact: true});
const status = (page: Page) => page.locator(".controls [role=status]");

/** The example with the right hand, waiting for its keys. */
async function start(page: Page) {
  await openExample(page);
  await page.getByRole("button", {name: "Right", exact: true}).click();
  await page.keyboard.press("a");
  await expect(button(page)).toHaveAttribute("aria-pressed", "true");
}

test("the band waits for the right keys, and a wrong one is marked and named", async ({page}) => {
  await useMidi(page);
  await start(page);
  for (const [key, after] of [[76, "Bar 0, step 2"], [75, "Bar 1, step 1"], [76, "Bar 1, step 2"], [75, "Bar 1, step 3"], [76, "Bar 1, step 4"]] as const) {
    await press(page, key);
    await expect(place(page)).toHaveText(after);
    await release(page, key);
  }
  await press(page, 74);  // D5 instead of B4
  await expect(page.locator(".key[data-key='74']")).toHaveText("×");
  await expect(page.locator(".wrongs")).toHaveText("× D5");
  await expect(page.locator(".notes [role=status]")).toHaveText("wrong: D5");
  await page.evaluate(() => { (window as any).told = document.querySelector(".notes [role=status] span"); });
  await release(page, 74);
  await press(page, 74);
  await expect(page.locator(".wrongs .wrong")).toHaveCount(2);
  expect(await page.evaluate(() => (window as any).told.isConnected)).toBe(false);  // the same text anew, so that it is read again
  await press(page, 71);
  await expect(page.locator(".key[data-key='71']")).toContainText("✓");
  await expect(page.locator(".row .right")).toContainText("B4");
  await expect(place(page)).toHaveText("Bar 1, step 4");
  await release(page, 74);
  await expect(place(page)).toHaveText("Bar 1, step 5");
  await expect(page.locator(".wrongs")).toHaveCount(0);
});

test("a keyboard that goes is missed, and it goes on once it is back", async ({page}) => {
  await useMidi(page);
  await start(page);
  await page.getByRole("button", {name: "Choices for playing along"}).click();
  await expect(page.getByRole("menu")).toContainText("Connected: Test piano");
  await page.keyboard.press("Escape");
  await plug(page, false);
  await expect(status(page)).toContainText("No MIDI keyboard found");
  await plug(page, true);
  await expect(status(page)).toBeEmpty();
  await press(page, 76);
  await expect(place(page)).toHaveText("Bar 0, step 2");
  await button(page).click();
  await press(page, 75);
  await expect(place(page)).toHaveText("Bar 0, step 2");
});

test("a refusal is explained, and the tour switches it off", async ({page}) => {
  await useMidi(page, {answer: "no"});
  await start(page);
  await expect(status(page)).toContainText("doesn't let SheetCursor hear your keyboard");
  await page.getByRole("button", {name: "Help", exact: true}).click();
  await page.getByRole("dialog").getByRole("button", {name: "Step by step"}).click();
  await expect(button(page)).toHaveAttribute("aria-pressed", "false");
});

test("it is offered only for the piano, and only where the browser can do it", async ({page, context}) => {
  await useMidi(page);
  await openExample(page);
  await expect(button(page)).toBeVisible();
  await page.getByRole("button", {name: "Instrument and sound"}).click();
  await page.getByRole("menuitemradio", {name: "Electric guitar"}).click();
  await expect(button(page)).toHaveCount(0);
  const other = await context.newPage();
  await useMidi(other, {answer: "impossible"});
  await openExample(other);
  await other.getByRole("button", {name: "Instrument and sound"}).click();
  await other.getByRole("menuitemradio", {name: "Piano"}).click();
  await expect(other.getByRole("button", {name: "Sustain pedal"})).toBeVisible();
  await expect(button(other)).toHaveCount(0);
});

test("on a phone the switch is in the menu, with whether the app plays the other hand, and what it does is kept", async ({page}) => {
  await useMidi(page);
  await page.setViewportSize({width: 390, height: 844});
  await openExample(page);
  const choice = (name: string) => page.getByRole("menuitemcheckbox", {name});
  await button(page).click();
  await expect(choice("The app plays the other hand")).toHaveCount(0);  // both are the user's
  await choice("Play along").click();
  await page.getByRole("button", {name: "Left", exact: true}).click();
  await page.getByRole("button", {name: "Play along: on"}).click();
  await expect(choice("Play along")).toHaveAttribute("aria-checked", "true");
  await choice("The app plays the other hand").click();
  await choice("My keys sound in the app").click();
  await page.reload();
  await page.getByRole("button", {name: "Left", exact: true}).click();
  await button(page).click();
  await expect(choice("Play along")).toHaveAttribute("aria-checked", "false");
  await expect(choice("The app plays the other hand")).toHaveAttribute("aria-checked", "false");
  await expect(choice("My keys sound in the app")).toHaveAttribute("aria-checked", "true");
  await page.setViewportSize({width: 340, height: 700});
  await expect(button(page)).toHaveCount(0);
});

test("if that is chosen, the names of the pressed keys stand above the button, and nothing moves", async ({page}) => {
  await useMidi(page);
  await start(page);
  const names = page.locator(".pressed"), top = () => page.locator(".controls").evaluate(controls => controls.getBoundingClientRect().top);
  await press(page, 61);
  await expect(page.locator(".wrongs")).toBeVisible();
  await expect(names).toHaveCount(0);
  const before = await top();
  await page.getByRole("button", {name: "Choices for playing along"}).click();
  await page.getByRole("menuitemcheckbox", {name: "Show the names of my keys"}).click();
  await page.keyboard.press("Escape");
  await press(page, 65);
  await expect(names).toHaveText("C♯4 F4");
  const [bubble, split] = await Promise.all([names.boundingBox(), page.locator("[data-tour=along]").boundingBox()]);
  expect(bubble!.y + bubble!.height).toBeLessThanOrEqual(split!.y);
  expect(await top()).toBe(before);
});
