import {expect, test} from "vitest";
import {openPicture, PictureError, turned} from "./picture.ts";

/** A JPEG file that is red at the top and blue below. */
async function twoColours(width: number, height: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height), context = canvas.getContext("2d")!;
  context.fillStyle = "blue";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "red";
  context.fillRect(0, 0, width, height / 2);
  return canvas.convertToBlob({type: "image/jpeg"});
}

/** With the note of a camera that was held on its side: turn it by a quarter to the right. */
const onItsSide = (jpeg: Blob) => new Blob([jpeg.slice(0, 2), new Uint8Array([
  0xff, 0xe1, 0, 34, ...new TextEncoder().encode("Exif\0\0MM"), 0, 42, 0, 0, 0, 8,
  0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0,
]), jpeg.slice(2)], {type: "image/jpeg"});

async function shown(picture: Blob) {
  const bitmap = await createImageBitmap(picture), {width, height} = bitmap;
  const context = new OffscreenCanvas(width, height).getContext("2d")!;
  context.drawImage(bitmap, 0, 0);
  const at = (x: number, y: number) => context.getImageData(Math.floor(x * width), Math.floor(y * height), 1, 1).data[0] > 128 ? "red" : "blue";
  return {width, height, left: at(0.1, 0.5), right: at(0.9, 0.5), top: at(0.5, 0.1), bottom: at(0.5, 0.9)};
}

test("a photo from a camera held on its side is upright, also in the list", async () => {
  const {name, picture, thumbnail} = await openPicture("side", onItsSide(await twoColours(1200, 900)));
  expect(name).toBe("side");
  expect(await shown(picture)).toMatchObject({width: 900, height: 1200, left: "blue", right: "red"});
  expect(await shown(thumbnail)).toMatchObject({width: 320, height: 427, left: "blue", right: "red"});
});

test("a small picture isn't blown up for the list", async () => {
  expect((await shown((await openPicture("small", await twoColours(200, 300))).thumbnail)).width).toBe(200);
});

test("a file that the browser can't show as a picture is refused", async () => {
  await expect(openPicture("photo", new Blob(["ftypheic"], {type: "image/heic"}))).rejects.toThrow(PictureError);
});

test("a picture is turned by a quarter to the right, also one with a note how the camera was held", async () => {
  const {name, picture, thumbnail} = await turned(await openPicture("lying", onItsSide(await twoColours(900, 1200))));
  expect(name).toBe("lying");
  expect(await shown(picture)).toMatchObject({width: 900, height: 1200, top: "blue", bottom: "red"});  // red was on the right
  expect(await shown(thumbnail)).toMatchObject({width: 320, height: 427, top: "blue", bottom: "red"});
});
