// A thin layer of promises over IndexedDB, and a stand-in in memory for where the browser stores nothing.
import {StorageError, type DraftRecord, type PageRecord, type PictureRecord, type PieceRecord} from "./types.ts";

/** What is stored. A mark notes that something was done once. */
interface Records { pieces: PieceRecord; pages: PageRecord; pictures: PictureRecord; drafts: DraftRecord; marks: {id: string} }
type StoreName = keyof Records;

const VERSION = 2;  // raise it with each change of the stores, and add a step to upgrade(). 2: pages with edits, which an older app would mix up
const KEYS: Record<StoreName, string> = {pieces: "id", pages: "id", pictures: "page", drafts: "id", marks: "id"};
const STORES = Object.keys(KEYS) as StoreName[];

function upgrade(db: IDBDatabase, from: number) {
  if (from < 1) for (const store of STORES) db.createObjectStore(store, {keyPath: KEYS[store]});
}

/** The stores within one transaction. Its work may wait for these promises only, or the transaction ends too early. */
export interface Stores {
  get<S extends StoreName>(store: S, id: string): Promise<Records[S] | undefined>;
  list<S extends StoreName>(store: S): Promise<Records[S][]>;
  put<S extends StoreName>(store: S, record: Records[S]): Promise<unknown>;
  delete(store: StoreName, id: string): Promise<unknown>;
}
export interface Database {
  readonly temporary: boolean;
  read<T>(work: (stores: Stores) => Promise<T>): Promise<T>;
  /** All that `work` changes is stored once the promise resolves, and nothing of it if it rejects. */
  change<T>(work: (stores: Stores) => Promise<T>): Promise<T>;
}

/**
 * In memory only where the browser has no storage or forbids it. Any other error may hide stored pieces, so it rejects with a
 * StorageError: an empty library would look as if they were lost.
 */
export async function openDatabase(name: string): Promise<Database> {
  try {
    if (!globalThis.indexedDB) return new MemoryDatabase();  // even to name it can throw
    return new StoredDatabase(name, await connect(name));
  } catch (error) {
    const name = nameOf(error);
    if (["SecurityError", "InvalidStateError"].includes(name) || name === "UnknownError" && isForbidden()) return new MemoryDatabase();
    throw storageError(error);
  }
}

/**
 * Chrome says UnknownError when a setting blocks all site data, but also when the database is damaged. Only in the first case
 * localStorage is forbidden too.
 */
function isForbidden(): boolean {
  try {
    return !localStorage;
  } catch (error) {
    return nameOf(error) === "SecurityError";
  }
}

const nameOf = (error: unknown) => (error as Error | null)?.name ?? "";

function storageError(error: unknown): StorageError {
  if (error instanceof StorageError) return error;
  const name = nameOf(error);
  const kind = name === "QuotaExceededError" ? "full" : name === "VersionError" || name === "SecurityError" ? "blocked" : "failed";
  return new StorageError(kind, undefined, name);
}

const answer = <T>(request: IDBRequest<T>) => new Promise<T>((done, failed) => {
  request.onsuccess = () => done(request.result);
  request.onerror = () => failed(request.error);
});

async function connect(name: string): Promise<IDBDatabase> {
  const request = indexedDB.open(name, VERSION);
  request.onupgradeneeded = ({oldVersion}) => upgrade(request.result, oldVersion);
  const db = await answer(request);
  db.onversionchange = () => db.close();  // a newer app in another tab would wait for this one
  return db;
}

class StoredDatabase implements Database {
  readonly temporary = false;
  #name: string;
  #db: IDBDatabase;

  constructor(name: string, db: IDBDatabase) {
    this.#name = name;
    this.#db = db;
  }

  read<T>(work: (stores: Stores) => Promise<T>) { return this.#run("readonly", work); }
  change<T>(work: (stores: Stores) => Promise<T>) { return this.#run("readwrite", work); }

  async #run<T>(mode: IDBTransactionMode, work: (stores: Stores) => Promise<T>): Promise<T> {
    const transaction = await this.#begin(mode).catch(error => { throw storageError(error); });
    // Only this event says that all is stored: a transaction can still fail after its last request succeeded.
    const complete = new Promise<void>((done, failed) => {
      transaction.oncomplete = () => done();
      transaction.onabort = () => failed(transaction.error);
    });
    complete.catch(() => {});  // it is waited for below
    try {
      const result = await work(storesOf(transaction));
      await complete;
      return result;
    } catch (error) {
      try { transaction.abort(); } catch { /* it has ended by itself */ }
      await complete.catch(() => {});
      throw storageError(transaction.error ?? error);
    }
  }

  async #begin(mode: IDBTransactionMode): Promise<IDBTransaction> {
    // strict: on the disk before it counts as complete, in case the device's power goes
    const begin = () => this.#db.transaction(STORES, mode, {durability: "strict"});
    try {
      return begin();
    } catch (error) {
      if (nameOf(error) !== "InvalidStateError") throw error;
      this.#db = await connect(this.#name);  // closed for another tab, or by the browser in the background
      return begin();
    }
  }
}

function storesOf(transaction: IDBTransaction): Stores {
  return {
    get: async (store, id) => answer(transaction.objectStore(store).get(id)),
    list: async store => answer(transaction.objectStore(store).getAll()),
    put: async (store, record) => answer(transaction.objectStore(store).put(record)),
    delete: async (store, id) => answer(transaction.objectStore(store).delete(id)),
  };
}

type Contents = Record<StoreName, Map<string, any>>;

export class MemoryDatabase implements Database {
  readonly temporary = true;
  #contents: Contents = {pieces: new Map(), pages: new Map(), pictures: new Map(), drafts: new Map(), marks: new Map()};
  #last: Promise<unknown> = Promise.resolve();

  async read<T>(work: (stores: Stores) => Promise<T>) { return work(mapsOf(this.#contents)); }

  /** One after the other, each on a copy that takes the place of the contents when all went well. */
  change<T>(work: (stores: Stores) => Promise<T>): Promise<T> {
    const result = this.#last.then(async () => {
      const copy = Object.fromEntries(STORES.map(store => [store, new Map(this.#contents[store])])) as Contents;
      const result = await work(mapsOf(copy));
      this.#contents = copy;
      return result;
    });
    this.#last = result.catch(() => {});
    return result;
  }
}

function mapsOf(contents: Contents): Stores {
  return {
    get: async (store, id) => structuredClone(contents[store].get(id)),
    list: async store => structuredClone([...contents[store].values()]),
    put: async (store, record) => contents[store].set((record as any)[KEYS[store]], structuredClone(record)),
    delete: async (store, id) => contents[store].delete(id),
  };
}
