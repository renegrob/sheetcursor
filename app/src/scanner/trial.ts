// Whether the graphics chip can be trusted with the models.
import type {Mode} from "./protocol.ts";

const AGREE = 0.995;  // the share of labels that have to be the same as without the GPU
const PATIENCE = 60_000;  // milliseconds

/** `labels` runs a model on a piece of a page and gives what it finds in each pixel. A GPU that fails or doesn't answer in time doesn't pass. */
export async function trial(labels: (mode: Mode) => Promise<ArrayLike<unknown>>, patience = PATIENCE): Promise<boolean> {
  const expected = Array.from(await labels("wasm"));
  try {
    const timeout = new Promise<never>((_, fail) => setTimeout(fail, patience, new Error("the GPU did not answer")));
    const found = await Promise.race([labels("gpu"), timeout]);
    return expected.filter((label, i) => label === found[i]).length >= AGREE * expected.length;
  } catch (error) {
    console.warn("The GPU can't be used:", error);
    return false;
  }
}
