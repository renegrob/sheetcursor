// Zip files. Writing stores everything as it is, because pictures are compressed already. Reading trusts nothing in the file.

/** large: more than a zip can hold. other: not a zip at all. */
export class ZipError extends Error {
  override name = "ZipError";
  constructor(readonly kind: "large" | "damaged" | "other") { super(kind); }
}

const LOCAL = 0x04034b50, ENTRY = 0x02014b50, END = 0x06054b50;  // what the three kinds of headers start with
const LOCAL_SIZE = 30, ENTRY_SIZE = 46, END_SIZE = 22;
const STORED = 0, DEFLATED = 8;
const MOST_BYTES = 2 ** 32 - 1, MOST_FILES = 2 ** 16 - 2;  // the highest numbers mean the format for larger files
/** Unpacked, a file may be this many bytes larger than packed. Pictures hardly shrink, so only texts need it. */
const MOST_MORE = 200e6;

const TABLE = Uint32Array.from({length: 256}, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1;
  return n;
});
async function checksum(data: Blob): Promise<number> {
  const bytes = new Uint8Array(await data.arrayBuffer());
  let sum = -1;
  for (let i = 0; i < bytes.length; i++) sum = TABLE[(sum ^ bytes[i]) & 255] ^ sum >>> 8;
  return (sum ^ -1) >>> 0;
}

/** Only one of the files is in memory at a time. */
export async function zip(files: [name: string, data: Blob][]): Promise<Blob> {
  const names = files.map(([name]) => new TextEncoder().encode(name));
  const size = files.reduce((sum, [, data], i) => sum + data.size + LOCAL_SIZE + ENTRY_SIZE + 2 * names[i].length, END_SIZE);
  if (size > MOST_BYTES || files.length > MOST_FILES) throw new ZipError("large");

  const contents: BlobPart[] = [], entries: BlobPart[] = [];
  let at = 0, entriesSize = 0;
  for (const [i, [, data]] of files.entries()) {
    const name = names[i], sum = await checksum(data);
    contents.push(header(LOCAL, name, data.size, sum), name, data);
    entries.push(header(ENTRY, name, data.size, sum, at), name);
    at += LOCAL_SIZE + name.length + data.size;
    entriesSize += ENTRY_SIZE + name.length;
  }
  const end = new DataView(new ArrayBuffer(END_SIZE));
  end.setUint32(0, END, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, entriesSize, true);
  end.setUint32(16, at, true);
  return new Blob([...contents, ...entries, end], {type: "application/zip"});
}

function header(kind: typeof LOCAL | typeof ENTRY, name: Uint8Array, size: number, sum: number, at = 0): DataView<ArrayBuffer> {
  const view = new DataView(new ArrayBuffer(kind === LOCAL ? LOCAL_SIZE : ENTRY_SIZE)), shift = kind === LOCAL ? 0 : 2;
  view.setUint32(0, kind, true);
  if (kind === ENTRY) view.setUint16(4, 20, true);  // version 2.0
  view.setUint16(4 + shift, 20, true);
  view.setUint16(6 + shift, 0x800, true);  // names are UTF-8
  view.setUint16(12 + shift, 0x21, true);  // the first day there is, 1 January 1980
  view.setUint32(14 + shift, sum, true);
  view.setUint32(18 + shift, size, true);
  view.setUint32(22 + shift, size, true);
  view.setUint16(26 + shift, name.length, true);
  if (kind === ENTRY) view.setUint32(42, at, true);
  return view;
}

interface Entry { name: string; method: number; sum: number; packed: number; size: number; at: number }

/** The files by name, each compared with its checksum. What was stored as it is stays a part of `file`, not a copy in memory. */
export async function unzip(file: Blob): Promise<Map<string, Blob>> {
  const start = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (start.some((byte, i) => byte !== (LOCAL >>> 8 * i & 255))) throw new ZipError("other");
  const {entries, end} = await entriesOf(file);
  // Sizes first. Entries that share their contents would let a small file become a large one, so together they must fit in the file.
  const packed = entries.reduce((sum, entry) => sum + entry.packed, 0), size = entries.reduce((sum, entry) => sum + entry.size, 0);
  ensure(packed <= end && size <= file.size + MOST_MORE);
  const files = new Map<string, Blob>();
  for (const entry of entries) {
    ensure(isSafe(entry.name) && !files.has(entry.name));
    const data = await contentsOf(file, entry, end);
    ensure(data.size === entry.size && await checksum(data) === entry.sum);
    files.set(entry.name, data);
  }
  return files;
}

async function entriesOf(file: Blob): Promise<{entries: Entry[]; end: number}> {
  const from = Math.max(0, file.size - END_SIZE - 0xffff), tail = await viewOf(file.slice(from));
  let at = tail.byteLength - END_SIZE;
  // the last header, with a comment behind it that ends with the file
  while (at >= 0 && !(tail.getUint32(at, true) === END && at + END_SIZE + tail.getUint16(at + 20, true) === tail.byteLength)) at--;
  ensure(at >= 0);
  const count = tail.getUint16(at + 10, true), size = tail.getUint32(at + 12, true), end = tail.getUint32(at + 16, true);
  ensure(end + size === from + at);
  const view = await viewOf(file.slice(end, end + size)), entries: Entry[] = [];
  let next = 0;
  for (let i = 0; i < count; i++) {
    ensure(next + ENTRY_SIZE <= size && view.getUint32(next, true) === ENTRY);
    const name = new Uint8Array(view.buffer, next + ENTRY_SIZE, view.getUint16(next + 28, true));  // throws if it goes beyond
    const entry = {
      name: new TextDecoder().decode(name),  // another encoding gives odd letters, but the same ones each time
      method: view.getUint16(next + 10, true), sum: view.getUint32(next + 16, true),
      packed: view.getUint32(next + 20, true), size: view.getUint32(next + 24, true), at: view.getUint32(next + 42, true),
    };
    if (!entry.name.endsWith("/")) entries.push(entry);  // else a folder
    next += ENTRY_SIZE + name.length + view.getUint16(next + 30, true) + view.getUint16(next + 32, true);
  }
  return {entries, end};
}

async function contentsOf(file: Blob, {at, packed, size, method}: Entry, end: number): Promise<Blob> {
  ensure(at + LOCAL_SIZE <= end);
  const head = await viewOf(file.slice(at, at + LOCAL_SIZE));
  ensure(head.getUint32(0, true) === LOCAL);
  const from = at + LOCAL_SIZE + head.getUint16(26, true) + head.getUint16(28, true);
  ensure(from + packed <= end && (method === STORED || method === DEFLATED));
  const data = file.slice(from, from + packed);
  return method === STORED ? data : inflate(data, size);
}

/** Stops as soon as there is more than `size`. */
async function inflate(data: Blob, size: number): Promise<Blob> {
  const parts: BlobPart[] = [], reader = data.stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  let sum = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    sum += part.value.length;
    if (sum > size) {
      void reader.cancel().catch(() => {});
      throw new ZipError("damaged");
    }
    parts.push(part.value);
  }
  return new Blob(parts);
}

/** Nothing is ever written to such a path here, but a sound file has none. */
const isSafe = (name: string) => !/[\\:\0]/.test(name) && name.split("/").every(part => part !== "" && part !== "." && part !== "..");

const viewOf = async (data: Blob) => new DataView(await data.arrayBuffer());

function ensure(sound: boolean): asserts sound {
  if (!sound) throw new ZipError("damaged");
}
