// What the scan worker and the app tell each other.
import type {ScannerFiles} from "../../scripts/scanner-files.ts";

/** What homr found on one picture. It is stored as it came and never changed. A picture without staves has no systems. */
export interface RawScan {
  xml: string;
  width: number;  // of the scanned picture, in pixels
  height: number;
  systems: {
    edge: [[number, number], [number, number]][];  // upper and lower edge at 9 places from left to right
    unit: number;  // from one staff line to the next, in pixels
    staves: number;
  }[];
  timePrinted: boolean[];  // for each part: its first bar has a printed time signature, else homr guessed one
  /** `staff` counts all staves of the page from the top, from 0. `height` is in half staff spaces above the staff's lowest line. */
  heads: {x: number; y: number; staff: number; height: number}[];
  far?: RawScan["heads"];  // those with more than four ledger lines, which homr leaves out; older scans don't have them
  /** As printed, in no order. A line can be there once for each staff, and homr can miss one or take something else for one. */
  barLines: {x: number; top: number; bottom: number; system: number}[];
  sure: Sure | null;  // null if homr's symbols could not be assigned to the notes
}

/** What homr's model says about each symbol. The slur is also for ties and beams, the position is the staff and voice. */
export type Field = "rhythm" | "pitch" | "lift" | "articulation" | "slur" | "position";

/** How sure homr was of the symbols it read, also of clefs, keys and bar lines. */
export interface Sure {
  /**
   * For each symbol: what homr took, as an index in `names`, and what it would have taken next, both with their
   * probability in thousandths. The note can differ: homr corrects some symbols afterwards, such as triplets without a 3.
   */
  symbols: Record<Field, {names: string[]; first: number[]; firstSure: number[]; second: number[]; secondSure: number[]}>;
  staves: number[];  // how many of the symbols each staff has, in the order homr read them: part by part, each from the top
  notes: (number | null)[];  // for each <note> of the MusicXML, in its order: its symbol, or null for a rest that homr added
}

/** Whether the models that read pictures run on the graphics chip. */
export type Mode = "gpu" | "wasm";

/** In bytes: what is there of all that is needed, and how much of that came from the network. */
export type Progress = (done: number, total: number, loaded: number) => void;

/**
 * outdated: a file is no longer on the server, as after an update of the app. silent: the worker gave no sign for too long, and not because of the network.
 * The message is for the console and never names a file of the person.
 */
export class ScanError extends Error {
  override name = "ScanError";
  constructor(readonly kind: "download" | "outdated" | "memory" | "failed" | "gpu" | "silent", detail = "") {
    super(detail ? `${kind}: ${detail}` : kind);
  }
}

/** The worker gets one request at a time. `base` of the files is a whole address. */
export type Request =
  | {kind: "start"; mode: Mode; files: ScannerFiles}
  | {kind: "scan"; picture: Blob}
  | {kind: "trial"; files: ScannerFiles; example: string};  // example: the address of a picture of sheet music

/** Requests are answered with `done` or `failed`. A GPU can also stop, and with it the worker, at any other time. */
export type Answer =
  | {kind: "progress"; done: number; total: number; loaded: number; fetching: boolean}  // see Progress; fetching: it waits for the network
  | {kind: "done"; result?: RawScan | boolean}
  | {kind: "failed"; error: ScanError["kind"]; detail: string};
