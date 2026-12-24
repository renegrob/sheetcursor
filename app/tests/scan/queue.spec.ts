// The whole way with the real scanner: pages are added in the window, read one after the other, and practised meanwhile.
import {expect, test} from "@playwright/test";
import {APP} from "../app.ts";
import {addSheets, agree, reading} from "../reading.ts";
import {serve} from "../server.ts";

test.use({launchOptions: {args: ["--use-angle=vulkan", "--enable-features=Vulkan"]}, contextOptions: {reducedMotion: "reduce"},
  viewport: {width: 1280, height: 900}});

test("two pages are read in the background while the first one is practised", async ({page}) => {
  const server = await serve(APP), errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.goto(server.url);
    await addSheets(page, "Two pages", "mayer", "beyer");
    await agree(page);
    await expect(reading(page)).toContainText("Reading page 1 of 2 of “Two pages”");
    await page.getByRole("link", {name: "Two pages"}).click();
    const image = (number: number) => page.getByRole("img", {name: `Page ${number} of Two pages`});
    await expect(image(1)).toBeVisible({timeout: 180_000});
    await expect(page.getByText("Page 2 is being read")).toBeAttached();

    const place = page.locator(".place"), band = page.locator(".band");
    await expect(place).toHaveText(/, step 1$/);
    for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
    const there = await place.textContent(), top = (await band.boundingBox())!.y;
    await expect(image(2)).toBeAttached({timeout: 120_000});
    expect([await place.textContent(), (await band.boundingBox())!.y]).toEqual([there, top]);

    await page.getByRole("link", {name: "Back to library"}).click();
    await expect(page.locator(".piece", {hasText: "Two pages"})).toContainText("Not checked yet");
    await expect(reading(page)).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    server.stop();
  }
});
