// Export files. One is a zip: sheetcursor.json lists the pieces, and each has a folder with piece.json, its pictures and scans.
import {isEdit} from "../score/correct.ts";
import {soundPiece} from "../settings/settings.svelte.ts";
import {t} from "../text/i18n.svelte.ts";
import type {Library} from "./library.svelte.ts";
import type {PageRecord, PageState, WholePage, WholePiece} from "./types.ts";
import {unzip, zip, ZipError} from "./zip.ts";

// Format 2 has corrections, which the app of format 1 would drop without a word.
const APP = "SheetCursor", PLAIN = 1, CORRECTED = 2, LIST = "sheetcursor.json", PIECE = "piece.json";
const MOST_TEXT = 50e6;  // bytes of one JSON file; a scan has about a hundredth

/** The types of pictures by the ending of their file. For any other, piece.json has the type beside it. */
const TYPES: Record<string, string> = {jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", bmp: "image/bmp",
  avif: "image/avif", heic: "image/heic", heif: "image/heif"};
const OTHER = "picture";  // the ending of those

/** What is in a file that was read. The ids of the pages are made up. */
export interface Backup { pieces: WholePiece[] }

/** other: no export of this app. */
export class BackupError extends Error {
  override name = "BackupError";
  constructor(readonly kind: "damaged" | "newer" | "other") { super(kind); }
}

/**
 * An export that was read back. Left out are pieces that can't be read back, with their ids in `left`, and those that were
 * deleted meanwhile, in `gone`. Without any others there is no file. Rejects with a ZipError if it is too large for one file.
 */
export async function makeBackup(library: Library, ids: string[]): Promise<{file: Blob | null; left: string[]; gone: string[]}> {
  try {
    return {file: await checkedExport(library, ids), left: [], gone: []};
  } catch (error) {
    if (error instanceof ZipError) throw error;
    console.error(error);
  }
  await library.contentsOf([]);  // rejects if it isn't about single pieces
  const left: string[] = [], gone: string[] = [], others: string[] = [];
  for (const id of ids) {
    if (!(await library.pagesOf(id)).length) gone.push(id);  // every stored piece has pages
    else await checkedExport(library, [id]).then(() => others.push(id), () => left.push(id));
  }
  return {file: others.length ? await checkedExport(library, others) : null, left, gone};
}

async function checkedExport(library: Library, ids: string[]): Promise<Blob> {
  const file = await exportPieces(library, ids), {pieces} = await readBackup(file);
  ensure(pieces.length === ids.length);  // reading compares the pages with the list
  return file;
}

/** Rejects with a ZipError if it is too large for one file. */
export async function exportPieces(library: Library, ids: string[]): Promise<Blob> {
  const pieces = await library.contentsOf(ids), files: [string, Blob][] = [];
  const list = pieces.map(({piece: {title, pages}}, i) => ({folder: `piece-${i + 1}`, title, pages: pages.length}));
  files.push([LIST, json({app: APP, format: pieces.some(({pages}) => pages.some(({page}) => page.edits)) ? CORRECTED : PLAIN, pieces: list})]);
  pieces.forEach(({piece: {id, title, composer, tags, tempo, created}, pages, settings}, i) => {
    const {folder} = list[i];
    const about = pages.map(({page: {name, state, reason, checked, scan, edits, example}, picture, thumbnail}, i) => {
      const start = `page-${i + 1}`;
      const store = (file: string, data: Blob) => { files.push([`${folder}/${file}`, data]); return file; };
      return {
        name, state, reason, checked, pictureType: otherType(picture), thumbnailType: otherType(thumbnail),
        picture: store(`${start}.${endingOf(picture)}`, picture),
        thumbnail: store(`${start}.small.${endingOf(thumbnail)}`, thumbnail),
        scan: scan && store(`${start}.scan.json`, json(scan)),
        edits,
        example: example && store(`${start}.example.json`, json(example)),
      };
    });
    files.push([`${folder}/${PIECE}`, json({id, title, composer, tags, tempo, created, settings, pages: about})]);
  });
  return zip(files);
}

/** Reads and checks the whole file. Rejects with a BackupError, or with the browser's own error if it can't read the file at all. */
export async function readBackup(file: Blob): Promise<Backup> {
  try {
    const files = withoutFolder(await unzip(file));
    if (!files.has(LIST)) throw new BackupError("other");
    const list = await parse(files, LIST);
    if (list?.app !== APP) throw new BackupError("other");
    if (list.format > CORRECTED) throw new BackupError("newer");
    ensure([PLAIN, CORRECTED].includes(list.format) && Array.isArray(list.pieces) && list.pieces.length);
    const pieces: WholePiece[] = [];
    for (const {folder, pages} of list.pieces) {
      const piece = await pieceIn(files, `${folder}/`);
      ensure(piece.pages.length === pages);
      if (!piece.piece.title.trim()) piece.piece.title = file instanceof File && file.name.replace(/\.zip$/i, "").trim() || t("Untitled");
      pieces.push(piece);
    }
    ensure(new Set(pieces.map(({piece}) => piece.id)).size === pieces.length);
    return {pieces};
  } catch (error) {
    if (error instanceof BackupError || error instanceof DOMException) throw error;
    throw new BackupError(error instanceof ZipError && error.kind === "other" ? "other" : "damaged");
  }
}

/** Adds the pieces with the `chosen` ids, all or none. One whose id is in the library already becomes a copy. */
export async function importPieces(library: Library, backup: Backup, chosen: string[]): Promise<void> {
  const pieces: WholePiece[] = [];
  for (const whole of backup.pieces.filter(({piece}) => chosen.includes(piece.id))) {
    const pages: WholePage[] = [];
    for (const {page, picture, thumbnail} of whole.pages) pages.push({page, picture: await copyOf(picture), thumbnail: await copyOf(thumbnail)});
    pieces.push({...whole, pages});
  }
  await library.insert(pieces);
}

/** A picture that was read is a part of the file on the disk, and in a private window it would stay one. */
const copyOf = async (picture: Blob) => new Blob([await picture.arrayBuffer()], {type: picture.type});

/** Who unpacks a file and zips it again may get one folder around everything. macOS also adds files of its own. */
function withoutFolder(files: Map<string, Blob>): Map<string, Blob> {
  if (files.has(LIST)) return files;
  const lists = [...files.keys()].filter(name => name.split("/").length === 2 && name.endsWith(`/${LIST}`));
  if (lists.length !== 1) return files;
  const folder = lists[0].slice(0, -LIST.length);
  return new Map([...files].filter(([name]) => name.startsWith(folder)).map(([name, data]) => [name.slice(folder.length), data]));
}

async function pieceIn(files: Map<string, Blob>, folder: string): Promise<WholePiece> {
  const {id, title, composer, tags, tempo, created, settings, pages: about} = await parse(files, folder + PIECE);
  ensure(isText(id) && id && id !== "__proto__" && isText(title) && (composer === undefined || isText(composer)));
  ensure(Array.isArray(tags) && tags.every(isText) && Number.isFinite(tempo) && Number.isFinite(created));
  ensure(Array.isArray(about) && about.length);
  const pages: WholePage[] = [];
  for (const [i, page] of about.entries()) pages.push(await pageIn(files, folder, page, {id: `page-${i + 1}`, piece: id}));
  const piece = {id, title, ...(composer !== undefined && {composer}), tags, tempo, created, changed: created, exported: created,
    pages: pages.map(({page}) => page.id)};
  return {piece, pages, settings: soundPiece(settings)};
}

async function pageIn(files: Map<string, Blob>, folder: string, about: any, ids: Pick<PageRecord, "id" | "piece">): Promise<WholePage> {
  const {name, state, reason, checked, edits, picture, thumbnail} = about;
  ensure(isText(name) && STATES.includes(state) && (reason === undefined || isText(reason)) && typeof checked === "boolean");
  ensure(edits === undefined || isList(edits, isEdit));
  const scan = about.scan ? await parse(files, folder + about.scan) : null;
  ensure(!scan || isText(scan.homr) && Number.isFinite(scan.at) && isScan(scan.raw) && (scan.tab === undefined || isTab(scan.tab)));
  const example = about.example && await parse(files, folder + about.example);
  ensure(!example || isText(example.xml) && isSize(example.layout) && isList(example.layout.systems, isLine));
  return {
    page: {...ids, name, state, ...(reason !== undefined && {reason}), checked, scan: scan && {homr: scan.homr, raw: scan.raw, at: scan.at, ...(scan.tab && {tab: scan.tab})},
      previous: null, ...(edits?.length && {edits}), ...(example && {example: {xml: example.xml, layout: example.layout}})},
    picture: pictureIn(files, folder + picture, about.pictureType),
    thumbnail: pictureIn(files, folder + thumbnail, about.thumbnailType),
  };
}

const STATES: PageState[] = ["waiting", "ready", "failed", "empty"];
const isText = (value: unknown): value is string => typeof value === "string";
const isSize = (value: any) => value?.width > 0 && value.height > 0;
/** Only what is needed to show the page. The rest is kept as it is. */
const isScan = (raw: any) => isSize(raw) && isText(raw.xml) && Array.isArray(raw.timePrinted)
  && isList(raw.systems, system => areNumbers(system?.unit, system?.staves) && isList(system.edge, isEdge) && system.edge.length > 0)
  && isList(raw.heads, isHead) && (raw.far === undefined || isList(raw.far, isHead)) && isList(raw.barLines, line => areNumbers(line?.x, line?.system));
const isTab = (tab: any) => areNumbers(tab?.version) && isList(tab.lines, line => areNumbers(line?.system, line?.line, line?.top, line?.bottom) && typeof line.stems === "boolean" && isList(line.ends, end => end === null || areNumbers(end)) && (line.rests === undefined || isList(line.rests, bar => isList(bar, rest => areNumbers(rest?.x, rest?.at, rest?.length))))
  && isList(line.bars, bar => isList(bar, chord => areNumbers(chord?.x, chord?.at, chord?.length) && isList(chord.frets, isFret))));
const isFret = (one: any) => areNumbers(one?.string, one?.sure) && one.string >= 1 && one.string <= 6 && (one.fret === "X" || Number.isInteger(one.fret) && one.fret >= 0 && one.fret < 30);
const isHead = (head: any) => areNumbers(head?.x, head?.y, head?.staff);
const isEdge = (edge: any) => isList(edge, place => isList(place, areNumbers) && place.length === 2) && edge.length === 2;
const isLine = (line: any) => areNumbers(line?.top, line?.bottom) && isList(line.bars, areNumbers);
const isList = (value: unknown, sound: (item: any) => boolean): value is any[] => Array.isArray(value) && value.every(item => sound(item));
const areNumbers = (...values: unknown[]) => values.every(Number.isFinite);

const endingOf = (picture: Blob) => Object.keys(TYPES).find(ending => TYPES[ending] === picture.type) ?? OTHER;
const otherType = (picture: Blob) => endingOf(picture) === OTHER ? picture.type : undefined;
/** Nothing in a file can pass for a web page, or for an SVG, which can hold one. */
const safeType = (type: unknown) => isText(type) && /^image\/(?!svg)[\w.+-]+$/i.test(type) ? type : "";

function pictureIn(files: Map<string, Blob>, name: string, other: unknown): Blob {
  const data = files.get(name), ending = name.split(".").pop()!, type = ending === OTHER ? safeType(other) : TYPES[ending];
  ensure(data && type !== undefined);
  return data.slice(0, data.size, type);
}

const json = (value: unknown) => new Blob([JSON.stringify(value)]);

async function parse(files: Map<string, Blob>, name: string): Promise<any> {
  const data = files.get(name);
  ensure(data && data.size <= MOST_TEXT);
  return JSON.parse(await data.text());
}

function ensure(sound: unknown): asserts sound {
  if (!sound) throw new BackupError("damaged");
}
