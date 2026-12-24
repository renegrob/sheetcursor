// A stored piece as the practice screen needs it.
import type {Gap, Page, Piece} from "../practice/practice.svelte.ts";
import {pageOf} from "../scanner/layout.ts";
import type {Library} from "./library.svelte.ts";
import {hasNotes, StorageError, type PageRecord} from "./types.ts";

type About = Omit<Piece, "pages" | "gaps">;
type Notes = Pick<Page, "xml" | "layout">;

const notesIn = ({scan, example}: PageRecord): Notes => scan ? pageOf(scan.raw) : example!;

async function recordsOf(library: Library, id: string): Promise<{about: About; all: PageRecord[]}> {
  const record = library.pieces.find(piece => piece.id === id);
  if (!record) throw new StorageError("failed", undefined, "the piece is gone");
  const {title, composer, tempo} = record;
  return {about: {id, title, composer, tempo}, all: await library.pagesOf(id)};
}

/** What is stored about a piece, and the notes of the pages that have some. */
export async function notesOf(library: Library, id: string): Promise<{about: About; pages: (Notes & {id: string})[]}> {
  const {about, all} = await recordsOf(library, id);
  return {about, pages: all.filter(hasNotes).map(page => ({id: page.id, ...notesIn(page)}))};
}

/** When the notes of a page that was opened were read. */
const readAt = new WeakMap<Page, number | null>();

/**
 * The piece with the pages that can be practised, their `records`, and the `missing` others. closePiece() releases its pictures. `before` is
 * the piece as it was opened before: pages that didn't change stay the same objects, and all pictures keep their address.
 */
export async function openPiece(library: Library, id: string, before?: Piece): Promise<{piece: Piece; missing: PageRecord[]; records: PageRecord[]}> {
  const {about, all} = await recordsOf(library, id), records = all.filter(hasNotes), missing = all.filter(page => !hasNotes(page));
  const old = new Map(before?.pages.map(page => [page.id, page]));
  const notes = records.map(record => {
    const page = old.get(record.id);
    return page && readAt.get(page) === (record.scan?.at ?? null) ? null : notesIn(record);
  });
  const pictures = await Promise.all(records.map(({id}) => old.has(id) ? null : library.picture(id)));  // all, before the first address needs a release
  const pages = records.map((record, i): Page => {
    const page = old.get(record.id), number = all.indexOf(record) + 1;
    if (page && !notes[i] && page.number === number) return page;
    const next = {id: record.id, number, picture: page?.picture ?? URL.createObjectURL(pictures[i]!), ...(notes[i] ?? {xml: page!.xml, layout: page!.layout})};
    readAt.set(next, record.scan?.at ?? null);
    return next;
  });
  for (const {id, picture} of before?.pages ?? []) if (!pages.some(page => page.id === id)) URL.revokeObjectURL(picture);
  return {piece: {...about, pages, gaps: gapsOf(all)}, missing, records};
}

/** A page without staves leaves none: it is passed over. */
function gapsOf(all: PageRecord[]): Gap[] {
  return all.flatMap((page, i) => hasNotes(page) || page.state === "empty" ? [] :
    [{id: page.id, number: i + 1, before: all.slice(0, i).filter(hasNotes).length}]);
}

export function closePiece(piece: Piece) {
  for (const {picture} of piece.pages) URL.revokeObjectURL(picture);
}
