import {expect, test} from "vitest";
import {unzip, zip} from "./zip.ts";

const words = "la ".repeat(1000);
/** The words, packed as other programs do it, in a zip that says how large they are. */
async function repacked({says = words.length, name = "words.txt"} = {}): Promise<Blob> {
  const packed = await new Response(new Blob([words]).stream().pipeThrough(new CompressionStream("deflate-raw"))).blob();
  const sum = new DataView(await (await zip([[name, new Blob([words])]])).arrayBuffer()).getUint32(14, true);
  const bytes = await (await zip([[name, packed]])).arrayBuffer(), view = new DataView(bytes);
  const entry = view.getUint32(bytes.byteLength - 6, true);
  for (const [at, value] of [[8, 8], [entry + 10, 8]]) view.setUint16(at, value, true);
  for (const [at, value] of [[14, sum], [22, says], [entry + 16, sum], [entry + 24, says]]) view.setUint32(at, value, true);
  return new Blob([bytes]);
}

test("what another program packed is unpacked, but never to more than the file says", async () => {
  expect(await (await unzip(await repacked())).get("words.txt")!.text()).toBe(words);
  await expect(unzip(await repacked({says: 100}))).rejects.toMatchObject({kind: "damaged"});
  await expect(unzip(await repacked({says: 3e8}))).rejects.toMatchObject({kind: "damaged"});  // refused before unpacking
});

test("entries that share their contents are refused, so that a small file can't become a large one", async () => {
  const bytes = new Uint8Array(await (await zip([["a", new Blob([words])], ["b", new Blob()]])).arrayBuffer());
  const first = new DataView(bytes.buffer).getUint32(bytes.length - 6, true), rest = 46 + 1;  // b's entry gets all of a's but the name
  bytes.copyWithin(first + rest, first, first + 46);
  await expect(unzip(new Blob([bytes]))).rejects.toMatchObject({kind: "damaged"});
});

test("names that lead out of the file, or are there twice, are refused", async () => {
  for (const name of ["../a", "a/../../b", "/a", "a\\b", "C:a", "a//b", "./a", "a\0"]) {
    await expect(unzip(await zip([[name, new Blob(["x"])]])), name).rejects.toMatchObject({kind: "damaged"});
  }
  await expect(unzip(await zip([["a", new Blob()], ["a", new Blob()]]))).rejects.toMatchObject({kind: "damaged"});
});

test("what doesn't fit in one zip is refused before anything is read", async () => {
  const large = {size: 2.5e9} as Blob;
  await expect(zip([["a", large], ["b", large]])).rejects.toMatchObject({kind: "large"});
});
