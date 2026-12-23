// The built app, served as on the web, for tests that use it. `page.goto("./")` opens it.
import {test as base, type Page} from "@playwright/test";
import {fileURLToPath} from "node:url";
import {serve} from "./server.ts";

export {expect} from "@playwright/test";

export const APP = fileURLToPath(new URL("../dist", import.meta.url));

export const test = base.extend<{}, {address: string}>({
  address: [async ({}, use) => {
    const server = await serve(APP);
    await use(server.url);
    server.stop();
  }, {scope: "worker"}],
  baseURL: ({address}, use) => use(address),
});

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** From now on the example is a page with a voice, and without pedal marks. */
export async function useVoicePage(page: Page) {
  const example = "**/pieces/fuer-elise/page-1";
  await page.route(`${example}.jpg`, route => route.fulfill({path: file("../../proof/web/images/faehrmann-scan.png")}));
  await page.route(`${example}.layout.json`, route => route.fulfill({path: file("pages/faehrmann.layout.json")}));
  await page.route(`${example}.musicxml`, route => route.fulfill({path: file("../../proof/tests/stored/faehrmann-scan.musicxml")}));
}
