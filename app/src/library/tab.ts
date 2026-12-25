// Reads the tablature of a stored piece in the background, from the pictures that are stored with it. No page needs a new scan for it.
import {placesOf, VERSION, type PageTab} from "../frets/read.ts";
import {FIRST_ID, withTab} from "../frets/score.ts";
import {mayHaveTab} from "../frets/staves.ts";
import type {Answer, Request} from "../frets/tabworker.ts";
import workerScript from "../frets/tabworker.ts?worker&url";
import {pageOf} from "../scanner/layout.ts";
import {readPage} from "../score/read.ts";
import {withLock} from "../tabs.ts";
import type {Library} from "./library.svelte.ts";
import type {PageRecord} from "./types.ts";

/** Each page is stored as soon as it is read. One that can't be read stays as it is, and is tried again the next time. */
export async function readTabs(library: Library, id: string): Promise<void> {
  if (!(await library.pagesOf(id)).some(isUnread)) return;
  await withLock("sheetcursor-tab", {}, async () => {
    const pages = (await library.pagesOf(id)).filter(isUnread);  // another tab may have read them meanwhile
    if (!pages.length) return;
    const worker = new Worker(workerScript, {type: "module"});
    try {
      for (const {id, scan} of pages) {
        try {
          const {raw, at} = scan!;
          await library.saveTab(id, at, await ask(worker, {picture: await library.picture(id), raw, places: placesOf(raw)}));
        } catch (error) {
          console.error(error);
        }
      }
    } finally {
      worker.terminate();
    }
  });
}

function ask(worker: Worker, request: Request): Promise<PageTab> {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({data}: MessageEvent<Answer>) => "tab" in data ? resolve(data.tab) : reject(new Error(data.error));
    worker.onerror = ({message}) => reject(new Error(message || "the worker didn't start"));
    worker.postMessage(request);
  });
}

const isUnread = (page: PageRecord) => page.scan !== null && page.scan.tab?.version !== VERSION && mayHaveTab(page.scan.raw) && !isCorrected(page);

/** Whether something in the tablature was corrected. The corrections name its notes as they were read then. */
function isCorrected({scan, edits = []}: PageRecord): boolean {
  if (!scan?.tab || !edits.length) return false;
  const {xml, layout} = withTab(pageOf(scan.raw), scan.tab), {lines = Infinity} = readPage(xml, layout);
  return edits.some(edit => edit.kind === "add" ? edit.note.part >= lines : edit.kind === "hand" ? edit.notes.some(note => note >= FIRST_ID) : "note" in edit && edit.note! >= FIRST_ID);
}
