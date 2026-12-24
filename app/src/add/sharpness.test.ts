import {beforeAll, expect, test} from "vitest";
import scan from "../../../proof/web/images/faehrmann-scan.png?url";
import {greyOf} from "./picture.ts";
import {judge, measure} from "./sharpness.ts";

let page: ImageBitmap;
beforeAll(async () => { page = await createImageBitmap(await (await fetch(scan)).blob()); });

interface Change { width?: number; blur?: number; blurHalf?: number; light?: number; grain?: number }

/** The numbers for the page after something was done to it. */
function look({width = page.width, blur = 0, blurHalf = 0, light = 1, grain = 0}: Change = {}) {
  const canvas = new OffscreenCanvas(width, Math.round(page.height * width / page.width)), context = canvas.getContext("2d", {willReadFrequently: true})!;
  const {height} = canvas;
  context.imageSmoothingQuality = "high";  // as a small photo would be
  context.filter = `blur(${blur}px) brightness(${light})`;
  context.drawImage(page, 0, 0, width, height);
  if (blurHalf) {
    context.beginPath();
    context.rect(0, height / 2, width, height);
    context.clip();
    context.filter = `blur(${blurHalf}px)`;
    context.drawImage(page, 0, 0, width, height);
  }
  const grey = greyOf(context.getImageData(0, 0, width, height));
  let random = 1;
  if (grain) grey.forEach((value, i) => {
    random = random * 48271 % 2147483647;  // the same grain each time
    grey[i] = Math.max(0, Math.min(255, value + (random / 2147483647 - 0.5) * 2 * grain));
  });
  return measure(grey, width, height);
}

test("a sharp page is good, and gets worse the more it is blurred", () => {
  const looks = [0, 1.5, 3, 6].map(blur => look({blur})), details = looks.map(({detail}) => detail);
  expect(judge(looks[0])).toBe("good");
  expect(details).toEqual([...details].sort((a, b) => b - a));
  expect(new Set(details).size).toBe(4);
  expect(judge(looks[3])).toBe("blurred");
});

test.each([
  ["patchy", {blurHalf: 6}],
  ["small", {width: 700}],
  ["dark", {light: 0.25}],
] as const)("a page can be %s", (verdict, change) => {
  expect(judge(look(change))).toBe(verdict);
});

test("a white page is empty", () => {
  expect(judge(measure(new Uint8Array(1000 * 1400).fill(255), 1000, 1400))).toBe("empty");
});

test("grain doesn't pass for sharpness", () => {
  expect(judge(look({blur: 6, grain: 12}))).not.toBe("good");
});
