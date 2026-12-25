// The pages that are about to become a piece: opened one after the other, judged, and put in order.
import {moveBehind} from "../dragging.svelte.ts";
import {isPdf, LoadingError, PdfError, pdfPages} from "./pdf.ts";
import {openPicture, turned, type Picture} from "./picture.ts";

export interface NewPage {
  id: string;
  name: string;
  camera: boolean;  // taken with the app's camera button
  picture: Picture | null;  // null: the file waits, or is being opened
  thumbnail: string;  // an address, or ""
  pdf: {number: number; of: number} | true | null;  // the file is a PDF, and this page of it is being opened
}

/** picture: not one that this browser can show. rest: only the pages `missing` could not be opened. loading: PDF.js could not be downloaded. */
export interface Problem {
  name: string;
  file: string;  // which one it is, as told by keyOf()
  kind: "picture" | "locked" | "damaged" | "rest" | "loading";
  instead: string;  // the page that the file was to replace, or ""
  missing?: number[];
}

const {compare} = new Intl.Collator(undefined, {numeric: true});

export class Adding {
  pages = $state.raw<NewPage[]>([]);
  /** The files that could not be opened, until the user tries again with the same one or for the same page. */
  problems = $state.raw<Problem[]>([]);
  /** Of the piece. It comes from the first file, and can be changed. */
  title = $state("");
  readonly busy = $derived(this.pages.some(page => !page.picture));
  #last: Promise<unknown> = Promise.resolve();

  /**
   * Opens the files, one after the other, so that only one picture at a time takes much memory. They go to the end, or take
   * the place of the page `instead` once the first of them is open.
   */
  add(files: Iterable<File>, {instead = "", camera = false} = {}): Promise<unknown> {
    const again = new Set([...files].map(keyOf));
    this.problems = this.problems.filter(problem => !again.has(problem.file) && !(instead && problem.instead === instead));
    const sorted = [...files].sort((a, b) => compare(a.name, b.name)).map(file => ({file, page: {
      id: crypto.randomUUID(), name: file.name, camera, picture: null, thumbnail: "", pdf: isPdf(file) || null} satisfies NewPage}));
    const at = this.pages.findIndex(({id}) => id === instead);
    this.pages = this.pages.toSpliced(at < 0 ? this.pages.length : at + 1, 0, ...sorted.map(({page}) => page));
    return this.#last = this.#last.then(async () => {
      for (const {file, page} of sorted) if (await this.#open(file, page, instead)) this.remove(instead);
    });
  }

  /** Goes on with pages that were opened before. */
  restore(title: string, pages: Pick<NewPage, "id" | "camera" | "picture">[]) {
    this.title = title;
    this.pages = pages.map(page => ({...page, name: page.picture!.name, thumbnail: URL.createObjectURL(page.picture!.thumbnail), pdf: null}));
  }

  move(id: string, by: 1 | -1) {
    const at = this.pages.findIndex(page => page.id === id), page = this.pages[at];
    if (page && at + by >= 0) this.pages = this.pages.toSpliced(at, 1).toSpliced(at + by, 0, page);
  }

  /** Moves the page behind the nearest of `before`. */
  moveBehind(id: string, before: string[]) {
    const pages = new Map(this.pages.map(page => [page.id, page]));
    this.pages = moveBehind([...pages.keys()], id, before).map(id => pages.get(id)!);
  }

  /** Turns the picture by a quarter to the right. It is then a new page, since a draft stores the picture of each page only once. */
  async turn(id: string) {
    const picture = await turned(this.#find(id)!.picture!), page = this.#find(id);
    if (!page) return;  // removed meanwhile, or turned already
    this.#change(id, {id: crypto.randomUUID(), picture, thumbnail: URL.createObjectURL(picture.thumbnail)});
    URL.revokeObjectURL(page.thumbnail);
  }

  /** A file that is still being opened stops after the page at hand. */
  remove(id: string) {
    URL.revokeObjectURL(this.#find(id)?.thumbnail ?? "");
    this.pages = this.pages.filter(page => page.id !== id);
  }

  clear() {
    for (const {id} of this.pages) this.remove(id);
    this.problems = [];
    this.title = "";
  }

  #find(id: string) { return this.pages.find(page => page.id === id); }

  #change(id: string, values: Partial<NewPage>) {
    this.pages = this.pages.map(page => page.id === id ? {...page, ...values} : page);
  }

  /** `page` stands for the file, and becomes its last page. Returns whether any page was opened. */
  async #open(file: File, {id, camera}: NewPage, instead: string): Promise<boolean> {
    if (!this.#find(id)) return false;  // removed while it waited
    const fail = (kind: Problem["kind"], missing?: number[]) => {
      this.problems = [...this.problems, {name: file.name, file: keyOf(file), kind, instead, missing}];
    };
    const missing: number[] = [];
    let some = false;
    try {
      for await (const {name, picture, number, of} of isPdf(file) ? opened(file) : [{name: file.name, picture: await openPicture(file.name, file), number: 1, of: 1}]) {
        const at = this.pages.findIndex(page => page.id === id);
        if (at < 0) return some;
        if (picture) {
          const page = {name, camera, picture, thumbnail: URL.createObjectURL(picture.thumbnail), pdf: null};
          if (number === of) this.#change(id, page);
          else this.pages = this.pages.toSpliced(at, 0, {...page, id: crypto.randomUUID()});
          if (!camera) this.title ||= file.name.replace(/\.\w+$/, "").slice(0, 120);
          some = true;
        } else {
          missing.push(number);
        }
        if (number < of) this.#change(id, {pdf: {number: number + 1, of}});
      }
      if (missing.length) fail(some ? "rest" : "damaged", missing);
    } catch (error) {
      if (!this.#find(id)) return some;
      console.warn(error);  // names no file
      fail(kindOf(error));
    }
    if (!this.#find(id)?.picture) this.remove(id);  // no page came last
    return some;
  }
}

/** The name is not enough: some phones call every photo the same. */
const keyOf = ({name, size, lastModified}: File) => [name, size, lastModified].join("/");

async function* opened(pdf: File) {
  for await (const {picture, ...page} of pdfPages(pdf)) {
    yield {...page, picture: picture && await openPicture(page.name, picture).catch(() => null)};
  }
}

function kindOf(error: unknown): Problem["kind"] {
  if (error instanceof LoadingError) return "loading";
  return error instanceof PdfError ? error.kind : "picture";
}

/** Whether the picture had better be taken again. */
export const isPoor = ({picture}: NewPage) => picture !== null && !["good", "small", "unsure"].includes(picture.verdict);
