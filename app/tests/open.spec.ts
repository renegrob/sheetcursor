import {expect, test} from "@playwright/test";
import {fileURLToPath} from "node:url";
import {serve} from "./server.ts";

const APP = fileURLToPath(new URL("../dist", import.meta.url));
const OLD_PAGE = fileURLToPath(new URL("old-page", import.meta.url));  // sw.js is the old one, unchanged

test("the built app opens from its subfolder and asks only its own address", async ({page}) => {
  const server = await serve(APP);
  const errors: string[] = [], requested: string[] = [];
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => requested.push(request.url()));
  try {
    await page.goto(server.url, {waitUntil: "networkidle"});
    await expect(page).toHaveTitle("SheetCursor");
    await expect(page.locator("h1")).toBeVisible();
    expect(errors).toEqual([]);
    expect(requested.filter(url => !url.startsWith(server.url) && !url.startsWith("data:"))).toEqual([]);
  } finally {
    server.stop();
  }
});

// The test page lived at this address before. Its service worker and its files are still in those browsers.
test("a browser with the old test page's service worker gets the app and loses that worker", async ({page}) => {
  const server = await serve(OLD_PAGE);
  const kept = () => page.evaluate(async () =>
    ({workers: (await navigator.serviceWorker.getRegistrations()).length, caches: (await caches.keys()).sort()}));
  try {
    await page.goto(server.url);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      await caches.open("another-project");  // the same address has other sites too
    });
    expect(await kept()).toEqual({workers: 1, caches: ["another-project", "proof-0123456789ab"]});

    server.publish(APP);
    await page.goto(server.url);
    await expect(page).toHaveTitle("SheetCursor");
    await expect.poll(kept, {timeout: 20_000}).toEqual({workers: 0, caches: ["another-project"]});  // Chrome picks when to look for a new worker

    await page.goto(server.url);
    await expect(page).toHaveTitle("SheetCursor");
    expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
    expect(await kept()).toEqual({workers: 0, caches: ["another-project"]});
  } finally {
    server.stop();
  }
});
