import {expect, test} from "@playwright/test";
import {fileURLToPath} from "node:url";
import {APP} from "./app.ts";
import {serve} from "./server.ts";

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

const TOO_OLD = {
  "en-GB": "This browser is too old for SheetCursor. Update it to use the app.",
  "de-CH": "Dieser Browser ist zu alt für SheetCursor. Aktualisiere ihn, um die App zu nutzen.",
  "fr-CH": "Ce navigateur est trop ancien pour SheetCursor. Mettez-le à jour pour utiliser l’application.",
  "it-CH": "Questo browser è troppo vecchio per SheetCursor. Aggiornalo per usare l’app.",
};
test("a browser that is too old is told so, in its language", async ({browser}) => {
  const server = await serve(APP);
  const told = async (locale: string, remove: () => void, withoutApp = false) => {
    const page = await browser.newPage({locale});
    await page.addInitScript(remove);
    if (withoutApp) await page.route("**/*.js", route => route.fulfill({contentType: "text/javascript", body: "not what this browser understands"}));
    await page.goto(server.url);
    await expect(page.locator("body")).toHaveText(TOO_OLD[locale as keyof typeof TOO_OLD], {useInnerText: true});
    await expect(page.getByRole("alert")).toBeVisible();
    await page.close();
  };
  const noGroups = () => { delete (Map as Partial<MapConstructor>).groupBy; };
  try {
    await Promise.all(Object.keys(TOO_OLD).map(locale => told(locale, noGroups)));
    await told("en-GB", () => { delete (HTMLElement.prototype as Partial<HTMLElement>).popover; });
    await told("en-GB", noGroups, true);  // much older ones can't even read the app's code
  } finally {
    server.stop();
  }
});

test("the old address of the test page's credits leads to the new one", async ({page}) => {
  const server = await serve(APP);
  try {
    await page.route("**/scan-test/credits.html", route => route.fulfill({contentType: "text/html", body: "the credits"}));
    await page.goto(`${server.url}credits.html`);
    await expect(page).toHaveURL(`${server.url}scan-test/credits.html`);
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
