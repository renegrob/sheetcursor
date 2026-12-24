// The pages in the window for adding sheet music, kept in the browser's storage until they are added or discarded: a phone may
// close the tab while its camera app is in front. A lock tells other tabs that the draft is open in this one.
import type {Library} from "../library/library.svelte.ts";
import type {DraftRecord} from "../library/types.ts";
import type {NewPage} from "./adding.svelte.ts";
import type {Picture} from "./picture.ts";

const lockOf = (id: string) => `sheetcursor-draft-${id}`;

/** Takes the draft for this tab, until the returned function is called or the tab is closed. Null if another one has it. */
function hold(id: string): Promise<(() => void) | null> {
  return new Promise((done, failed) => {
    if (!navigator.locks) return done(() => {});  // an address that is not secure
    navigator.locks.request(lockOf(id), {ifAvailable: true}, lock =>
      lock ? new Promise<void>(release => done(release)) : done(null)).catch(failed);
  });
}

/** One that no tab has open, or null. */
export async function waitingDraft(library: Library): Promise<DraftRecord | null> {
  const drafts = await library.drafts();
  if (!drafts.length) return null;
  const held = new Set((await navigator.locks?.query())?.held?.map(({name}) => name));
  return drafts.find(({id}) => !held.has(lockOf(id))) ?? null;
}

/** If another tab has opened it meanwhile, nothing happens. */
export async function discardDraft(library: Library, id: string): Promise<void> {
  const release = await hold(id);
  if (!release) return;
  try {
    await library.saveDraft(id, "", []);
  } finally {
    release();
  }
}

export class Draft {
  #library: Library;
  #id = "";
  #release = () => {};
  #next: {title: string; pages: NewPage[]} | null = null;
  #last: Promise<void> = Promise.resolve();

  constructor(library: Library) { this.#library = library; }

  /** Stores what the window has now: the pages that are open already. Without any, the draft is deleted. */
  save(title: string, pages: NewPage[]) {
    if (this.#library.temporary) return;
    if (!this.#next) this.#last = this.#last.then(() => this.#store());
    this.#next = {title, pages};
  }

  /** Once all is stored: the draft's id, or "" if there is none. */
  async settled(): Promise<string> {
    await this.#last;
    return this.#id;
  }

  /** Goes on with a draft that waits. Null if it is gone, or open in another tab. */
  async open(id: string): Promise<{title: string; pages: {id: string; camera: boolean; picture: Picture}[]} | null> {
    await this.#last;
    const release = await hold(id);
    if (!release) return null;
    const draft = await this.#library.openDraft(id).catch(error => {
      release();
      throw error;
    });
    if (!draft) {
      release();
      return null;
    }
    this.#id = id;
    this.#release = release;
    return {title: draft.title, pages: draft.pages.map(({id, camera, ...picture}) => ({id, camera, picture}))};
  }

  async #store() {
    const {title, pages} = this.#next!;
    this.#next = null;
    if (!this.#id && !pages.length) return;
    try {
      if (!this.#id) {
        const id = crypto.randomUUID();
        this.#release = (await hold(id))!;  // before others can see the draft; nobody else knows the id
        this.#id = id;
      }
      await this.#library.saveDraft(this.#id, title, pages.map(({id, camera, picture}) => ({id, camera, ...picture!})));
    } catch (error) {
      console.warn(error);  // such as no space: the pages are still in the window, and the next change tries again
    }
    if (pages.length) return;
    this.#release();
    this.#id = "";
  }
}
