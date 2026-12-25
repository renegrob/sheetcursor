// The pieces and their pages: what is stored, and all that can be done with it.
import {fetchOwn} from "../offline/page.ts";
import type {PageTab} from "../frets/read.ts";
import type {Edit} from "../score/correct.ts";
import type {Settings} from "../settings/settings.svelte.ts";
import {channel} from "../tabs.ts";
import {language} from "../text/i18n.svelte.ts";
import {MemoryDatabase, openDatabase, type Database, type Stores} from "./database.ts";
import {EXAMPLE, StorageError, type DraftPage, type DraftRecord, type PageRecord, type PieceRecord, type Scan, type WholePage, type WholePiece} from "./types.ts";

const TEMPO = 100;

type DraftPicture = DraftPage & {picture: Blob; thumbnail: Blob};

export class Library {
  /**
   * The pieces are loaded, and at the first start the example is added. Rejects with a StorageError if the database can't be
   * opened though it may hold pieces, such as "blocked" when another tab runs a newer version of the app. The library then
   * stays empty, and all that is asked of it rejects in the same way until the page is loaded again. It also rejects if the
   * first piece of an empty library can't be stored for another reason than full storage.
   */
  readonly ready: Promise<void>;
  #settings: Settings;
  #examples: string;
  #database: Promise<Database>;
  #others?: BroadcastChannel;  // the same library in other tabs
  #list = $state.raw<PieceRecord[]>([]);
  #temporary = $state(false);
  #persistent = $state<boolean | null>(null);

  /**
   * By title in the interface's language. It is a new list after every change of a piece or its pages, here or in another
   * tab. So an effect that reads it can call pagesOf() again.
   */
  readonly pieces: PieceRecord[] = $derived.by(() => {
    const {compare} = new Intl.Collator(language(), {numeric: true});
    return [...this.#list].sort((a, b) => compare(a.title, b.title));
  });

  /** `examples` is the folder with the pieces that come with the app, and ends with a slash. */
  constructor(settings: Settings, name = "sheetcursor", examples = "pieces/") {
    this.#settings = settings;
    this.#examples = examples;
    this.#database = openDatabase(name);
    this.#others = channel(name);
    if (this.#others) this.#others.onmessage = () => void this.#load().catch(() => {});  // the next change here tells the problem
    this.ready = this.#start();
  }

  /** Nothing can be stored: pieces last for the visit. */
  get temporary() { return this.#temporary; }
  /** Whether the browser promised to keep what is stored; null before it was asked. */
  get persistent() { return this.#persistent; }

  async pagesOf(piece: string): Promise<PageRecord[]> {
    return (await this.#database).read(async stores => {
      const pages = (await stores.get("pieces", piece))?.pages ?? [];
      return (await Promise.all(pages.map(page => stores.get("pages", page)))).filter(page => page !== undefined);
    });
  }

  /** The ids of the pages that nobody has tried to read, piece by piece in their order. */
  async waitingPages(): Promise<string[]> {
    const waiting = new Set((await (await this.#database).read(stores => stores.list("pages"))).filter(page => page.state === "waiting").map(page => page.id));
    return this.pieces.flatMap(piece => piece.pages).filter(page => waiting.has(page));
  }

  async picture(page: string): Promise<Blob> { return (await this.#pictures(page)).picture; }
  async thumbnail(page: string): Promise<Blob> { return (await this.#pictures(page)).thumbnail; }

  /** The pictures of the pages that `draft` has are stored already. It is deleted in the same step. */
  async add(title: string, pictures: {id?: string; name: string; picture: Blob; thumbnail: Blob}[], draft = ""): Promise<string> {
    const id = crypto.randomUUID();
    const pages = pictures.map(({id: page = crypto.randomUUID(), name, picture, thumbnail}): WholePage => ({picture, thumbnail, page:
      {id: page, piece: id, name, state: "waiting", checked: false, scan: null, previous: null}}));
    let missing = pages;
    const first = await this.#change(async stores => {
      const stored = await takeDraft(stores, draft, pages.map(({page}) => page.id));
      missing = pages.filter(({page}) => !stored.has(page.id));
      await putPiece(stores, {id, title, tags: [], tempo: TEMPO}, pages, missing);
      return markOnce(stores, "persistence");
    }, () => sizeOf(missing));
    if (first && !this.temporary) void this.#askToPersist();
    return id;
  }

  /** What the window for adding sheet music had when its tab was closed, or has in another tab. */
  async drafts(): Promise<DraftRecord[]> {
    return (await this.#database).read(stores => stores.list("drafts"));
  }

  async openDraft(id: string): Promise<{title: string; pages: DraftPicture[]} | null> {
    return (await this.#database).read(async stores => {
      const draft = await stores.get("drafts", id);
      if (!draft) return null;
      const pages = await Promise.all(draft.pages.map(async page => ({page, stored: await stores.get("pictures", page.id)})));
      return {title: draft.title, pages: pages.flatMap(({page, stored}) =>
        stored ? [{...page, picture: stored.picture, thumbnail: stored.thumbnail}] : [])};
    });
  }

  /** Only pictures that are new are written. A draft without pages is deleted. */
  async saveDraft(id: string, title: string, pages: DraftPicture[]): Promise<void> {
    await (await this.#database).change(async stores => {
      const stored = await takeDraft(stores, id, pages.map(page => page.id));
      for (const {id, picture, thumbnail} of pages) if (!stored.has(id)) await stores.put("pictures", {page: id, picture, thumbnail});
      if (pages.length) await stores.put("drafts", {id, title, pages: pages.map(({id, name, camera, verdict}) => ({id, name, camera, verdict}))});
    });
  }

  async update(id: string, values: Partial<Pick<PieceRecord, "title" | "tags">>): Promise<void> {
    const plain = $state.snapshot(values);  // the database can't store reactive values
    await this.#change(async stores => {
      const piece = await stores.get("pieces", id);
      if (piece) await stores.put("pieces", {...piece, ...plain, changed: Date.now()});
    });
  }

  /** Adds the tags to those that each piece has by then. A piece that has them all is left alone. */
  async addTags(ids: string[], tags: string[]): Promise<void> {
    await this.#change(async stores => {
      for (const id of ids) {
        const piece = await stores.get("pieces", id);
        const all = [...new Set([...piece?.tags ?? [], ...tags])];
        if (piece && all.length > piece.tags.length) await stores.put("pieces", {...piece, tags: all, changed: Date.now()});
      }
    });
  }

  async remove(ids: string[]): Promise<void> {
    await this.#change(async stores => {
      for (const id of ids) {
        const piece = await stores.get("pieces", id);
        if (!piece) continue;
        await deletePages(stores, piece.pages);
        await stores.delete("pieces", id);
      }
    });
  }

  /** The scan before it is kept as the previous one, with its corrections. If the page was deleted meanwhile, nothing happens. */
  async saveScan(page: string, scan: Scan): Promise<void> {
    await this.#changePage(page, old => {
      const keep = !old.scan || !old.edits && old.previousEdits;  // a corrected reading isn't given up for one without corrections
      return {...old, state: "ready", reason: undefined, unusable: undefined, checked: false, scan, edits: undefined,
        previous: keep ? old.previous : old.scan, previousEdits: keep ? old.previousEdits : old.edits};
    },
    () => new Blob([JSON.stringify(scan)]).size);
  }

  /** The reading failed. A scan from before stays. This doesn't count as a change of the piece. */
  async fail(page: string, state: "failed" | "empty", reason?: string, unusable?: Scan): Promise<void> {
    await this.#change(async stores => {
      const old = await stores.get("pages", page);
      if (old) await stores.put("pages", {...old, state, reason, unusable});
    });
  }

  /** What was read of the tablature on the scan of that time. This doesn't count as a change of the piece: it can always be read again. */
  async saveTab(page: string, at: number, tab: PageTab): Promise<void> {
    await this.#change(async stores => {
      const old = await stores.get("pages", page);
      if (old?.scan?.at === at) await stores.put("pages", {...old, scan: {...old.scan, tab}});
    });
  }

  /** Swaps the scan and the previous one, with their corrections. */
  async usePrevious(page: string): Promise<void> {
    await this.#changePage(page, old => old.previous &&
      {...old, state: "ready", reason: undefined, unusable: undefined, checked: false,
        scan: old.previous, previous: old.scan, edits: old.previousEdits, previousEdits: old.edits});
  }

  /**
   * Stores what the user has corrected on these pages: on all or on none. `read`: when the page's scan was made, null for the example.
   * False if one of them has another reading or other edits by now than `before`, as from another tab. Then nothing is stored.
   */
  async saveEdits(changes: {page: string; read: number | null; before: Edit[]; after: Edit[]}[]): Promise<boolean> {
    return this.#change(async stores => {
      const olds = await Promise.all(changes.map(({page}) => stores.get("pages", page)));
      const fits = changes.every(({read, before}, i) =>
        olds[i] && (olds[i].scan?.at ?? null) === read && JSON.stringify(olds[i].edits ?? []) === JSON.stringify(before));
      if (!fits) return false;
      for (const [i, {after}] of changes.entries()) {
        const {edits, ...page} = olds[i]!;
        await stores.put("pages", after.length ? {...page, edits: after} : page);
      }
      for (const id of new Set(olds.map(page => page!.piece))) {
        const piece = await stores.get("pieces", id);
        if (piece) await stores.put("pieces", {...piece, changed: Date.now()});
      }
      return true;
    }, () => new Blob([JSON.stringify(changes.map(({after}) => after))]).size);
  }

  async check(page: string, checked: boolean): Promise<void> {
    await this.#changePage(page, old => ({...old, checked}));
  }

  /** Puts the pages in this order and deletes those left out, except any that another tab added unseen by this one. */
  async arrange(id: string, pages: string[]): Promise<void> {
    const seen = new Set(this.#list.find(piece => piece.id === id)?.pages);
    await this.#change(async stores => {
      const piece = await stores.get("pieces", id);
      if (!piece) return;
      const kept = among(piece, pages), others = piece.pages.filter(page => !kept.includes(page));
      await deletePages(stores, others.filter(page => seen.has(page)));
      await setPages(stores, piece, [...kept, ...others.filter(page => !seen.has(page))]);
    });
  }

  /** Moves the pages to a new piece, and returns its id. */
  async split(id: string, pages: string[], title: string): Promise<string> {
    const target = crypto.randomUUID();
    await this.#change(async stores => {
      const piece = await stores.get("pieces", id), moved = piece ? among(piece, pages) : [];
      if (!piece || !moved.length) throw new StorageError("failed", undefined, "the pages are gone");
      await setPages(stores, {...piece, id: target, title, created: Date.now(), exported: null}, moved);
      await setPages(stores, piece, piece.pages.filter(page => !moved.includes(page)));
    });
    return target;
  }

  /** Adds the pages of `from` at the end of `into`. */
  async join(into: string, from: string): Promise<void> {
    if (into === from) return;
    await this.#change(async stores => {
      const [target, source] = await Promise.all([stores.get("pieces", into), stores.get("pieces", from)]);
      if (!target || !source) return;
      await setPages(stores, target, [...target.pages, ...source.pages]);
      await setPages(stores, source, []);
    });
  }

  /** The pieces as they are at one moment, for an export. Rejects if one of them is gone. */
  async contentsOf(ids: string[]): Promise<WholePiece[]> {
    return (await this.#database).read(async stores => {
      const all: WholePiece[] = [];
      for (const id of ids) {
        const piece = await stores.get("pieces", id);
        if (!piece) throw new StorageError("failed", undefined, "the piece is gone");
        const pages = await Promise.all(piece.pages.map(async id => ({page: await stores.get("pages", id), stored: await stores.get("pictures", id)})));
        all.push({piece, settings: this.#settings.forPiece(id), pages: pages.map(({page, stored}) => {
          if (!page || !stored) throw new StorageError("failed", undefined, "a page is missing");
          return {page, picture: stored.picture, thumbnail: stored.thumbnail};
        })});
      }
      return all;
    });
  }

  /** Adds pieces from an export file, all or none, and counts them as backed up. If the id is taken, the piece gets a new one. */
  async insert(pieces: WholePiece[]): Promise<void> {
    const {ids, first} = await this.#change(async stores => {
      const ids: string[] = [], now = Date.now();
      for (const {piece, pages} of pieces) {
        const id = await stores.get("pieces", piece.id) ? crypto.randomUUID() : piece.id;
        const own = pages.map(({page, ...pictures}) => ({...pictures, page: {...page, id: crypto.randomUUID(), piece: id}}));
        await stores.put("pieces", {...piece, id, pages: own.map(({page}) => page.id), changed: now, exported: now});
        for (const {page, picture, thumbnail} of own) {
          await stores.put("pages", page);
          await stores.put("pictures", {page: page.id, picture, thumbnail});
        }
        ids.push(id);
      }
      return {ids, first: await markOnce(stores, "persistence")};
    }, () => pieces.reduce((sum, {pages}) => sum + sizeOf(pages) + new Blob([JSON.stringify(pages.map(({page}) => page))]).size, 0));
    pieces.forEach(({settings}, i) => this.#settings.savePiece(ids[i], settings));
    if (first && !this.temporary) void this.#askToPersist();
  }

  /** Counts the pieces as backed up, except those that have changed since these records were read. */
  async markExported(pieces: PieceRecord[]): Promise<void> {
    await this.#change(async stores => {
      for (const {id, changed} of pieces) {
        const piece = await stores.get("pieces", id);
        if (piece?.changed === changed) await stores.put("pieces", {...piece, exported: changed});
      }
    });
  }

  /** Brings the example back, if it isn't there. */
  async addExample(): Promise<void> { await this.#addExample(true); }

  async #start() {
    const database = await this.#database;
    this.#temporary = database.temporary;
    const [started, asked] = await database.read(async stores =>
      Promise.all([stores.get("marks", "example"), stores.get("marks", "persistence")]));
    await this.#load();
    if (asked) this.#persistent = await answered(() => navigator.storage.persisted());
    if (started) return;
    try {
      await this.#addExample(false);
    } catch (error) {
      // Without a download, or with pieces that can be used, the next start tries again.
      if (!(error instanceof StorageError) || this.#list.length) return;
      if (error.kind !== "full") throw error;
      // not even the first piece can be stored, so nothing can
      this.#database = Promise.resolve(new MemoryDatabase());
      this.#temporary = true;
      await this.#addExample(false);
    }
  }

  /** Downloaded from the app's own files. Unless it is `wanted` again, only if it was never added before. */
  async #addExample(wanted: boolean) {
    const folder = `${this.#examples}${EXAMPLE}/`;
    const get = async (file: string) => {
      const response = await fetchOwn(folder + file);
      if (!response.ok) throw new Error(`The example could not be downloaded: ${response.status}`);
      return response;
    };
    const {pages: files, ...about}: {title: string; composer: string; tempo: number; pages: string[]} = await (await get("piece.json")).json();
    const pages = await Promise.all(files.map(async (file): Promise<WholePage> => {
      const [picture, xml, layout] = await Promise.all([
        get(`${file}.jpg`).then(r => r.blob()), get(`${file}.musicxml`).then(r => r.text()), get(`${file}.layout.json`).then(r => r.json())]);
      // A new id each time: the page from before may have been moved to another piece.
      return {picture, thumbnail: picture, page: {id: crypto.randomUUID(), piece: EXAMPLE, name: file, state: "ready", checked: true,
        scan: null, previous: null, example: {xml, layout}}};
    }));
    await this.#change(async stores => {
      const first = await markOnce(stores, "example");
      if ((first || wanted) && !await stores.get("pieces", EXAMPLE)) await putPiece(stores, {...about, id: EXAMPLE, tags: []}, pages);
    }, () => sizeOf(pages));
  }

  async #pictures(page: string) {
    const found = await (await this.#database).read(stores => stores.get("pictures", page));
    if (!found) throw new StorageError("failed", undefined, "the page is gone");
    return found;
  }

  async #load() {
    this.#list = await (await this.#database).read(stores => stores.list("pieces"));
  }

  /** One transaction for all of `work`. `needed` is the size of what it stores, for when there is no room. */
  async #change<T>(work: (stores: Stores) => Promise<T>, needed?: () => number): Promise<T> {
    const [result, list] = await (await this.#database).change(async stores =>
      [await work(stores), await stores.list("pieces")] as const,
    ).catch(error => { throw error.kind === "full" ? new StorageError("full", needed?.()) : error; });
    const before = this.#list;
    this.#list = list;
    for (const {id} of before) if (!list.some(piece => piece.id === id)) this.#settings.removePiece(id);
    this.#others?.postMessage("changed");
    return result;
  }

  /** Changes a page and with it its piece. If the page is gone, or `values` gives nothing, all stays as it is. */
  async #changePage(id: string, values: (old: PageRecord) => PageRecord | null, needed?: () => number) {
    await this.#change(async stores => {
      const old = await stores.get("pages", id), page = old && values(old), piece = old && await stores.get("pieces", old.piece);
      if (!page || !piece) return;
      await stores.put("pages", page);
      await stores.put("pieces", {...piece, changed: Date.now()});
    }, needed);
  }

  async #askToPersist() {
    this.#persistent = await answered(() => navigator.storage.persist());
  }
}

/** The browser's answer. One that can't be asked promises nothing. */
const answered = async (ask: () => Promise<boolean>) => { try { return await ask(); } catch { return false; } };

const sizeOf = (pages: WholePage[]) => pages.reduce((sum, {picture, thumbnail}) => sum + picture.size + thumbnail.size, 0);

/** Those of the pages that the piece has, each once. */
const among = (piece: PieceRecord, pages: string[]) => [...new Set(pages)].filter(page => piece.pages.includes(page));

/** Whether it is the first time. */
async function markOnce(stores: Stores, id: string): Promise<boolean> {
  if (await stores.get("marks", id)) return false;
  await stores.put("marks", {id});
  return true;
}

async function putPiece(stores: Stores, about: Pick<PieceRecord, "id" | "title" | "composer" | "tags" | "tempo">, pages: WholePage[], pictures = pages) {
  const now = Date.now();
  await stores.put("pieces", {...about, pages: pages.map(({page}) => page.id), created: now, changed: now, exported: null});
  for (const {page} of pages) await stores.put("pages", page);
  for (const {page, picture, thumbnail} of pictures) await stores.put("pictures", {page: page.id, picture, thumbnail});
}

/** Deletes the draft with its pictures, except those of the pages that are `kept`. Returns which pages it had. */
async function takeDraft(stores: Stores, id: string, kept: string[]): Promise<Set<string>> {
  const had = (await stores.get("drafts", id))?.pages.map(page => page.id) ?? [];
  for (const page of had) if (!kept.includes(page)) await stores.delete("pictures", page);
  await stores.delete("drafts", id);
  return new Set(had);
}

/** Gives the piece these pages, wherever they were. Without any, the piece is deleted. */
async function setPages(stores: Stores, piece: PieceRecord, pages: string[]) {
  if (!pages.length) return stores.delete("pieces", piece.id);
  await stores.put("pieces", {...piece, pages, changed: Date.now()});
  for (const id of pages) {
    const page = await stores.get("pages", id);
    if (page && page.piece !== piece.id) await stores.put("pages", {...page, piece: piece.id});
  }
}

async function deletePages(stores: Stores, pages: string[]) {
  for (const page of pages) {
    await stores.delete("pages", page);
    await stores.delete("pictures", page);
  }
}
