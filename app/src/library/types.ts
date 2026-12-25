// What the library stores.
import type {Verdict} from "../add/sharpness.ts";
import type {PageTab} from "../frets/read.ts";
import type {Edit} from "../score/correct.ts";
import type {Layout} from "../score/types.ts";
import type {RawScan} from "../scanner/protocol.ts";
import type {PieceSettings} from "../settings/settings.svelte.ts";

/** The id of the piece that comes with the app. */
export const EXAMPLE = "fuer-elise";

export interface PieceRecord {
  id: string;
  title: string;
  composer?: string;
  tags: string[];
  tempo: number;  // quarter notes per minute
  pages: string[];  // page ids in order
  created: number;
  changed: number;
  exported: number | null;  // the time of the last change that is in an export file
}

/** The example can be brought back as long as nobody has changed it. */
export const isBackedUp = ({id, created, changed, exported}: PieceRecord) => exported === changed || id === EXAMPLE && changed === created;

/** How the last reading ended. After one that failed, the page still has the scan from before, if there was one. */
export type PageState = "waiting" | "ready" | "failed" | "empty";  // empty: no staves, skipped quietly

export interface Scan {
  homr: string;  // its version
  raw: RawScan;
  at: number;
  tab?: PageTab;  // what was read of its tablature, see readTabs()
}

export interface PageRecord {
  id: string;
  piece: string;
  name: string;
  state: PageState;
  reason?: string;  // why it failed: memory, time, unreadable, or failed for all else
  unusable?: Scan;  // what the last reading gave, if it can't be shown as notes; for a bug report
  checked: boolean;
  scan: Scan | null;
  previous: Scan | null;
  edits?: Edit[];  // what the user has corrected in the scan, or in the example
  previousEdits?: Edit[];  // and in the previous scan
  example?: {xml: string; layout: Layout};
}

/** Whether there is something to practise and to check. A later reading that failed takes nothing away. */
export const hasNotes = (page: PageRecord) => page.scan !== null || page.example !== undefined;

/** Whether nobody has tried to read its notes so far. */
export const isUnread = (page: PageRecord) => page.state === "waiting" && !hasNotes(page);

/** A piece with all that belongs to it, as it is exported and imported. */
export interface WholePiece { piece: PieceRecord; pages: WholePage[]; settings: PieceSettings }
export interface WholePage { page: PageRecord; picture: Blob; thumbnail: Blob }

/** Stored apart from the page, so that a list of pages is read quickly. Pages of a draft have theirs here too. */
export interface PictureRecord { page: string; picture: Blob; thumbnail: Blob }

/** Pages that were opened in the window for adding sheet music, and are not a piece yet. */
export interface DraftRecord { id: string; title: string; pages: DraftPage[] }  // in order
export interface DraftPage { id: string; name: string; camera: boolean; verdict: Verdict }

/**
 * full: `needed` is the size in bytes of what was to be stored. blocked: the browser doesn't allow it, or another tab runs
 * a newer version of the app. The message is for the console and never names a file.
 */
export class StorageError extends Error {
  override name = "StorageError";
  constructor(readonly kind: "full" | "blocked" | "failed", readonly needed?: number, detail = "") {
    super(detail ? `${kind}: ${detail}` : kind);
  }
}
