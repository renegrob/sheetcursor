import type {Page} from "@playwright/test";
import {expect, test} from "./app.ts";
import {addSheets, agree, fail, finish, rawScan, reading, standIn, type Sheet} from "./reading.ts";

test.use({contextOptions: {reducedMotion: "reduce"}, viewport: {width: 1280, height: 900}});
test.beforeEach(({page}) => standIn(page));

const button = (page: Page, name: string) => page.getByRole("button", {name, exact: true});
const dialog = (page: Page, name: string) => page.getByRole("dialog", {name, exact: true});
const card = (page: Page, title: string) => page.locator(".piece").filter({hasText: title});
const image = (page: Page, number: number) => page.getByRole("img", {name: `Page ${number} of Waltz`});
const place = (page: Page) => page.locator(".place");
const bandTop = (page: Page) => page.locator(".band").evaluate(band => band.getBoundingClientRect().top);

/** A piece "Waltz" with these pages, of which the first is being read. */
async function begin(page: Page, ...sheets: Sheet[]) {
  await page.goto("./");
  await addSheets(page, "Waltz", ...sheets);
  await agree(page);
  await expect(reading(page)).toContainText(`Reading page 1 of ${sheets.length} of “Waltz”`);
}
const open = (page: Page) => page.getByRole("link", {name: "Waltz"}).click();
async function openPages(page: Page) {
  await button(page, "More for Waltz").click();
  await page.getByRole("menuitem", {name: "Pages", exact: true}).click();
}
const rows = (page: Page) => dialog(page, "Pages of Waltz").getByRole("listitem");

/** The first bars of a page are missing, as if they were read as one. */
async function withFewerBars(name: Sheet) {
  const raw = await rawScan(name);
  return {...raw, xml: raw.xml.replace(/(<measure number="2".*?<\/measure>)/s, "")};
}

test("before the first download it says how much that is, and the pages can wait", async ({page}) => {
  await page.goto("./");
  await addSheets(page, "Waltz", "mayer");
  const question = dialog(page, "Read the notes of your sheets?");
  await expect(question).toContainText(/downloads its scanner: about \d+ MB, only once/);
  await expect(question).toContainText(/about \d+ MB of free space/);
  await expect(question).toContainText("never uploaded");
  await question.getByRole("button", {name: "Practise without scanning"}).click();
  await expect(question).toBeHidden();
  await expect(page.getByRole("link", {name: "Waltz"})).toBeFocused();
  await expect(card(page, "Waltz")).toContainText("Not read yet");
  await expect(reading(page)).toContainText("The notes of 1 page are not read yet.");
  await page.reload();
  await button(page, "Read the notes").click();
  await agree(page);
  await expect(reading(page)).toContainText("Reading page 1 of 1");
  await expect(reading(page)).toContainText(/left/);
  await expect(card(page, "Waltz")).toContainText("Being read");
  await finish(page, await rawScan("mayer"));
  await expect(card(page, "Waltz")).toContainText("Not checked yet");
  await expect(reading(page)).toBeHidden();
});

test("a page appears below by itself while page 1 is practised, by steps and while it plays", async ({page}) => {
  await begin(page, "mayer", "beyer", "mendelssohn");
  await open(page);
  await expect(page.getByRole("main")).toContainText("As soon as one page is read, you can practise it here.");
  await finish(page, await rawScan("mayer"));
  await expect(image(page, 1)).toBeVisible();
  await expect(page.getByText("Page 2 is being read")).toBeAttached();
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowRight");
  const before = [await place(page).textContent(), await bandTop(page), await page.locator(".keyboard, [data-tour=notes]").first().boundingBox()];
  await finish(page, await rawScan("beyer"));
  await expect(image(page, 2)).toBeAttached();
  expect([await place(page).textContent(), await bandTop(page), await page.locator(".keyboard, [data-tour=notes]").first().boundingBox()]).toEqual(before);

  await page.keyboard.press("m");
  await page.keyboard.press(" ");
  await expect(button(page, "Pause")).toBeVisible();
  await finish(page, await rawScan("mendelssohn"));
  await expect(image(page, 3)).toBeAttached();
  await expect(button(page, "Pause")).toBeVisible();
  const there = await place(page).textContent();
  await expect.poll(() => place(page).textContent()).not.toBe(there);  // it goes on
  await expect(page.getByRole("alert")).toHaveCount(0);
});

for (const [device, viewport] of [["computer", {width: 1280, height: 900}], ["phone", {width: 390, height: 844}]] as const) {
  test(`the current line stays where it is when a page before it joins, or is read again with other bars, on a ${device}`, async ({page}) => {
    await page.setViewportSize(viewport);
    await begin(page, "mayer", "beyer");
    await fail(page, "memory");
    await finish(page, await rawScan("beyer"));
    await expect(reading(page)).toBeHidden();
    await open(page);
    await expect(image(page, 2)).toBeVisible();
    await expect(page.getByText("too little memory for this page")).toBeAttached();
    const box = (await image(page, 2).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.3);
    const [, step] = (await place(page).textContent())!.split(", "), top = await bandTop(page);
    await page.locator(".gap").getByRole("button", {name: "Try again"}).evaluate((button: HTMLElement) => button.click());  // without scrolling there
    await expect.poll(() => bandTop(page)).toBe(top);
    await finish(page, await rawScan("mayer"));
    await expect(image(page, 1)).toBeAttached();
    await expect.poll(async () => Math.abs(await bandTop(page) - top)).toBeLessThan(1);
    await expect(place(page)).toContainText(step);

    await page.evaluate(() => { location.hash = "#library"; });
    await openPages(page);
    await rows(page).first().getByRole("button", {name: "Read again"}).click();
    await page.keyboard.press("Escape");
    await open(page);
    const again = (await image(page, 2).boundingBox())!;
    await page.locator(".scroller").evaluate((sheet, by) => sheet.scrollBy(0, by), again.y);
    const second = (await image(page, 2).boundingBox())!;
    await page.mouse.click(second.x + second.width / 2, second.y + second.height * 0.3);
    await expect(page.locator(".view").last().locator(".band")).toBeAttached();
    const now = await bandTop(page), bar = await place(page).textContent();
    await finish(page, await withFewerBars("mayer"));
    await expect(place(page)).not.toHaveText(bar!);  // one bar fewer before it
    expect(Math.abs(await bandTop(page) - now)).toBeLessThan(1);
  });
}

test("on a narrow phone the current line stays when what stands in for a page before it needs more room", async ({page}) => {
  await page.setViewportSize({width: 320, height: 640});
  await begin(page, "mayer", "beyer");
  await fail(page, "failed");
  await finish(page, await rawScan("beyer"));
  await open(page);
  await expect(image(page, 2)).toBeVisible();
  const box = (await image(page, 2).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.3);
  const gap = page.locator(".gap"), height = () => gap.evaluate(gap => gap.getBoundingClientRect().height), low = await height(), top = await bandTop(page);
  await gap.getByRole("button", {name: "Try again"}).evaluate((button: HTMLElement) => button.click());
  await expect(gap).toContainText("is being read");
  expect(Math.abs(await bandTop(page) - top)).toBeLessThan(1);
  await finish(page, {...await rawScan("mayer"), xml: "<nonsense"});
  await expect(gap).toContainText("Save the raw reading");
  expect(await height()).toBeGreaterThan(low + 5);
  expect(Math.abs(await bandTop(page) - top)).toBeLessThan(1);
});

test("music that comes to a page that isn't ready pauses there and says so", async ({page}) => {
  await begin(page, "mayer", "beyer");
  await finish(page, await rawScan("mayer"));
  await open(page);
  await expect(image(page, 1)).toBeVisible();
  await page.locator(".scroller").evaluate(sheet => sheet.scrollTo(0, 5000));
  const low = (await image(page, 1).boundingBox())!;
  await page.mouse.click(low.x + low.width * 0.83, low.y + low.height * 0.85);
  await page.getByRole("slider", {name: "Tempo"}).press("End");
  await button(page, "Play").click();
  await expect(page.getByText("Page 2 isn't ready yet.")).toBeVisible({timeout: 15_000});
  await expect(button(page, "Play")).toBeVisible();
  await finish(page, await rawScan("beyer"));
  await expect(page.getByText("Page 2 isn't ready yet.")).toBeHidden();
  await button(page, "Play").click();
  await expect(page.locator(".view").nth(1).locator(".band")).toBeAttached({timeout: 15_000});
});

test("a page is read again, and the reading before that can be used", async ({page}) => {
  await begin(page, "mayer");
  await finish(page, await rawScan("mayer"));
  await openPages(page);
  await expect(rows(page).getByRole("button", {name: "Use the previous reading"})).toHaveCount(0);
  await rows(page).getByRole("button", {name: "Read again"}).click();
  await expect(rows(page)).toContainText("Being read");
  await finish(page, await withFewerBars("mayer"));
  await rows(page).getByRole("button", {name: "Use the previous reading"}).click();
  await page.keyboard.press("Escape");
  await open(page);
  await expect(page.locator(".band")).toBeVisible();
  await button(page, "Loop").click();
  const full = await page.getByLabel("Loop to bar").locator("option").count();
  await page.getByRole("link", {name: "Back to library"}).click();
  await openPages(page);
  await rows(page).getByRole("button", {name: "Use the previous reading"}).click();
  await page.keyboard.press("Escape");
  await open(page);
  await button(page, "Loop").click();
  await expect(page.getByLabel("Loop to bar").locator("option")).toHaveCount(full - 1);
});

test("a page that failed says why and gives its raw reading, one without staves is passed over, and a doubt is told", async ({page}) => {
  await begin(page, "mayer", "mayer", "mayer");
  const raw = await rawScan("mayer");
  await finish(page, {...raw, xml: "<nonsense"});
  await finish(page, {...raw, xml: "", systems: [], heads: [], barLines: []});
  await finish(page, {...raw, systems: raw.systems.map((system: object, i: number) => i ? system : {...system, staves: 1})});
  await openPages(page);
  await expect(rows(page).nth(0)).toContainText("could not be made out");
  await expect(rows(page).nth(0)).toContainText("It contains the notes of the sheet.");
  await expect(rows(page).nth(1)).toContainText("No sheet music was found");
  await expect(rows(page).nth(2)).toContainText("Probably not read well. It may help to take the picture again and add it anew.");
  const download = page.waitForEvent("download");
  await rows(page).nth(0).getByRole("button", {name: "Save the raw reading"}).click();
  expect((await download).suggestedFilename()).toBe("sheetcursor-reading.json");
  await page.keyboard.press("Escape");
  await open(page);
  await expect(image(page, 3)).toBeAttached();
  await expect(page.locator(".gap")).toHaveCount(1);  // only for the first
  await expect(page.locator("main > header")).toContainText("Page 3: probably not read well");
});

test("the app keeps the screen on while it reads, or asks for that", async ({page}) => {
  await page.addInitScript(() => {
    const scope = window as any;
    scope.on = 0;
    navigator.wakeLock.request = async () => {
      if (localStorage.getItem("refused")) throw new DOMException("", "NotAllowedError");
      scope.on++;
      return {release: async () => { scope.on--; }} as WakeLockSentinel;
    };
  });
  await begin(page, "mayer", "beyer");
  const on = () => page.evaluate(() => (window as any).on);
  await expect.poll(on).toBe(1);
  await expect(reading(page)).not.toContainText("keep the screen on");
  await button(page, "Stop").click();
  await expect.poll(on).toBe(0);
  await expect(reading(page)).toContainText("The notes of 2 pages are not read yet.");
  await page.evaluate(() => localStorage.setItem("refused", "1"));
  await button(page, "Read the notes").click();
  await expect(reading(page)).toContainText("Please keep the screen on");
});

test("closed in the middle, the app asks at the next visit whether to go on", async ({page}) => {
  await begin(page, "mayer", "beyer");
  await finish(page, await rawScan("mayer"));
  await expect(reading(page)).toContainText("Reading page 2 of 2");
  await expect.poll(() => page.evaluate(() => (window as any).pages.length)).toBe(1);
  await page.reload();
  await expect(reading(page)).toContainText("Reading was cut off");
  await expect(card(page, "Waltz")).toContainText("Pages read: 1 of 2");
  await button(page, "Go on").click();
  await finish(page, await rawScan("beyer"));
  await expect(reading(page)).toBeHidden();
  await expect(card(page, "Waltz")).not.toContainText("Pages read");
});

test("a second tab says that another one reads, shows its pages, and may delete the piece", async ({page, context}) => {
  await begin(page, "mayer", "beyer");
  const other = await context.newPage();
  await standIn(other);
  await other.goto("./");
  await expect(reading(other)).toContainText("Another tab is reading sheet music.");
  await open(other);
  await finish(page, await rawScan("mayer"));
  await expect(image(other, 1)).toBeVisible();
  await other.getByRole("link", {name: "Back to library"}).click();
  await button(other, "More for Waltz").click();
  await other.getByRole("menuitem", {name: "Delete", exact: true}).click();
  await dialog(other, "Delete “Waltz”?").getByRole("button", {name: "Delete"}).click();
  await expect(reading(page)).toBeHidden();  // at once
  await expect(reading(other)).toBeHidden();
  await expect(page.locator(".piece")).toHaveCount(1);
});

test("a piece that another tab deletes while it is practised says so where a page is missing", async ({page, context}) => {
  await begin(page, "mayer", "beyer");
  await finish(page, await rawScan("mayer"));
  await open(page);
  await expect(image(page, 1)).toBeVisible();
  const other = await context.newPage();
  await other.goto("./");
  await expect(reading(other)).toContainText("Another tab");
  await button(other, "More for Waltz").click();
  await other.getByRole("menuitem", {name: "Delete", exact: true}).click();
  await dialog(other, "Delete “Waltz”?").getByRole("button", {name: "Delete"}).click();
  await expect(page.locator(".gap")).toHaveText("This piece was deleted.");
  await expect(image(page, 1)).toBeVisible();
});

test("while the scanner arrives it says how much, and stopping ends that", async ({page}) => {
  await page.goto("./");
  await page.evaluate(() => { (window as any).trouble = "loads"; });
  await addSheets(page, "Waltz", "mayer");
  await agree(page);
  await expect(reading(page)).toContainText(/Downloading the scanner: 0 of \d+ MB/);
  await expect(reading(page)).not.toContainText("left");
  await expect.poll(() => page.evaluate(() => !!(window as any).load)).toBe(true);
  await page.evaluate(() => (window as any).load(37.5e6, 60e6));
  await expect(reading(page)).toContainText("Downloading the scanner: 37 of");
  await page.evaluate(() => (window as any).load(400e6, 400e6));
  await expect(reading(page)).toContainText("Getting ready…");
  await button(page, "Stop").click();
  await expect(reading(page)).toContainText("The notes of 1 page are not read yet.");
  await page.evaluate(() => { delete (window as any).trouble; });
  await button(page, "Read the notes").click();
  await finish(page, await rawScan("mayer"));
  await expect(reading(page)).toBeHidden();
});

test("if the storage is full once a page was read, it says that this reading is lost", async ({page}) => {
  await begin(page, "mayer");
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException("", "QuotaExceededError"); }; });
  await finish(page, await rawScan("mayer"));
  await expect(reading(page)).toContainText("not enough space to keep the notes of the page that was just read");
  await expect(card(page, "Waltz")).toContainText("Not read yet");
});

test("a problem with a page that doesn't wait is told where it was asked for, and it is tried again there", async ({page}) => {
  const trouble = (kind: string | null) => page.evaluate(kind => { (window as any).trouble = kind; }, kind);
  await begin(page, "mayer", "beyer");
  await finish(page, await rawScan("mayer"));
  await fail(page, "failed");
  await expect(reading(page)).toBeHidden();
  await trouble("download");
  await openPages(page);
  await rows(page).first().getByRole("button", {name: "Read again"}).click();
  await expect(rows(page).first()).toContainText("The download did not finish.");
  await page.keyboard.press("Escape");
  await expect(reading(page)).toContainText("The download did not finish.");
  await trouble(null);
  await button(page, "Try again").click();
  await finish(page, await withFewerBars("mayer"));
  await expect(reading(page)).toBeHidden();

  await trouble("outdated");
  await open(page);
  const gap = page.locator(".gap");
  await gap.getByRole("button", {name: "Try again"}).click();
  await expect(gap).toContainText("The app was updated.");
  await expect(gap.getByRole("button")).toHaveText(["Reload"]);
  await gap.getByRole("button", {name: "Reload"}).click();
  await expect(gap).toContainText("Something went wrong");
  await gap.getByRole("button", {name: "Try again"}).click();
  await finish(page, await rawScan("beyer"));
  await expect(image(page, 2)).toBeAttached();
});

test("a problem names its piece in the library, and isn't shown with another one", async ({page}) => {
  await page.goto("./");
  await page.evaluate(() => localStorage.setItem("sheetcursor-scanner", JSON.stringify({choice: {agreed: false, version: ""}})));
  await addSheets(page, "Aria", "mayer");
  await addSheets(page, "Waltz", "beyer");
  await page.evaluate(() => { (window as any).trouble = "download"; });
  await open(page);
  await button(page, "Read the notes").click();
  await agree(page);
  await expect(reading(page)).toContainText("The download did not finish.");
  await expect(reading(page)).not.toContainText("Waltz");  // it is the title of the screen
  await page.getByRole("link", {name: "Back to library"}).click();
  await expect(reading(page)).toContainText("Reading “Waltz” has paused.");
  await page.getByRole("link", {name: "Aria"}).click();
  await expect(reading(page)).toContainText("The notes of 1 page are not read yet.");
  await expect(button(page, "Read the notes")).toBeVisible();
});

test("after an update of the app it offers to reload", async ({page}) => {
  await page.goto("./");
  await page.evaluate(() => { (window as any).trouble = "outdated"; });
  await addSheets(page, "Waltz", "mayer");
  await agree(page);
  await expect(reading(page)).toContainText("The app was updated.");
  await button(page, "Reload").click();
  await expect(reading(page)).toContainText("The notes of 1 page are not read yet.");
});

test("reloads while a page is read don't slow reading down, and what crashes slowed down can be undone", async ({page}) => {
  await begin(page, "mayer");
  const limit = () => page.evaluate(() => JSON.parse(localStorage.getItem("sheetcursor-scanner")!).limit);
  const reading1 = () => expect.poll(() => page.evaluate(() => (window as any).pages.length)).toBe(1);
  for (let i = 0; i < 2; i++) {
    await reading1();
    await page.reload();
    await button(page, "Go on").click();
  }
  await reading1();
  expect(await limit()).toBeUndefined();

  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("sheetcursor-scanner")!);
    localStorage.setItem("sheetcursor-scanner", JSON.stringify({...saved, limit: "wasm"}));  // as after two crashes
  });
  await page.reload();
  await expect(reading(page)).toContainText("slower now, but safer");
  await button(page, "Try anyway").click();
  await reading1();
  expect(await limit()).toBeUndefined();
});

test("a failed download pauses, and says so with a button to try again", async ({page}) => {
  await page.goto("./");
  await page.evaluate(() => { (window as any).trouble = "download"; });
  await addSheets(page, "Waltz", "mayer");
  await agree(page);
  await expect(reading(page)).toContainText("The download did not finish.");
  await expect(card(page, "Waltz")).toContainText("Not read yet");
  await page.evaluate(() => { delete (window as any).trouble; });
  await button(page, "Try again").click();
  await finish(page, await rawScan("mayer"));
  await expect(reading(page)).toBeHidden();
});

test("a browser that can't read says why and what helps", async ({page}) => {
  await page.addInitScript(() => { delete (WebAssembly as any).Suspending; });
  await page.goto("./");
  await addSheets(page, "Waltz", "mayer");
  const why = dialog(page, "Notes can't be read here");
  await expect(why).toContainText("up-to-date Chrome or Edge");
  await expect(why).toContainText("import it here");
  await expect(why.getByRole("button", {name: "Try anyway"})).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(why).toBeHidden();
  await button(page, "Read the notes").click();
  await expect(why).toBeVisible();
});
