// A piece for the electric guitar: the neck, the choice of instrument and sound, and what is downloaded for it.
import type {Page} from "@playwright/test";
import {expect, openExample, test} from "./app.ts";
import {addTabPiece} from "./reading.ts";

const button = (page: Page, name: string) => page.getByRole("button", {name, exact: true});
const choice = (page: Page, name: string) => page.getByRole("menuitemradio", {name});
const openMenu = (page: Page) => button(page, "Instrument and sound").click();

/** From now on the example is a page for guitar, of which the reader left out the tablature: E3, which is the lowest string, C5, and D3, which is too low. */
async function useTabPage(page: Page) {
  const note = (step: string, octave: number, x: number) =>
    `<note><!-- imgpos: ${x}, 0 --><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration></note>`;
  await page.route("**/pieces/fuer-elise/page-1.layout.json", route => route.fulfill({json: {width: 1000, height: 1400, tab: true, systems: [{top: 0.1, bottom: 0.2, bars: [0.1, 0.9]}]}}));
  await page.route("**/pieces/fuer-elise/page-1.musicxml", route => route.fulfill({body: `<score-partwise><part id="P1"><measure><attributes><divisions>1</divisions></attributes>
    ${note("E", 3, 200)}${note("C", 5, 400)}${note("D", 3, 600)}<note><rest/><duration>1</duration></note></measure></part></score-partwise>`}));
}

test("a sheet with tablature opens with the neck, and the piano is one choice away, also after a reload", async ({page}) => {
  await useTabPage(page);
  await openExample(page);
  const names = page.getByRole("group", {name: "Guitar"}), dot = page.locator(".neck .dot");
  await expect(names).toContainText("E3");
  await expect(dot).toHaveAttribute("data-place", "0 0");
  await expect(page.getByRole("group", {name: "Hands"}).or(button(page, "Sustain pedal")).or(page.locator(".keys"))).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(dot).toHaveText("C");
  await expect(page.getByRole("listitem").filter({hasText: "C5: string 2, fret 1"})).toBeAttached();
  await page.keyboard.press("ArrowRight");
  await expect(names).toContainText("not on the neck");
  await expect(dot).toHaveCount(0);
  await page.keyboard.press("k");
  await expect(names.or(page.locator(".neck"))).toHaveCount(0);
  await page.keyboard.press("k");

  await button(page, "Instrument and sound").focus();
  await page.keyboard.press("Enter");
  await expect(choice(page, "Electric guitar")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect(page.locator(".keys")).toBeVisible();
  await expect(button(page, "Instrument and sound")).toBeFocused();
  await expect(page.getByRole("group", {name: "Hands"})).toBeVisible();
  await expect(button(page, "Sustain pedal")).toBeVisible();
  await page.reload();
  await expect(page.locator(".keys")).toBeVisible();
});

test("a sound is downloaded once it is chosen, and only that one", async ({page}) => {
  const asked: string[] = [];
  page.on("request", request => { if (request.url().includes("/sounds/guitar/")) asked.push(request.url().replace(/.*\/sounds\/guitar\//, "")); });
  const of = (sound: string) => asked.filter(path => path.startsWith(sound)).length;
  await openExample(page);
  await openMenu(page);
  await expect(page.getByRole("group", {name: "Sound"})).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual([]);
  await choice(page, "Electric guitar").click();
  await expect.poll(() => of("clean/")).toBe(13);
  expect(of("crunch/")).toBe(0);
  await openMenu(page);
  await expect(choice(page, "Crunch")).toContainText("1.8 MB to download");
  await choice(page, "Crunch").click();
  await expect.poll(() => of("crunch/")).toBe(19);
  expect(of("clean/")).toBe(13);
});

test("a piece of single staves without tablature can be changed to the guitar too", async ({page}) => {
  const part = (id: string) => `<part id="${id}"><measure><note><pitch><step>E</step><octave>3</octave></pitch><duration>4</duration></note></measure></part>`;
  await page.route("**/pieces/fuer-elise/page-1.layout.json", route => route.fulfill({json: {width: 1000, height: 1400, systems: [{top: 0.1, bottom: 0.2, bars: [0.1, 0.9]}]}}));
  await page.route("**/pieces/fuer-elise/page-1.musicxml", route => route.fulfill({body: `<score-partwise>${part("P1")}${part("P2")}</score-partwise>`}));
  await openExample(page);
  await expect(page.locator(".keys")).toHaveCount(0);
  await button(page, "Piano").click();
  await choice(page, "Electric guitar").click();
  await expect(page.locator(".neck .dot")).toHaveAttribute("data-place", "0 0");
  await expect(page.getByRole("group", {name: "Voice"})).toBeVisible();
});

test("a sound that can't be loaded is said, and simple tones stand in until it can", async ({page}) => {
  const status = page.getByRole("status").filter({hasText: "guitar sound couldn't be loaded"});
  await page.route("**/sounds/guitar/clean/64.flac", route => route.abort());
  await useTabPage(page);
  await openExample(page);
  await expect(status).toBeVisible();
  await page.unroute("**/sounds/guitar/clean/64.flac");
  await button(page, "Play").click();
  await expect(status).toHaveCount(0);
});

test("a stored sheet gets its tablature by itself, and the line to play is chosen and kept", async ({page}) => {
  await addTabPiece(page);
  const dot = page.locator(".neck .dot"), band = page.locator(".band"), title = page.getByRole("group", {name: "Which line do you play?"});
  await expect(button(page, "Electric guitar")).toBeVisible();
  await openMenu(page);
  await expect(title.getByRole("menuitemradio")).toHaveText(["Line 1: notes", "Line 2: fret numbers", "Line 3: fret numbers"]);
  const above = (await band.boundingBox())!.y;
  await choice(page, "Line 3: fret numbers").click();
  await expect(dot).toHaveAttribute("data-place", "5 5");
  await expect.poll(async () => (await band.boundingBox())!.y).toBeGreaterThan(above);
  await page.keyboard.press("ArrowRight");
  await expect(dot).toHaveAttribute("data-place", "5 7");

  // the other lines are heard and shown only if they are wanted
  await expect(page.getByRole("group", {name: "Line 2"})).toHaveCount(0);
  await button(page, "Other lines").click();
  await expect(page.getByRole("group", {name: "Line 2"})).toContainText("G2");
  await button(page, "Other lines").click();

  // a correction stays in its line
  await page.keyboard.press("e");
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("group", {name: "Guitar"})).toContainText("C5");
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => new Promise(done => {
    indexedDB.open("sheetcursor").onsuccess = event => {
      const db = (event.target as IDBOpenDBRequest).result;
      db.transaction("pages").objectStore("pages").get("Riff 1").onsuccess = ({target}) => { db.close(); done((target as IDBRequest).result.edits?.length); };
    };
  }))).toBe(1);
  await page.reload();
  await expect(page.getByRole("group", {name: "Guitar"})).toContainText("A4");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("group", {name: "Guitar"})).toContainText("C5");
  await openMenu(page);
  await expect(choice(page, "Line 3: fret numbers")).toHaveAttribute("aria-checked", "true");
  await choice(page, "Line 1: notes").click();
  await page.keyboard.press("Home");
  await expect(page.getByRole("group", {name: "Guitar"})).toContainText("E5");
  await openMenu(page);
  await choice(page, "Piano").click();
  await expect(button(page, "Other lines").or(button(page, "Voice"))).toHaveCount(0);
});
