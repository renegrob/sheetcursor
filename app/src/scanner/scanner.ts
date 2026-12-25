// Reads sheet music on this device, in a worker, so that the screen never freezes.
import listed from "virtual:scanner-files";
import {bytesMissing, Files, neededBy, neededByTrial} from "./files.ts";
import {ScanError, type Answer, type Mode, type Progress, type RawScan, type Request} from "./protocol.ts";
import workerScript from "./worker.ts?worker&url";

const PATIENCE = 120_000;  // milliseconds without any news from a worker that gets ready
const TICK = 30_000;  // milliseconds; it counts them, so that a computer that slept costs no time

/** One page at a time. Everything rejects with a ScanError. Call start() again after any of them: what is left in the worker's memory is unknown. */
export interface Scanner {
  start(mode: Mode, progress: Progress): Promise<void>;
  scan(picture: Blob, limit?: number): Promise<RawScan>;  // limit: milliseconds after which it is given up
  stop(): void;  // frees the memory; what is still running fails
}

const EXAMPLE = "pieces/fuer-elise/page-1.jpg";

const wholeAddress = (path: string) => new URL(path, document.baseURI).href;
const files = () => ({...listed, base: wholeAddress(listed.base)});

/** The version of all that reads a page. The files have addresses made from their content. */
export const version = [...new Set(Object.values(listed.files).map(({path}) => path.split("/")[0]))].sort().join(" ");
/** The version of homr that is in use. */
export const homr = listed.files["homr_src.zip"]?.path.split("/")[0] ?? "";

/** How many bytes this device still has to download before it can scan in this mode. */
export const downloadSize = (mode: Mode): Promise<number> => bytesMissing(mode, files());

/** How many bytes that is on a device that has nothing yet; 0 if the app was built without the scanner. */
export const wholeSize = (mode: Mode): number => sizeOf(neededBy(mode, listed));
/** How many of them the trial of the GPU needs. */
export const trialSize = (): number => sizeOf(neededByTrial(listed));

const sizeOf = (names: string[]) => names.reduce((sum, name) => sum + (listed.files[name]?.size ?? 0), 0);

/** Where a file of the scanner is, or undefined if the app was built without it. */
export const addressOf = (name: string) => listed.files[name] && wholeAddress(listed.base + listed.files[name].path);
/** The text of such a file, from this device if it is there. */
export const textOf = async (name: string) => new TextDecoder().decode(await new Files(files(), [], () => {}).bytes(name));

/** Whether the GPU gives the right results here. It runs in a worker of its own, so that all its memory is freed. `signal` ends it. */
export async function gpuWorks(progress: Progress = () => {}, signal?: AbortSignal): Promise<boolean> {
  const worker = new Asked(progress);
  signal?.addEventListener("abort", () => worker.stop());
  try {
    return await worker.ask({kind: "trial", files: files(), example: wholeAddress(EXAMPLE)}, PATIENCE) as boolean;
  } finally {
    worker.stop();
  }
}

export function createScanner(): Scanner {
  let worker: Asked | null = null;
  return {
    async start(mode, progress) {
      worker?.stop();
      const started = worker = new Asked(progress);
      try {
        await started.ask({kind: "start", mode, files: files()}, PATIENCE);
      } catch (error) {
        started.stop();  // it would go on downloading
        throw error;
      }
    },
    async scan(picture, limit = Infinity) {
      if (!worker) throw new ScanError("failed", "not started");
      return await worker.ask({kind: "scan", picture}, limit) as RawScan;
    },
    stop() {
      worker?.stop();
      worker = null;
    },
  };
}

/** A scan worker that answers one request at a time. */
class Asked {
  readonly #worker = new Worker(workerScript, {type: "module"});
  #answered: PromiseWithResolvers<RawScan | boolean | undefined> | null = null;
  #ended: ScanError | null = null;
  #silence = 0;  // milliseconds since the last news
  #fetching = true;  // it waits for the network, first for its own script

  constructor(progress: Progress) {
    this.#worker.onmessage = ({data}: MessageEvent<Answer>) => {
      this.#silence = 0;
      if (data.kind === "progress") {
        this.#fetching = data.fetching;
        progress(data.done, data.total, data.loaded);
      }
      else if (data.kind === "done") this.#answered?.resolve(data.result);
      else if (data.error === "gpu") this.#end(new ScanError("gpu", data.detail));
      else this.#answered?.reject(new ScanError(data.error, data.detail));
    };
    // without a message the script itself could not be loaded
    this.#worker.onerror = async ({message}) => this.#end(new ScanError(message ? "failed" : await isGone(workerScript) ? "outdated" : "download", message || "the scan worker"));
  }

  /** Gives up after `patience` milliseconds without any news. */
  async ask(request: Request, patience: number): Promise<RawScan | boolean | undefined> {
    if (this.#ended) throw this.#ended;
    this.#answered = Promise.withResolvers();
    this.#worker.postMessage(request);
    this.#silence = 0;
    const clock = setInterval(() => {
      this.#silence += TICK;
      if (this.#silence >= patience) this.#end(new ScanError(this.#fetching && request.kind !== "scan" ? "download" : "silent", `no news: ${request.kind}`));
    }, TICK);
    return this.#answered.promise.finally(() => clearInterval(clock));
  }

  stop() {
    this.#end(new ScanError("failed", "stopped"));
  }

  #end(reason: ScanError) {
    this.#ended ??= reason;
    this.#worker.terminate();
    this.#answered?.reject(this.#ended);
  }
}

/** Whether the server answers that it has no such file, as for an older version of the app. */
const isGone = (address: string) => fetch(address, {method: "HEAD", cache: "no-store"}).then(({status}) => status === 404, () => false);
