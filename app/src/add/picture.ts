// One picture of a page: opened, judged and made small for the lists.
import {withoutMetadata} from "./metadata.ts";
import {judge, measure, type Verdict} from "./sharpness.ts";

export interface Picture { name: string; picture: Blob; thumbnail: Blob; verdict: Verdict }

/** The browser can't show the file as a picture. */
export class PictureError extends Error { override name = "PictureError"; }

const LONGEST = 3200;  // pixels, as the scanner will see it
const THUMBNAIL = 320;

/**
 * The picture is a copy of the file, which is only a reference to the disk: it can't be read any more once it is changed
 * or deleted there. It loses its metadata, such as the place, but not a pixel, and keeps the note how the camera was held.
 * All that shows or decodes pictures in a browser follows that note, so the picture is upright. If the metadata can't be taken
 * out, as in a HEIC, it is saved anew as a JPEG, in the size that the scanner will see.
 */
export async function openPicture(name: string, file: Blob): Promise<Picture> {
  const refuse = () => { throw new PictureError(); };
  const bytes = new Uint8Array(await file.arrayBuffer().catch(refuse)), parts = withoutMetadata(bytes);
  const cleaned = parts && new Blob(parts, {type: file.type});
  const bitmap = await createImageBitmap(cleaned ?? new Blob([bytes], {type: file.type})).catch(refuse);
  try {
    const page = drawn(bitmap, Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height)));
    const {width, height} = page.canvas;
    const verdict = judge(measure(greyOf(page.getImageData(0, 0, width, height)), width, height));
    const picture = cleaned ?? await page.canvas.convertToBlob({type: "image/jpeg", quality: 0.95});
    const thumbnail = await drawn(bitmap, Math.min(1, THUMBNAIL / bitmap.width)).canvas.convertToBlob({type: "image/jpeg", quality: 0.8});
    return {name, picture, thumbnail, verdict};
  } finally {
    bitmap.close();  // it is large, and may otherwise stay for long
  }
}

function drawn(bitmap: ImageBitmap, scale: number): OffscreenCanvasRenderingContext2D {
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  const context = canvas.getContext("2d", {willReadFrequently: true})!;
  context.fillStyle = "#fff";  // behind a picture that is transparent
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return context;
}

export function greyOf({data}: ImageData): Uint8Array {
  const grey = new Uint8Array(data.length / 4);
  for (let i = 0; i < grey.length; i++) grey[i] = (data[4 * i] * 77 + data[4 * i + 1] * 150 + data[4 * i + 2] * 29) >> 8;
  return grey;
}
