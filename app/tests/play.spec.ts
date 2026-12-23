import type {Page} from "@playwright/test";
import {expect, test} from "./app.ts";

/** Listens to all that goes to the loudspeakers, and notes when the band moves. */
async function watch(page: Page) {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...to: unknown[]) => AudioNode;
    const watched = {loudest: 0, moves: [] as number[]};
    Object.assign(window, {watched});
    AudioNode.prototype.connect = function (this: AudioNode, ...to: unknown[]) {
      if (to[0] instanceof AudioDestinationNode) {
        const ear = this.context.createAnalyser(), samples = new Float32Array(ear.fftSize);
        connect.call(this, ear);
        setInterval(() => {
          ear.getFloatTimeDomainData(samples);
          watched.loudest = Math.max(watched.loudest, ...samples.map(Math.abs));
        }, 20);
      }
      return connect.apply(this, to);
    } as typeof AudioNode.prototype.connect;
  });
  await page.goto("./");
  await page.locator(".band").evaluate(band => new MutationObserver(() => (window as any).watched.moves.push(performance.now()))
    .observe(band, {attributes: true}));
}
const watched = (page: Page) => page.evaluate(() => (window as any).watched as {loudest: number; moves: number[]});
const loudest = async (page: Page) => (await watched(page)).loudest;
const moves = async (page: Page) => (await watched(page)).moves.length;

const button = (page: Page, name: string) => page.getByRole("button", {name, exact: true});

test("Play moves the band in time and sounds, Pause stops it", async ({page}) => {
  await watch(page);
  await button(page, "Play").click();
  // The upbeat and the first bar are 8 sixteenth notes, so at 72 quarters a minute the band moves every 0.208 s.
  await expect.poll(() => moves(page)).toBeGreaterThanOrEqual(8);
  const {moves: at} = await watched(page), seconds = (at[7] - at[0]) / 1000, right = 7 * 60 / 72 / 4;
  expect(Math.abs(seconds / right - 1)).toBeLessThan(0.15);

  await button(page, "Pause").click();
  expect(await loudest(page)).toBeGreaterThan(0.01);
  const stopped = await moves(page);
  await page.waitForTimeout(500);
  expect(await moves(page)).toBe(stopped);
  await expect(button(page, "Play")).toBeVisible();
});

test("without the recordings it still plays and sounds", async ({page}) => {
  await page.route("**/sounds/**", route => route.abort());
  await watch(page);
  await button(page, "Play").click();
  await expect.poll(() => moves(page)).toBeGreaterThan(2);
  expect(await loudest(page)).toBeGreaterThan(0.01);
});

test("the step buttons move by one step and sound", async ({page}) => {
  await watch(page);
  const right = page.getByRole("group", {name: "Right"});
  await button(page, "Step forward").click();
  await expect(right).toHaveText(/D♯5$/);
  await expect.poll(() => loudest(page)).toBeGreaterThan(0.01);
  await button(page, "Step back").click();
  await expect(right).toHaveText(/E5$/);
});
