import type {Page} from "@playwright/test";
import {addPieces, expect, storedPages, test} from "./app.ts";

test.use({contextOptions: {reducedMotion: "reduce"}});

const button = (page: Page, name: string) => page.getByRole("button", {name, exact: true});
const dialog = (page: Page, name: string) => page.getByRole("dialog", {name, exact: true});
const pieces = (page: Page) => page.getByRole("main").getByRole("link");
const card = (page: Page, title: string) => page.getByRole("listitem").filter({has: page.getByText(title, {exact: true})});
const titles = (page: Page) => page.locator(".piece b");
const place = (page: Page, text: string) => page.getByText(text, {exact: true});

async function choose(page: Page, title: string, item: string) {
  await button(page, `More for ${title}`).click();
  await page.getByRole("menuitem", {name: item, exact: true}).click();
}

/** The library with these pieces beside the example. */
async function openWith(page: Page, ...made: Parameters<typeof addPieces>[1][]) {
  await page.goto("./");
  await addPieces(page, ...made);
  await expect(pieces(page)).toHaveCount(made.length + 1);
}

/** The pages dialog of the only made-up piece. */
async function openPages(page: Page, pages: boolean[]) {
  await openWith(page, {title: "Made up", pages});
  await choose(page, "Made up", "Pages");
  await expect(rows(page)).toHaveCount(pages.length);
}
const rows = (page: Page) => dialog(page, "Pages of Made up").getByRole("listitem");
/** Changes of the library wait until the returned function is called. */
async function holdStorage(page: Page) {
  await page.evaluate(() => new Promise<void>(held => {
    indexedDB.open("sheetcursor").onsuccess = event => {
      const db = (event.target as IDBOpenDBRequest).result, store = db.transaction(["pieces", "pages", "pictures", "marks"], "readwrite").objectStore("marks");
      const wait = () => {
        if ((window as any).released) return db.close();
        store.get("nothing").onsuccess = wait;
      };
      wait();
      held();
    };
  }));
  return () => page.evaluate(() => { (window as any).released = true; });
}
const order = async (page: Page) => (await storedPages(page))["Made up"].map(id => id.slice(-1)).join("");

test("the app opens in the library, and the app's and the browser's back button lead there", async ({page}) => {
  await page.goto("./");
  await expect(titles(page)).toHaveText(["Für Elise"]);
  await expect(card(page, "Für Elise")).toContainText("1 page");
  await pieces(page).click();
  await expect(place(page, "Bar 0, step 1")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(place(page, "Bar 0, step 2")).toBeVisible();

  await page.reload();
  await expect(place(page, "Bar 0, step 1")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("#piece/fuer-elise");
  await page.goBack();
  await expect(titles(page)).toHaveText(["Für Elise"]);
  await page.goForward();
  await page.getByRole("link", {name: "Back to library"}).click();
  await expect(pieces(page)).toBeFocused();  // where you were

  await page.goto("./#piece/unknown");
  await expect(titles(page)).toHaveText(["Für Elise"]);
  await expect(page).toHaveURL(/\/sheetcursor\/$/);
});

test("a piece can be renamed and tagged, and the tags in use filter the list", async ({page}) => {
  await openWith(page, {title: "Waltz", tags: ["slow"]}, {title: "Aria"});
  await expect(titles(page)).toHaveText(["Aria", "Für Elise", "Waltz"]);
  await choose(page, "Aria", "Rename and tag");
  const form = dialog(page, "Rename and tag");
  await expect(form.getByLabel("Name")).toHaveValue("Aria");
  await form.getByLabel("Name").fill("Zauberflöte");
  await form.getByLabel("Tags").fill(" opera, , opera ");
  await form.getByRole("button", {name: "slow"}).click();  // a tag of another piece
  await expect(form.getByLabel("Tags")).toHaveValue("opera, slow");
  await page.keyboard.press("Tab");
  await form.getByRole("button", {name: "Save"}).click();
  await expect(titles(page)).toHaveText(["Für Elise", "Waltz", "Zauberflöte"]);
  await expect(button(page, "More for Zauberflöte")).toBeFocused();

  await page.reload();
  const tags = page.getByRole("group", {name: "Tags"}).getByRole("button");
  await expect(tags).toHaveText(["All", "opera", "slow"]);
  await tags.getByText("opera").click();
  await expect(titles(page)).toHaveText(["Zauberflöte"]);
  await choose(page, "Zauberflöte", "Rename and tag");
  await form.getByLabel("Name").fill("  ");  // keeps its name
  await form.getByLabel("Tags").fill("slow");
  await page.keyboard.press("Enter");
  await expect(tags).toHaveText(["All", "slow"]);
  await expect(titles(page)).toHaveText(["Für Elise", "Waltz", "Zauberflöte"]);  // the tag filtered by is gone
});

test("a piece is deleted only after a question", async ({page}) => {
  await openWith(page, {title: "Aria"});
  await choose(page, "Aria", "Delete");
  const question = dialog(page, "Delete “Aria”?");
  await expect(question).toContainText("This can't be undone.");
  await question.getByRole("button", {name: "Cancel"}).click();
  await expect(titles(page)).toHaveText(["Aria", "Für Elise"]);
  await expect(button(page, "More for Aria")).toBeFocused();
  await choose(page, "Aria", "Delete");
  await question.getByRole("button", {name: "Delete"}).click();
  await expect(titles(page)).toHaveText(["Für Elise"]);
  expect(Object.keys(await storedPages(page))).toEqual(["Für Elise"]);
});

test("several pieces are selected, tagged and deleted together", async ({page}) => {
  await openWith(page, {title: "Aria", tags: ["old"]}, {title: "Waltz"});
  await button(page, "Select").click();
  await expect(button(page, "Delete")).toBeDisabled();
  await button(page, "Select all").click();
  await expect(page.getByText("3 selected")).toBeVisible();
  await page.getByRole("checkbox", {name: "Für Elise"}).click();
  await button(page, "Add tags").click();
  await dialog(page, "Add tags").getByLabel("Tags").fill("new");
  await page.keyboard.press("Enter");
  await expect(card(page, "Aria")).toContainText("new · old");
  await expect(card(page, "Waltz")).toContainText("new");
  await expect(card(page, "Für Elise")).not.toContainText("new");

  await button(page, "Delete").click();
  const question = dialog(page, "Delete 2 pieces?");
  await expect(question.getByRole("listitem")).toHaveText(["Aria", "Waltz"]);
  await question.getByRole("button", {name: "Delete"}).click();
  await expect(titles(page)).toHaveText(["Für Elise"]);
  await button(page, "Done").click();
  await expect(pieces(page)).toHaveCount(1);
  await expect(button(page, "Select")).toBeFocused();
});

test("pages move with buttons, quickly too, and are deleted after a question", async ({page}) => {
  await openPages(page, [true, true, true]);
  await expect(button(page, "Move page 1 up")).toBeDisabled();
  await button(page, "Move page 1 down").focus();
  await page.keyboard.press("Enter");
  await expect(button(page, "Move page 2 down")).toBeFocused();  // it goes along with its page
  await page.keyboard.press("Enter");
  await expect(button(page, "Move page 3 up")).toBeFocused();
  await expect.poll(() => order(page)).toBe("231");
  await button(page, "Move page 3 up").evaluate((up: HTMLElement) => { up.click(); up.click(); });
  await expect.poll(() => order(page)).toBe("123");

  await button(page, "Delete page 2").click();
  const question = dialog(page, "Delete page 2?");
  await question.getByRole("button", {name: "Cancel"}).click();
  await expect(rows(page)).toHaveCount(3);
  await button(page, "Delete page 2").click();
  await question.getByRole("button", {name: "Delete"}).click();
  await expect(rows(page)).toHaveCount(2);
  expect(await order(page)).toBe("13");
  await expect(button(page, "Delete page 2")).toBeFocused();
});

for (const pointer of ["mouse", "finger"] as const) {
  test.describe(`with the ${pointer}`, () => {
    test.use({hasTouch: pointer === "finger", viewport: pointer === "finger" ? {width: 390, height: 844} : {width: 1440, height: 900}});
    test("pages are dragged to their place, also beyond what is in view", async ({page}) => {
      await openPages(page, Array(9).fill(true));
      const devtools = await page.context().newCDPSession(page);
      const grip = async (row: number) => {
        const box = (await rows(page).nth(row).locator(".grip").boundingBox())!;
        return {x: box.x + box.width / 2, y: box.y + box.height / 2};
      };
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", at?: {x: number; y: number}) =>
        devtools.send("Input.dispatchTouchEvent", {type, touchPoints: at ? [at] : []});
      const press = async (at: {x: number; y: number}) => {
        if (pointer === "finger") return touch("touchStart", at);
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
      };
      const move = async (from: {x: number; y: number}, to: {x: number; y: number}) => {
        for (let i = 1; i <= 8; i++) {
          const at = {x: from.x, y: from.y + (to.y - from.y) * i / 8};
          await (pointer === "finger" ? touch("touchMove", at) : page.mouse.move(at.x, at.y));
        }
      };
      const release = () => pointer === "finger" ? touch("touchEnd") : page.mouse.up();

      const [first, third] = [await grip(0), await grip(2)];
      await press(first);
      await move(first, third);
      await release();
      await expect.poll(() => order(page)).toBe("231456789");

      const height = page.viewportSize()!.height, start = await grip(0);
      await press(start);
      await move(start, {x: start.x, y: height - 20});  // held at the lower edge, the list scrolls along
      await expect(rows(page).last()).toBeInViewport({ratio: 0.9});
      await page.waitForTimeout(100);
      await release();
      await expect.poll(() => order(page)).toBe("314567892");
    });
  });
}

test("selected pages become a new piece, and another piece's pages are added", async ({page}) => {
  await openPages(page, [true, true, true]);
  const pages = dialog(page, "Pages of Made up"), split = pages.getByRole("button", {name: "Make a new piece"});
  await expect(split).toHaveCount(0);
  await pages.getByRole("checkbox", {name: "Select page 1"}).check();
  await pages.getByRole("checkbox", {name: "Select page 3"}).check();
  await pages.getByLabel("Name of the new piece").fill("Second");
  await split.click();
  await expect(rows(page)).toHaveCount(1);
  expect(await storedPages(page)).toMatchObject({"Made up": ["Made up 2"], "Second": ["Made up 1", "Made up 3"]});
  await expect(rows(page).getByRole("button", {name: "Mark page as not checked"})).toBeFocused();  // all that is left in the list

  await pages.getByLabel("Add the pages of another piece").selectOption("Second");
  await pages.getByRole("button", {name: "Add its pages"}).click();
  await expect(rows(page)).toHaveCount(3);
  await expect(pages.getByLabel("Add the pages of another piece")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(titles(page)).toHaveText(["Für Elise", "Made up"]);
  expect(await order(page)).toBe("213");
});

test("while storage is slow, changes are made as they were asked for, whatever is chosen afterwards", async ({page}) => {
  await openWith(page, {title: "Aria"}, {title: "Made up", pages: Array(5).fill(true)});
  await choose(page, "Made up", "Pages");
  const pages = dialog(page, "Pages of Made up"), select = (number: number) => pages.getByRole("checkbox", {name: `Select page ${number}`});
  const name = pages.getByLabel("Name of the new piece"), source = pages.getByLabel("Add the pages of another piece");
  await expect(rows(page).first()).toContainText("Checked");

  const release = await holdStorage(page);
  await button(page, "Move page 4 down").click();
  await button(page, "Delete page 2").click();
  await dialog(page, "Delete page 2?").getByRole("button", {name: "Delete"}).click();
  await button(page, "Delete page 3").click();
  await dialog(page, "Delete page 3?").getByRole("button", {name: "Cancel"}).click();
  await select(1).check();
  await name.fill("Second");
  await pages.getByRole("button", {name: "Make a new piece"}).click();
  await select(3).check();
  await name.fill("Other");
  await source.selectOption("Aria");
  await pages.getByRole("button", {name: "Add its pages"}).click();
  await source.selectOption("Für Elise");
  await release();
  await expect.poll(() => storedPages(page)).toEqual({"Für Elise": [expect.any(String)], "Second": ["Made up 1"],
    "Made up": ["Made up 3", "Made up 5", "Made up 4", "Aria 1"]});
  await expect(select(1)).toBeChecked();  // it was page 3
  await expect(source).toHaveValue("fuer-elise");
});

test("Escape during a drag leaves the pages as they were", async ({page}) => {
  await openPages(page, [true, true, true, true]);
  const [from, to] = [(await rows(page).nth(0).locator(".grip").boundingBox())!, (await rows(page).nth(1).locator(".grip").boundingBox())!];
  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 10, to.y + 10, {steps: 4});
  await expect(rows(page).nth(1)).toHaveAttribute("data-page", "Made up 1");
  await page.keyboard.press("Escape");
  await expect(dialog(page, "Pages of Made up")).toBeHidden();
  await page.waitForTimeout(100);  // some frames
  await page.mouse.up();
  await choose(page, "Made up", "Pages");
  await expect(rows(page).nth(0)).toHaveAttribute("data-page", "Made up 1");
  expect(await order(page)).toBe("1234");
});

test("what is not checked yet says so on the card, among the pages and in practice", async ({page}) => {
  await openPages(page, [true, false, false]);
  await expect(rows(page).nth(0)).toContainText("Checked");
  await expect(rows(page).nth(1)).toContainText("Not checked yet");
  await rows(page).nth(2).getByRole("button", {name: "Mark page as checked"}).click();
  await expect(rows(page).nth(2)).toContainText("Checked");
  await page.keyboard.press("Escape");
  await expect(card(page, "Für Elise")).not.toContainText("Not checked yet");
  await expect(card(page, "Made up")).toContainText("Not checked yet");

  await card(page, "Made up").getByRole("link").click();
  const mark = button(page, "Mark page as checked");
  await expect(place(page, "Bar 0, step 1")).toBeVisible();
  await expect(mark).toHaveCount(0);  // the first page is
  const second = page.getByRole("img", {name: "Page 2 of Made up"});
  await second.click({position: {x: 300, y: 200}});
  await expect(page.locator("header").getByText("Page 2: not checked yet")).toBeVisible();
  await mark.click();
  await expect(mark).toHaveCount(0);
  await expect(button(page, "Help")).toBeFocused();  // the next one
  await page.getByRole("link", {name: "Back to library"}).click();
  await expect(card(page, "Made up")).toContainText("Checked");
  await choose(page, "Made up", "Pages");
  await rows(page).nth(1).getByRole("button", {name: "Mark page as not checked"}).click();
  await expect(rows(page).nth(1)).toContainText("Not checked yet");
});

test("two notices say where the data is and ask to respect copyright", async ({page}) => {
  await page.goto("./");
  const data = page.getByRole("region", {name: "Your data stays with you"}), copyright = page.getByRole("region", {name: "Please respect copyright"});
  for (const fact of ["stored in this browser", "never uploaded", "GitHub", "Clearing the browser's data deletes"]) await expect(data).toContainText(fact);
  for (const fact of ["protected by copyright", "allowed to use", "your own practice", "permission"]) await expect(copyright).toContainText(fact);
});

test("without the example Help offers to bring it back, for the tour", async ({page}) => {
  await page.goto("./");
  await expect(page.getByRole("region", {name: "Introduction"})).toBeVisible();
  await choose(page, "Für Elise", "Delete");
  await expect(dialog(page, "Delete “Für Elise”?")).toContainText("Help can bring the example back.");
  await dialog(page, "Delete “Für Elise”?").getByRole("button", {name: "Delete"}).click();
  await expect(page.getByText("No sheet music here yet. Add some, or import an export file.")).toBeVisible();
  await expect(page.getByRole("region", {name: "Introduction"})).toHaveCount(0);

  await button(page, "Help").click();
  const help = dialog(page, "Help"), back = help.getByRole("button", {name: "Bring the example back"});
  await expect(help.getByRole("button", {name: "Start the tour"})).toHaveCount(0);
  await page.route("**/pieces/**", route => route.abort());
  await back.click();
  await expect(page.getByRole("alert")).toContainText("could not be downloaded");
  await page.unroute("**/pieces/**");
  await back.click();
  await help.getByRole("button", {name: "Practise a passage"}).click();
  await expect(page.locator(".card").getByRole("heading")).toHaveText("Practise a passage");
  expect(new URL(page.url()).hash).toBe("#piece/fuer-elise");
});

test("with pages added to the example, deleting it can't be undone, and the tour needs its own page first", async ({page}) => {
  await openWith(page, {title: "Aria"});
  await choose(page, "Für Elise", "Pages");
  const pages = dialog(page, "Pages of Für Elise"), introduction = page.getByRole("region", {name: "Introduction"});
  await pages.getByLabel("Add the pages of another piece").selectOption("Aria");
  await pages.getByRole("button", {name: "Add its pages"}).click();
  await expect(pages.getByRole("listitem")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(introduction).toBeVisible();
  await choose(page, "Für Elise", "Delete");
  const question = dialog(page, "Delete “Für Elise”?");
  await expect(question).toContainText("This can't be undone.");
  await expect(question).toContainText("Help can bring the example back.");
  await question.getByRole("button", {name: "Cancel"}).click();

  await page.evaluate(() => {  // as if the page that was added were the user's own
    indexedDB.open("sheetcursor").onsuccess = event => {
      const store = (event.target as IDBOpenDBRequest).result.transaction("pages", "readwrite").objectStore("pages");
      store.get("Aria 1").onsuccess = got => { const {example, ...own} = (got.target as IDBRequest).result; store.put(own); };
    };
  });
  await choose(page, "Für Elise", "Pages");
  await button(page, "Move page 1 down").click();
  await expect(button(page, "Move page 2 up")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(introduction).toHaveCount(0);
  await button(page, "Help").click();
  await expect(dialog(page, "Help")).toContainText("The tour needs the example with its own page first.");
  for (const name of ["Start the tour", "Bring the example back"]) await expect(dialog(page, "Help").getByRole("button", {name})).toHaveCount(0);
});

test("a piece that can't be read, or was just deleted elsewhere, says so instead of being called damaged", async ({page}) => {
  await page.addInitScript(() => { Object.assign(window, {BroadcastChannel: class { postMessage() {} }}); });  // the news comes late
  await page.goto("./");
  await expect(pieces(page)).toHaveCount(1);
  const alert = page.getByRole("alert");
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      if (this.name === "pictures") throw new DOMException("", "UnknownError");
      return get.call(this, key);
    };
  });
  await pieces(page).click();
  await expect(alert).toHaveText("This piece can't be shown: it could not be read from this browser's storage");
  await page.goto("./");
  await expect(pieces(page)).toHaveCount(1);
  await page.evaluate(() => new Promise<void>(done => {
    indexedDB.open("sheetcursor").onsuccess = event => {
      const transaction = (event.target as IDBOpenDBRequest).result.transaction("pieces", "readwrite");
      transaction.objectStore("pieces").delete("fuer-elise");
      transaction.oncomplete = () => done();
    };
  }));
  await pieces(page).click();
  await expect(alert).toHaveText("This piece can't be shown: it was deleted");
});

test("without a place to store, it says that pieces last for this visit", async ({page}) => {
  await page.addInitScript(() => Object.defineProperty(window, "indexedDB", {value: undefined}));
  await page.goto("./");
  await expect(page.getByRole("main")).toContainText("Pieces last only for this visit");
  await expect(page.getByRole("main")).not.toContainText("stored in this browser");
  await pieces(page).click();
  await expect(place(page, "Bar 0, step 1")).toBeVisible();
});

test("a library that can't be opened gives the reason, and is never shown as empty", async ({page}) => {
  const alert = page.getByRole("alert"), reload = button(page, "Reload");
  await page.goto("./");
  await expect(pieces(page)).toHaveCount(1);
  await page.evaluate(() => new Promise<void>(done => {  // as a newer app in another tab
    indexedDB.open("sheetcursor", 99).onsuccess = event => { (event.target as IDBOpenDBRequest).result.close(); done(); };
  }));
  await choose(page, "Für Elise", "Delete");
  await dialog(page, "Delete “Für Elise”?").getByRole("button", {name: "Delete"}).click();
  await expect(alert).toContainText("A newer version of SheetCursor is open in another tab.");
  await expect(pieces(page)).toHaveCount(1);
  for (const address of ["./", "./#piece/fuer-elise"]) {
    await page.goto(address);
    await expect(alert).toContainText("A newer version of SheetCursor is open in another tab.");
    await expect(reload).toBeVisible();
    await expect(pieces(page)).toHaveCount(0);
  }
  await page.evaluate(() => new Promise<void>(done => { indexedDB.deleteDatabase("sheetcursor").onsuccess = () => done(); }));
  await reload.click();
  await expect(place(page, "Bar 0, step 1")).toBeVisible();

  await page.addInitScript(() => { IDBObjectStore.prototype.getAll = () => { throw new DOMException("", "UnknownError"); }; });
  await page.goto("./");
  await expect(alert).toContainText("Your library can't be opened right now.");
  await expect(reload).toBeVisible();
  await expect(pieces(page)).toHaveCount(0);
});

test("a change that finds no room says so, and leaves all as it was", async ({page}) => {
  await openPages(page, [true, true]);
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException("", "QuotaExceededError"); }; });
  await button(page, "Move page 1 down").click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("There is not enough space on this device. Nothing was changed.");
  expect(await order(page)).toBe("12");
  await alert.getByRole("button", {name: "Close"}).click();
  await expect(alert).toHaveCount(0);
  await expect(dialog(page, "Pages of Made up")).toBeVisible();
});

test("another tab may add pages, or delete the piece, while its pages or the piece are shown", async ({page, context}) => {
  await openPages(page, [true, true, true]);
  const other = await context.newPage();
  await other.goto("./");
  await expect(pieces(other)).toHaveCount(2);
  await addPieces(other, {title: "Added", pages: [true]});
  await choose(other, "Made up", "Pages");
  await dialog(other, "Pages of Made up").getByLabel("Add the pages of another piece").selectOption("Added");
  await dialog(other, "Pages of Made up").getByRole("button", {name: "Add its pages"}).click();
  await expect(rows(other)).toHaveCount(4);
  await expect(rows(page)).toHaveCount(4);
  await button(page, "Move page 1 down").click();
  await expect.poll(async () => (await storedPages(page))["Made up"]).toEqual(["Made up 2", "Made up 1", "Made up 3", "Added 1"]);

  // during a drag
  const grip = (await rows(page).first().locator(".grip").boundingBox())!;
  await page.mouse.move(grip.x + 10, grip.y + 10);
  await page.mouse.down();
  await page.mouse.move(grip.x + 10, grip.y + 30);
  await addPieces(other, {title: "Later", pages: [true]});
  await dialog(other, "Pages of Made up").getByLabel("Add the pages of another piece").selectOption("Later");
  await dialog(other, "Pages of Made up").getByRole("button", {name: "Add its pages"}).click();
  await expect(rows(other)).toHaveCount(5);
  await page.mouse.move(grip.x + 10, (await rows(page).nth(1).boundingBox())!.y + 60, {steps: 5});
  await page.mouse.up();
  await expect.poll(async () => (await storedPages(page))["Made up"]).toEqual(["Made up 1", "Made up 2", "Made up 3", "Added 1", "Later 1"]);

  await other.keyboard.press("Escape");
  await other.getByRole("link", {name: "Made up"}).click();
  await expect(place(other, "Bar 0, step 1")).toBeVisible();
  await page.keyboard.press("Escape");
  await choose(page, "Made up", "Delete");
  await dialog(page, "Delete “Made up”?").getByRole("button", {name: "Delete"}).click();
  await expect(pieces(page)).toHaveCount(1);
  await other.keyboard.press("ArrowRight");
  await expect(place(other, "Bar 0, step 2")).toBeVisible();
  await other.reload();
  await expect(titles(other)).toHaveText(["Für Elise"]);
});

test("a page that another tab deletes takes nothing along: not the question, nor the place in a drag", async ({page, context}) => {
  await openPages(page, [true, true, true, true, true]);
  const other = await context.newPage();
  await other.goto("./");
  await choose(other, "Made up", "Pages");
  const remove = async (number: number) => {
    await button(other, `Delete page ${number}`).click();
    await dialog(other, `Delete page ${number}?`).getByRole("button", {name: "Delete"}).click();
  };
  await button(page, "Delete page 5").click();
  await expect(dialog(page, "Delete page 5?")).toBeVisible();
  await remove(5);
  await expect(rows(page)).toHaveCount(4);
  await expect(page.getByRole("dialog", {name: /^Delete page/})).toBeHidden();

  const [from, to] = [(await rows(page).nth(0).locator(".grip").boundingBox())!, (await rows(page).nth(2).locator(".grip").boundingBox())!];
  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 10, to.y + 10, {steps: 4});
  await expect(rows(page).nth(2)).toHaveAttribute("data-page", "Made up 1");
  await remove(3);  // the one that the dragged page would follow
  await expect(rows(other)).toHaveCount(3);
  await page.mouse.up();
  await expect.poll(() => order(page)).toBe("214");
});

test("a piece is downloaded as MusicXML and MIDI, with the pages that are read, and only if there are any", async ({page}) => {
  await openWith(page, {title: "Made up", pages: [true, true, true]}, {title: "Unread"});
  await page.evaluate(() => new Promise<void>(done => {
    indexedDB.open("sheetcursor").onsuccess = event => {
      const db = (event.target as IDBOpenDBRequest).result, transaction = db.transaction("pages", "readwrite"), store = transaction.objectStore("pages");
      const change = (id: string, state: string) => store.get(id).onsuccess = event => {
        const {example, ...sheet} = (event.target as IDBRequest).result;
        store.put({...sheet, state});
      };
      change("Made up 1", "empty");  // a title page has no notes to miss
      change("Made up 3", "waiting");
      change("Unread 1", "waiting");
      transaction.oncomplete = () => { db.close(); done(); };
    };
  }));
  await page.reload();

  const entries = page.getByRole("menuitem", {name: /^Download/});
  for (const [entry, name] of [["Download as MusicXML", "Für Elise.musicxml"], ["Download as MIDI", "Für Elise.mid"]]) {
    const file = page.waitForEvent("download");
    await choose(page, "Für Elise", entry);
    expect((await file).suggestedFilename()).toBe(name);
    await expect(button(page, "More for Für Elise")).toBeFocused();
  }
  await button(page, "More for Made up").click();
  await expect(entries).toHaveText([/MusicXML\s*Pages read: 1 of 2/, /MIDI\s*Pages read: 1 of 2/]);
  await page.keyboard.press("Escape");
  await expect(card(page, "Unread")).toContainText("Not read yet");
  await button(page, "More for Unread").click();
  await expect(page.getByRole("menuitem", {name: "Pages"})).toBeVisible();
  await expect(entries).toHaveCount(0);
});

test("the menu of a piece works with the keyboard alone", async ({page}) => {
  await page.goto("./");
  await expect(pieces(page)).toHaveCount(1);
  await button(page, "Close the introduction").focus();
  const item = (name: string) => page.getByRole("menuitem", {name, exact: true}), more = button(page, "More for Für Elise");
  await page.keyboard.press("Tab");
  await expect(pieces(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(item("Rename and tag")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(item("Delete")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
  await page.keyboard.press("Space");
  await expect(item("Rename and tag")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog(page, "Rename and tag").getByLabel("Name")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(more).toBeFocused();
});
