import {expect, test} from "@playwright/test";
import {APP} from "./app.ts";
import {serve} from "./server.ts";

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
    expect(requested.filter(url => !url.startsWith(server.url) && !/^(data|blob):/.test(url))).toEqual([]);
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
