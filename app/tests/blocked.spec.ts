// The app in a Chrome that forbids all site data, as a setting of the profile. Only then does Chrome fail in its own ways.
import {chromium, type Page} from "@playwright/test";
import {mkdir, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {expect, test as base} from "./app.ts";
import {addSheets, finish, rawScan, reading, standIn} from "./reading.ts";

const test = base.extend<{page: Page}>({
  page: async ({baseURL, channel}, use, info) => {
    const profile = info.outputPath("profile");
    await mkdir(join(profile, "Default"), {recursive: true});
    await writeFile(join(profile, "Default/Preferences"), JSON.stringify({profile: {default_content_setting_values: {cookies: 2}}}));
    const context = await chromium.launchPersistentContext(profile, {channel, baseURL, reducedMotion: "reduce", viewport: {width: 1280, height: 900}});
    await use(await context.newPage());
    await context.close();
  },
});

test("with all site data blocked the example plays, and an own page is read, with a download each time", async ({page}) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await standIn(page);
  await page.goto("./");
  await expect(page.getByText("Pieces last only for this visit.")).toBeVisible();
  await page.getByRole("link", {name: "Für Elise"}).click();
  const place = page.locator(".place");
  await expect(place).toHaveText(/step 1$/);
  await page.keyboard.press("Space");
  await expect(place).not.toHaveText(/step 1$/);
  await page.getByRole("link", {name: "Back to library"}).click();

  await addSheets(page, "Waltz", "mayer");
  const question = page.getByRole("dialog", {name: "Read the notes of your sheets?"});
  await expect(question).toContainText("downloaded again each time");
  await expect(question).not.toContainText("only once");
  await question.getByRole("button", {name: "Start"}).click();
  await finish(page, await rawScan("mayer"));
  await expect(page.locator(".piece", {hasText: "Waltz"})).toContainText("Not checked yet");
  await expect(reading(page)).toBeHidden();

  await page.getByRole("button", {name: "Help", exact: true}).click();
  await page.getByText("What reading sheet music needs").click();
  await expect(page.getByRole("dialog", {name: "Help"})).toContainText("downloaded again each time");
  expect(errors).toEqual([]);
});
