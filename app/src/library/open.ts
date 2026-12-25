// A stored piece as the practice screen needs it.
import type {Gap, Page, Piece} from "../practice/practice.svelte.ts";
import {withTab} from "../frets/score.ts";
import type {Edit} from "../score/correct.ts";
import {pageOf} from "../scanner/layout.ts";
import type {Library} from "./library.svelte.ts";
import {hasNotes, StorageError, type PageRecord} from "./types.ts";

type About = Omit<Piece, "pages" | "gaps">;
type Notes = Pick<Page, "xml" | "layout">;

/** Nothing where there are none, as in a page that was never corrected. */
const corrections = (edits?: Edit[]) => ({...(edits?.length && {edits})});

const notesIn = ({scan, example}: PageRecord): Notes => scan ? withTab(pageOf(scan.raw), scan.tab) : example!;

async function recordsOf(library: Library, id: string): Promise<{about: About; all: PageRecord[]}> {
  const record = library.pieces.find(piece => piece.id === id);
  if (!record) throw new StorageError("failed", undefined, "the piece is gone");
  const {title, composer, tempo} = record;
  return {about: {id, title, composer, tempo}, all: await library.pagesOf(id)};
}

/** What is stored about a piece, and the notes of the pages that have some. */
export async function notesOf(library: Library, id: string): Promise<{about: About; pages: (Notes & Pick<Page, "id" | "edits">)[]}> {
  const {about, all} = await recordsOf(library, id);
  return {about, pages: all.filter(hasNotes).map(page => ({id: page.id, ...notesIn(page), ...corrections(page.edits)}))};
}

/** When the notes of a page that was opened were read. */
const readings = new WeakMap<Page, Reading>();
export const readingOf = (page: Page) => readings.get(page)?.at ?? null;

/** `tab`: the version that read its tablature. */
interface Reading { at: number | null; tab?: number }
const ofRecord = ({scan}: PageRecord): Reading => ({at: scan?.at ?? null, tab: scan?.tab?.version});

/** The page with other corrections, as openPiece() gives it once they are stored. */
export function withEdits(page: Page, edits: Edit[]): Page {
  const {edits: _, ...rest} = page, next = {...rest, ...corrections(edits)};
  readings.set(next, readings.get(page)!);
  return next;
}

/**
 * The piece with the pages that can be practised, their `records`, and the `missing` others. closePiece() releases its pictures. `before` is
 * the piece as it was opened before: pages that didn't change stay the same objects, and all pictures keep their address.
 */
export async function openPiece(library: Library, id: string, before?: Piece): Promise<{piece: Piece; missing: PageRecord[]; records: PageRecord[]}> {
  const {about, all} = await recordsOf(library, id), records = all.filter(hasNotes), missing = all.filter(page => !hasNotes(page));
  const old = new Map(before?.pages.map(page => [page.id, page]));
  const notes = records.map(record => {
    const page = old.get(record.id);
    const {at, tab} = ofRecord(record), known = page && readings.get(page);
    return known && known.at === at && known.tab === tab ? null : notesIn(record);
  });
  const pictures = await Promise.all(records.map(({id}) => old.has(id) ? null : library.picture(id)));  // all, before the first address needs a release
  const pages = records.map((record, i): Page => {
    const page = old.get(record.id), number = all.indexOf(record) + 1;
    if (page && !notes[i] && page.number === number && JSON.stringify(page.edits ?? []) === JSON.stringify(record.edits ?? [])) return page;
    const next = {id: record.id, number, picture: page?.picture ?? URL.createObjectURL(pictures[i]!), ...(notes[i] ?? {xml: page!.xml, layout: page!.layout}), ...corrections(record.edits)};
    readings.set(next, ofRecord(record));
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
