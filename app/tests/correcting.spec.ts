// Correcting notes on the screen, and that nothing of it gets lost.
import type {Page} from "@playwright/test";
import {addPieces, expect, openExample, test} from "./app.ts";
import {doubtfulScan, rawScan, standIn, storeScan} from "./reading.ts";

test.use({contextOptions: {reducedMotion: "reduce"}});

const button = (page: Page, name: string | RegExp) => page.getByRole("button", {name, exact: true});
const row = (page: Page, name: string) => page.getByRole("group", {name, exact: true});
const entry = (page: Page, name: string | RegExp) => page.locator("[role=menu]:popover-open button").filter({hasText: name});
const picked = (page: Page) => page.locator(".note[aria-pressed=true]");
const place = (page: Page) => page.locator(".place");

/** What is stored for the example's page. */
const stored = (page: Page) => page.evaluate(() => new Promise<{kind: string}[]>(done => {
  indexedDB.open("sheetcursor").onsuccess = event => {
    const db = (event.target as IDBOpenDBRequest).result, request = db.transaction("pages").objectStore("pages").getAll();
    request.onsuccess = () => {
      db.close();
      done(request.result.find(page => page.piece === "fuer-elise").edits ?? []);
    };
  };
}));

async function start(page: Page) {
  await openExample(page);
  await page.keyboard.press("e");
  await expect(button(page, "Done")).toBeVisible();
}

test("with the mouse: a key gives the pitch, menus the length and new notes, and each change can be undone", async ({page}) => {
  await openExample(page);
  await button(page, "Correct notes").click();
  await expect(picked(page)).toHaveText("E5");
  await expect(button(page, "Tempo").or(page.getByRole("slider"))).toHaveCount(0);  // the bar stands in the place of the controls
  await page.locator("[data-key='74']").click();
  await expect(picked(page)).toHaveText("D5");
  await expect(page.locator(".key.struck")).toHaveText("D");
  await button(page, "Sharp").click();
  await expect(picked(page)).toHaveText("D♯5");

  await button(page, /^Length/).click();
  await entry(page, "eighth note").click();
  await expect(button(page, /^Length/)).toHaveAccessibleName("Length: eighth note");
  await button(page, "Add a note").click();
  await entry(page, "To this chord").click();
  await expect(row(page, "Right").getByRole("button")).toHaveCount(2);
  await row(page, "Right").getByRole("button").first().click();
  await expect(picked(page)).toHaveText("D♯5");
  await button(page, "Delete the note").click();
  await expect(row(page, "Right").getByRole("button")).toHaveCount(1);
  for (let i = 0; i < 5; i++) await button(page, "Undo").click();
  await expect(picked(page)).toHaveText("E5");
  await expect(button(page, "Undo")).toBeDisabled();
  await expect.poll(() => stored(page)).toEqual([]);

  await button(page, "Done").click();
  await expect(page.getByRole("slider")).toBeVisible();
  await expect(button(page, "Correct notes")).toBeFocused();
  await expect(page.locator(".note[aria-pressed]")).toHaveCount(0);
});

test("with the keys alone, and the instrument stays in view as long as notes are corrected", async ({page}) => {
  await openExample(page);
  await page.keyboard.press(" ");
  await expect(button(page, "Pause")).toBeVisible();
  await page.keyboard.press("e");
  await expect(button(page, "Done")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button(page, "Play")).toBeVisible();

  await openExample(page);
  await page.keyboard.press("k");
  await page.keyboard.press("e");
  await expect(page.locator(".keys")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(picked(page)).toHaveText("D5");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Delete");
  await expect(place(page)).toHaveText("Bar 1, step 1");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect(place(page)).toHaveText("Bar 0, step 1");
  await expect(picked(page)).toHaveText("E5");
  await page.keyboard.press("k");
  await expect(button(page, "Done")).toHaveCount(0);
  await expect(page.locator(".keys")).toHaveCount(0);
});

test("ten changes as fast as the key repeats are all there after a reload", async ({page}) => {
  await start(page);
  await page.evaluate(() => {
    for (let i = 0; i < 10; i++) document.body.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowUp", bubbles: true, repeat: i > 0}));
  });
  await expect(picked(page)).toHaveText("A6");
  await expect.poll(async () => (await stored(page)).length).toBe(10);
  await page.reload();
  await expect(row(page, "Right")).toContainText("A6");
  await page.keyboard.press("e");
  for (let i = 0; i < 9; i++) await page.keyboard.press("Control+z");
  await expect(picked(page)).toHaveText("F5");
});

test("a change in another tab shows up here, and one built on an older state is refused", async ({page, context}) => {
  await start(page);
  const other = await context.newPage();
  await start(other);
  await page.keyboard.press("ArrowUp");
  await expect(picked(other)).toHaveText("F5");
  await page.evaluate(() => { BroadcastChannel.prototype.postMessage = () => {}; });  // the other tab hears of nothing more
  await page.keyboard.press("ArrowUp");
  await expect.poll(async () => (await stored(page)).length).toBe(2);
  await other.keyboard.press("ArrowDown");
  await expect(other.getByRole("alert")).toHaveText(/This page was changed in another tab\./);
  await expect(picked(other)).toHaveText("G5");
  expect(await stored(page)).toHaveLength(2);
});

test("a change that doesn't fit on the device is taken back, and the reason is said", async ({page}) => {
  await start(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException("full", "QuotaExceededError"); };
  });
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("alert")).toContainText("There is not enough space on this device.");
  await expect(picked(page)).toHaveText("E5");
});

test("a repeat gets its signs and how often it is played, and the sheet shows them", async ({page}) => {
  await start(page);
  const repeat = button(page, "Repeat");
  await repeat.click();
  await expect(entry(page, "4×")).toHaveCount(0);
  await entry(page, /ends after bar/).click();
  await repeat.click();
  await entry(page, "4×").click();
  await expect(page.locator(".sign")).toHaveText("4×");
  await repeat.click();
  await expect(entry(page, "4×")).toHaveAttribute("aria-checked", "true");
  await entry(page, /ends after bar/).click();
  await expect(page.locator(".sign")).toHaveCount(0);  // as on the scan
});

test("back to the scan asks first", async ({page}) => {
  await start(page);
  await page.keyboard.press("ArrowUp");
  await expect(picked(page)).toHaveText("F5");
  await button(page, "More to take back").click();
  await entry(page, "Back to the scan").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", {name: "Cancel"}).click();
  await expect(picked(page)).toHaveText("F5");
  await button(page, "More to take back").click();
  await entry(page, "Back to the scan").click();
  await dialog.getByRole("button", {name: "Back to the scan"}).click();
  await expect(picked(page)).toHaveText("E5");
  await expect.poll(() => stored(page)).toEqual([]);
});

test("a tied note offers the next one of its pitch, or to take the tie away", async ({page}) => {
  await start(page);
  for (const _ of [1, 2]) {  // the same note three times
    await button(page, "Add a note").click();
    await entry(page, "After this note").click();
  }
  for (const _ of [1, 2]) await page.keyboard.press("ArrowLeft");
  const tie = button(page, "Tie"), kinds = async () => (await stored(page)).filter(({kind}) => kind === "tie").length;
  await tie.click();
  await expect(tie).toHaveAttribute("aria-pressed", "true");
  await tie.click();
  await entry(page, "Tie the next note of this pitch too").click();
  await expect(tie).toBeFocused();
  await expect.poll(kinds).toBe(4);
  await tie.click();  // no other one follows, so it goes at once
  await expect(tie).toHaveAttribute("aria-pressed", "false");
  await expect.poll(kinds).toBe(7);
});

test("reading a corrected page again asks first", async ({page}) => {
  await standIn(page);
  await page.goto("./");
  await addPieces(page, {title: "Suite"});
  await storeScan(page, "Suite 1", await rawScan("mayer"), {edits: [{when: 1, kind: "delete", note: 1}], previousEdits: [{when: 1, kind: "delete", note: 2}]});
  const open = () => page.getByRole("dialog");
  await page.locator(".piece", {hasText: "Suite"}).locator(".more").click();
  await page.locator("[role=menu]:popover-open button").nth(1).click();
  await open().getByRole("button", {name: "Read again"}).click();
  await expect(page.getByRole("heading", {name: "Read page 1 again?"})).toBeVisible();
  await expect(open().last()).toContainText("The older corrections, of the reading before that, are lost.");
  await page.getByRole("button", {name: "Cancel"}).click();
  await open().getByRole("button", {name: "Read again"}).click();
  await page.getByRole("button", {name: "Read again"}).last().click();
  await expect(page.getByRole("heading", {name: "Read the notes of your sheets?"})).toBeVisible();  // it is to be read
});

test("on the guitar a tapped fret gives note and string, and the dot stays on it", async ({page}) => {
  await start(page);
  await page.locator("[data-tour=correct]").click();
  await button(page, "Instrument and sound").click();
  await page.getByRole("menuitemradio", {name: "Electric guitar"}).click();
  await page.keyboard.press("e");
  const neck = page.locator(".neck"), dot = page.locator(".neck .dot.struck");
  const tap = async (fret: number, line: number) => {
    const {width, height} = (await neck.boundingBox())!, columns = await neck.locator("small").count() + 1;
    await neck.click({position: {x: (fret + 0.5) / columns * width, y: (line + 0.5) / 7 * height}});
  };
  await tap(2, 5);
  await expect(picked(page)).toHaveText("F♯3");  // written an octave higher than it sounds
  await expect(dot).toHaveAttribute("data-place", "0 2");
  await tap(5, 5);
  await expect(picked(page)).toHaveText("A3");
  await expect(dot).toHaveAttribute("data-place", "0 5");  // not the open string next to it
  await tap(22, 0);  // the last one of the neck, however few the piece needs
  await expect(picked(page)).toHaveText("D7");
});

test.describe("with a finger", () => {
  test.use({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});

  test("a note is picked, gets its pitch from a key of the keyboard, and goes", async ({page}) => {
    await openExample(page);
    await button(page, "Correct notes").tap();
    await page.locator("[data-key='77']").tap();
    await expect(picked(page)).toHaveText("F5");
    const key = (await page.locator("[data-key='77']").boundingBox())!;
    expect([key.width >= 30, key.x >= 0, key.x + key.width <= 390]).toEqual([true, true, true]);
    await button(page, "Delete the note").tap();
    await expect(picked(page)).not.toHaveText("F5");
  });
});

test("the library suggests a backup after corrections", async ({page}) => {
  await start(page);
  await page.keyboard.press("ArrowUp");
  await expect.poll(async () => (await stored(page)).length).toBe(1);
  await page.goto("./#library");
  await expect(page.getByRole("region", {name: "Backup"})).toContainText("New sheet music or corrections aren't backed up yet.");
});

test("places where a mistake is likely are marked until they are corrected or confirmed", async ({page}) => {
  await page.goto("./");
  await addPieces(page, {title: "Suite", pages: [false]});
  await storeScan(page, "Suite 1", await doubtfulScan());
  await page.getByRole("link", {name: "Suite"}).click();
  const places = (count: number) => button(page, count === 1 ? "1 place to check" : `${count} places to check`);
  const marks = page.locator(".doubt"), right = button(page, "This is right");
  await expect(marks).toHaveCount(2);
  await expect(marks.nth(1)).toHaveAccessibleName(/^Bar \d+: the lengths don't add up$/);
  await marks.nth(1).click();
  const bar = (await marks.nth(1).getAttribute("aria-label"))!.split(":")[0];
  await button(page, "Correct notes").click();
  await expect(place(page)).toContainText(bar);
  await places(2).click();  // after the last one the first
  await expect(marks.first()).toHaveAccessibleName(new RegExp(`^Bar \\d+: the note ${await picked(page).textContent()} may be wrong$`));
  await expect(right).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(right).toHaveCount(0);
  await places(1).click();
  await expect(place(page)).toContainText(bar);
  await right.click();
  await expect(marks).toHaveCount(0);
  await expect(page.getByRole("button", {name: /to check$/})).toHaveCount(0);
  await expect(button(page, "Undo")).toBeEnabled();
  await expect.poll(() => page.evaluate(() => document.activeElement?.matches("[data-tour=help]"))).toBe(true);
  await page.goto("./#library");
  await page.reload();
  await page.getByRole("link", {name: "Suite"}).click();
  await expect(page.locator(".band")).toBeVisible();
  await expect(page.locator("header .unchecked")).toHaveText("Not checked yet");
  await expect(marks).toHaveCount(0);
});
