// What this device can do: read pages at full speed, slowly, or not at all.
import {CACHE} from "./files.ts";
import type {Mode} from "./protocol.ts";
import type {CrashNote, Remembered} from "./remembered.ts";

const ROOM = 100e6;  // bytes that should stay free beside the scanner
const LEAST_MEMORY = 4;  // gigabytes; a scan needs about 1.2, and browsers tell 8 at most

/** browser: it lacks JSPI, without which Python can't wait for the models. */
export type Reason = "browser" | "storage" | "memory" | "crashes";

/** `reason`: why it can't read. `paused`: reading was cut off there, and nobody has decided yet whether to go on. */
export interface Device {
  level: "practice" | "slow" | "full";
  reason?: Reason;
  paused?: CrashNote;
  mode: Mode;
  download: number;  // bytes that are still missing
  traffic: number;  // bytes that will be downloaded: where nothing is kept, what the trial of the GPU needs comes twice
  kept: boolean;  // whether they stay on the device; if the browser forbids that they are downloaded each time
  tight?: boolean;  // there is too little space to keep them
}

/** What the browser tells, or null or undefined where it doesn't. */
export interface Features { jspi: boolean; memory?: number; gpu(): Promise<boolean>; free(): Promise<number | null>; keeps(): Promise<boolean> }

export const browser: Features = {
  jspi: "Suspending" in WebAssembly,
  memory: (navigator as {deviceMemory?: number}).deviceMemory,
  // In Safari, as in every browser of an iPhone, the runtime for the GPU takes gigabytes to start, and the tab dies: https://bugs.webkit.org/show_bug.cgi?id=304810
  gpu: async () => !navigator.vendor.startsWith("Apple") && !!await (navigator as {gpu?: {requestAdapter(): Promise<unknown>}}).gpu?.requestAdapter(),
  free: async () => {
    const {quota, usage = 0} = await navigator.storage.estimate();
    return quota ? quota - usage : null;
  },
  keeps: async () => { try { return !!await caches.open(CACHE); } catch { return false; } },
};

/** The storage that a download needs. */
export const spaceFor = (download: number) => download && download + ROOM;

/** With `anyway` it goes by what the browser can do at all, whatever speaks against it. */
export async function checkDevice(remembered: Remembered, features: Features, missing: (mode: Mode) => Promise<number>, trialSize: () => number, anyway = false): Promise<Device> {
  const {limit, crash, trial} = remembered;
  const gpu = limit === null && trial !== false && await features.gpu().catch(() => false);
  const mode = gpu ? "gpu" : "wasm", download = await missing(mode), free = await features.free().catch(() => null);
  const kept = await features.keeps(), tight = kept && free !== null && free < spaceFor(download);
  const traffic = download + (gpu && trial === null && !kept ? trialSize() : 0);
  const device = {mode, download, traffic, kept, tight, ...(crash?.open && {paused: {page: crash.page, mode: crash.mode}})} as const;
  const reason: Reason | null = !features.jspi ? "browser" : anyway ? null : limit === "off" ? "crashes" :
    (features.memory ?? Infinity) < LEAST_MEMORY ? "memory" : tight ? "storage" : null;
  return reason ? {level: "practice", reason, ...device} : {level: gpu ? "full" : "slow", ...device};
}
