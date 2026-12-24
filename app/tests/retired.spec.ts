// The scan test page is gone. Its addresses lead to the app, and what it kept in the browser goes.
import {expect, test as base, type Page} from "@playwright/test";
import {cp, readFile, rm, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {APP} from "./app.ts";
import {serve} from "./server.ts";

const OLD_PAGE = fileURLToPath(new URL("old-page", import.meta.url));  // a small stand-in, with the real page's worker:
const OLD_WORKER = fileURLToPath(new URL("../../proof/web/sw.js", import.meta.url));

type Server = Awaited<ReturnType<typeof serve>>;
const test = base.extend<{server: Server}>({
  serviceWorkers: "allow",
  server: async ({}, use) => {
    const server = await serve(APP);
    await use(server);
    server.stop();
  },
});

const h1 = (page: Page) => page.locator("h1");
/** The page has arrived in the app and stays there. */
async function inTheApp(page: Page, server: Server) {
  await expect(page).toHaveURL(server.url);
  await expect(h1(page)).toBeVisible();
  let loads = 0;
  page.on("domcontentloaded", () => { loads++; });
  await page.waitForTimeout(500);
  expect(loads).toBe(0);
}
const kept = (page: Page) => page.evaluate(async () => ({
  caches: (await caches.keys()).map(name => name.replace(/(sheetcursor-app-).*/, "$1")).sort(),
  workers: (await navigator.serviceWorker.getRegistrations()).map(({scope}) => new URL(scope).pathname),
  stored: Object.keys(localStorage).filter(key => /^(proof-|another-|sheetcursor-scanner$)/.test(key)).sort(),
}));
const ONLY_OTHERS = {caches: ["another-project", "sheetcursor-app-", "sheetcursor-scanner"], workers: ["/sheetcursor/"], stored: ["another-project", "sheetcursor-scanner"]};

/** Visits the app and then the old page, until each has its worker and its files. */
async function visitOld(page: Page, server: Server, old: string) {
  await cp(APP, old, {recursive: true});
  await rm(join(old, "scan-test"), {recursive: true, force: true});
  await cp(OLD_PAGE, join(old, "scan-test"), {recursive: true});
  await cp(OLD_WORKER, join(old, "scan-test/sw.js"));
  server.publish(old);
  await page.goto(server.url);
  await expect(h1(page)).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.goto(`${server.url}scan-test/`);
  await page.evaluate(async () => {
    for (const name of ["another-project", "sheetcursor-scanner"]) await caches.open(name);
    for (const key of ["proof-running", "proof-gpu-0123456789ab", "another-project", "sheetcursor-scanner"]) localStorage.setItem(key, "{}");
  });
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.scope)).toBe(`${server.url}scan-test/`);
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(`${server.url}scan-test/sw.js`);
}

test("who comes back to the old page gets the app, and only what was that page's goes", async ({page, server}, info) => {
  await visitOld(page, server, info.outputPath("old"));
  server.publish(APP);
  await page.reload();
  await inTheApp(page, server);
  await expect.poll(() => kept(page), {timeout: 15_000}).toEqual(ONLY_OTHERS);
});

test("a tab that still shows the old page is taken along", async ({context, page, server}, info) => {
  await visitOld(page, server, info.outputPath("old"));
  server.publish(APP);
  const other = await context.newPage();
  await other.goto(`${server.url}scan-test/`);
  await inTheApp(other, server);
  await inTheApp(page, server);
  await expect.poll(() => kept(page)).toEqual(ONLY_OTHERS);
});

// GitHub's servers can answer with the old page for minutes, and the old worker without a connection
test("the old page leads to the app too, once the new worker is there", async ({page, server}, info) => {
  const old = info.outputPath("old"), mixed = info.outputPath("mixed");
  await visitOld(page, server, old);
  await cp(old, mixed, {recursive: true});
  await cp(join(APP, "scan-test"), join(mixed, "scan-test"), {recursive: true});
  // the real one looks into its cache now and then, which makes it anew
  const looks = `<script>setInterval(() => caches.open("scan-test-0123456789ab"), 5);</script>`;
  await writeFile(join(mixed, "scan-test/index.html"), `${await readFile(join(OLD_PAGE, "index.html"), "utf8")}${looks}`);
  server.publish(mixed);
  await page.reload();
  await inTheApp(page, server);
  await expect.poll(() => kept(page)).toEqual(ONLY_OTHERS);
});

test("each old address leads to the app, and back leads to where one came from", async ({page, server}) => {
  for (const address of ["scan-test/", "scan-test/?pages=x.png", "scan-test/credits.html", "credits.html"]) {
    await page.goto(`${server.url}app.webmanifest`);
    await page.goto(server.url + address);
    await inTheApp(page, server);
    await page.goBack();
    await expect(page).toHaveURL(`${server.url}app.webmanifest`);
  }
});
