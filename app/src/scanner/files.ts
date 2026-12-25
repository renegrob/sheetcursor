// The scanner's files: which ones a device needs, and their copies in the browser, which stay for offline use.
import type {ScannerFiles} from "../../scripts/scanner-files.ts";
import type {Mode, Progress} from "./protocol.ts";

export const CACHE = "sheetcursor-scanner";

/** The files of ONNX Runtime for each mode. */
export const RUNTIME = {
  wasm: {entry: "ort/ort.wasm.min.mjs", glue: "ort/ort-wasm-simd-threaded.mjs", binary: "ort/ort-wasm-simd-threaded.wasm"},
  gpu: {entry: "ort/ort.webgpu.min.mjs", glue: "ort/ort-wasm-simd-threaded.asyncify.mjs", binary: "ort/ort-wasm-simd-threaded.asyncify.wasm"},
};

const TYPES: Record<string, string> = {mjs: "text/javascript", wasm: "application/wasm"};  // browsers insist on these two

const addressOf = (list: ScannerFiles, name: string) => list.base + list.files[name].path;

/**
 * The copies for offline use. The browser can block or lose its storage, run out of it, or have none at an address that
 * isn't secure. That costs only the copies.
 */
class Copies {
  readonly #cache = (async () => caches.open(CACHE))().catch(() => null);

  async addresses(): Promise<string[]> {
    try { return (await (await this.#cache)?.keys() ?? []).map(request => request.url); } catch { return []; }
  }

  async get(address: string): Promise<ArrayBuffer | undefined> {
    try { return await (await (await this.#cache)?.match(address))?.arrayBuffer(); } catch { return undefined; }
  }

  async size(address: string): Promise<number | undefined> {
    try { return (await (await (await this.#cache)?.match(address))?.blob())?.size; } catch { return undefined; }
  }

  async keep(address: string, bytes: ArrayBuffer) {
    try { await (await this.#cache)?.put(address, new Response(bytes)); } catch (error) { console.warn("Not kept for offline use:", address, error); }
  }

  async delete(address: string) {
    try { await (await this.#cache)?.delete(address); } catch { /* it is tried again at the next start */ }
  }
}

/** What a scan needs: one build of ONNX Runtime, and no licence texts. */
export function neededBy(mode: Mode, list: ScannerFiles): string[] {
  const runtime = Object.values(RUNTIME[mode]);
  return Object.keys(list.files).filter(name => name.startsWith("ort/") ? runtime.includes(name) : !name.startsWith("licenses/"));
}

/** What the trial of the GPU needs. All of it is needed again to scan. */
export const neededByTrial = (list: ScannerFiles): string[] => [...Object.keys(list.files).filter(name => /^segnet.*\.onnx$/.test(name)), ...Object.values(RUNTIME.gpu)];

/** Keeps the licence texts too, so that they can be read offline. No scan depends on them: what fails is tried again the next time. */
export async function keepLicences(list: ScannerFiles): Promise<void> {
  const files = new Files(list, [], () => {});
  await Promise.allSettled(Object.keys(list.files).filter(name => name.startsWith("licenses/")).map(name => files.bytes(name)));
}

/** How much this device still has to download. */
export async function bytesMissing(mode: Mode, list: ScannerFiles): Promise<number> {
  const copies = new Copies();
  let missing = 0;
  for (const name of neededBy(mode, list)) {
    const {size} = list.files[name];
    if (await copies.size(addressOf(list, name)) !== size) missing += size;
  }
  return missing;
}

/** Gives out the files, from the cache or else the net, and tells how much of the `wanted` ones has arrived. */
export class Files {
  /** Why a download failed. What went wrong after it is due to that. outdated: the server no longer has the file. */
  failed: "download" | "outdated" | null = null;
  /** Rejects at the first failed download. Pyodide only logs some of them, and then never answers. */
  readonly failure: Promise<never>;
  #reject!: (error: unknown) => void;
  readonly #copies = new Copies();
  readonly #fetch = fetch.bind(globalThis);  // the worker replaces fetch() by one that asks this class
  readonly #total: number;
  #done = 0;
  #loaded = 0;
  #open = 0;  // requests
  get #distrusted() { return `${this.list.base}distrusted`; }

  constructor(readonly list: ScannerFiles, wanted: string[], readonly progress: Progress) {
    this.#total = wanted.reduce((sum, name) => sum + list.files[name].size, 0);
    this.failure = new Promise((_, reject) => { this.#reject = reject; });
    this.failure.catch(() => {});  // not everybody waits for it
  }

  /** Whether it waits for the network. */
  get fetching() { return this.#open > 0; }

  /** Lets the next tidy() check the content of all copies, also if that is after the app was closed. */
  async distrust() {
    await this.#copies.keep(this.#distrusted, new ArrayBuffer(0));
  }

  /** Deletes the files of older versions of the scanner, and after distrust() the damaged ones. */
  async tidy() {
    const addresses = await this.#copies.addresses();
    if (addresses.includes(this.#distrusted)) await this.#deleteDamaged();
    const listed = new Set(Object.keys(this.list.files).map(name => addressOf(this.list, name)));
    for (const address of addresses) if (!listed.has(address)) await this.#copies.delete(address);  // also the mark of distrust()
  }

  async #deleteDamaged() {
    for (const [name, {sha256}] of Object.entries(this.list.files)) {
      const address = addressOf(this.list, name), kept = await this.#copies.get(address);
      if (kept && !await isRight(kept, sha256)) await this.#copies.delete(address);
    }
  }

  /** Only a download is checked for its content each time: that of a copy was right when it was kept, and checking 200 MB takes time. */
  async bytes(name: string): Promise<ArrayBuffer> {
    const address = addressOf(this.list, name), {size, sha256} = this.list.files[name], kept = await this.#copies.get(address);
    if (kept?.byteLength === size) {
      this.#arrived(size, 0);
      return kept;
    }
    if (kept) await this.#copies.delete(address);
    let bytes = await this.#download(address, size);
    if (!await isRight(bytes, sha256)) {
      this.#arrived(-size);
      bytes = await this.#download(address, size);
      if (!await isRight(bytes, sha256)) {
        throw this.#failed(new Error(`${address} arrives damaged`));
      }
    }
    await this.#copies.keep(address, bytes);
    return bytes;
  }

  /** The file as the answer to a request for it. */
  async response(name: string): Promise<Response> {
    return new Response(await this.bytes(name), {headers: {"Content-Type": TYPES[name.split(".").at(-1)!] ?? "application/octet-stream"}});
  }

  /** An address to import a script from, which works offline too. */
  async script(name: string): Promise<string> {
    return URL.createObjectURL(await (await this.response(name)).blob());
  }

  /** The address of the folder a file is in. */
  folder(name: string): string {
    return addressOf(this.list, name).replace(/[^/]*$/, "");
  }

  /** The name of the listed file at an address, if there is one. */
  nameAt(address: string): string | undefined {
    return Object.keys(this.list.files).find(name => addressOf(this.list, name) === address);
  }

  async #download(address: string, size: number): Promise<ArrayBuffer> {
    const bytes = new Uint8Array(size);  // if there is no memory for it, the download hasn't failed
    this.#requested(1);
    try {
      const response = await this.#fetch(address, {cache: "no-store"});  // one copy is enough
      if (response.status === 404) this.failed ??= "outdated";
      if (!response.ok) throw new Error(`${response.status} ${address}`);
      let at = 0;
      for await (const chunk of response.body!) {
        if (at + chunk.length <= size) bytes.set(chunk, at);
        at += chunk.length;
        this.#arrived(chunk.length);
      }
      if (at !== size) throw new Error(`${address}: ${at} bytes instead of ${size}`);
    } catch (error) {
      throw this.#failed(error);
    } finally {
      this.#requested(-1);
    }
    return bytes.buffer;
  }

  #requested(by: 1 | -1) {
    this.#open += by;
    this.#tell();
  }

  #failed(error: unknown) {
    this.failed ??= "download";
    this.#reject(error);
    return error;
  }

  #arrived(bytes: number, loaded = bytes) {
    this.#done += bytes;
    this.#loaded += loaded;
    this.#tell();
  }

  #tell() {
    this.progress(this.#done, this.#total, this.#loaded);
  }
}

/** At an address that isn't secure the browser can't tell. */
async function isRight(bytes: ArrayBuffer, sha256: string): Promise<boolean> {
  if (!globalThis.crypto.subtle) return true;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("") === sha256;  // toHex() needs Chrome 140
}
