// Reads the tablature of one picture, so that the screen never freezes.
import {readTab, type PageTab, type Places} from "./read.ts";
import type {RawScan} from "../scanner/protocol.ts";

export interface Request { picture: Blob; raw: RawScan; places: Places }
export type Answer = {tab: PageTab} | {error: string};

const LARGEST = 4096;  // pixels of the picture's longer side

onmessage = async ({data: {picture, raw, places}}: MessageEvent<Request>) => {
  const answer = (message: Answer) => postMessage(message);
  try {
    const image = await createImageBitmap(picture), scale = Math.min(1, LARGEST / Math.max(image.width, image.height));
    const canvas = new OffscreenCanvas(Math.round(image.width * scale), Math.round(image.height * scale)), {width, height} = canvas;
    const context = canvas.getContext("2d", {willReadFrequently: true})!;
    context.fillStyle = "#fff";  // where the picture is transparent
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    image.close();
    answer({tab: readTab(raw, context.getImageData(0, 0, width, height), places)});
  } catch (error) {
    answer({error: String((error as Error)?.stack ?? error)});
  }
};
