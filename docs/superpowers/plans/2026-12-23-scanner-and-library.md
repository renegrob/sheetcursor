# Scanner and Library (Part 2), Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People add their own sheets as photos, pictures or PDFs, the app reads them on the device, and they practise them from a library that they can organise, back up and download as MusicXML or MIDI.

**Architecture:** A library in IndexedDB holds pieces, pages and pictures. A queue sends waiting pages one by one to a web worker that runs unmodified homr in Pyodide, and saves its raw answer. Plain functions turn that answer into the MusicXML and `Layout` that part 1 already reads, so the practice screen hardly changes. A service worker makes the app work offline and gives it threads.

**Tech Stack:** As in part 1 (TypeScript 6.0.3, Svelte 5.63.0, Vite 8.4.5, Vitest 5.1.2, Playwright 1.66.1). Added to what ships: PDF.js (`pdfjs-dist` 6.5.438, as tried in the mock-up) and, from step 0, homr `36cd065`, Pyodide and ONNX Runtime Web as pinned in `proof/pins.json`. No library for storage, zip, MIDI or drag and drop.

**Spec:** `docs/superpowers/specs/2026-12-22-sheet-music-reader-design.md`, sections "Library", "Before the first scan", "Scanner", "Data", "Matching features to the device", "Hosting", "Licence and credits", "When things go wrong", "Testing".

## Decisions to confirm

1. **The app opens in the library** instead of straight in "Für Elise". The example is its first piece. The offer of the tour moves there; starting the tour opens the example. If someone deletes the example, Help can bring it back.
2. **Practising while pages are still being read:** a piece opens with the pages that are ready. A page that becomes ready joins by itself: its lines appear below the ones before it, and nothing on the screen moves. Until then its place says "Page 3 is being read". Playback that reaches such a place pauses there. If an earlier page is read again, your place, the loop and what you see stay the same.
3. **One reload:** threads need a reload the first time. The app does it when "Add sheet music" is opened for the first time, before any picture is chosen, not on the first visit.
4. **The scan test page goes away** at the end of this part, since the app can do it all. Its address leads to the app. The app downloads the scanner (about 200 MB) once per device, when the first reading is started and the size agreed to, not when "Add sheet music" is opened. Phones that have the test page's copy download it once more.
5. **MusicXML and MIDI are written from the notes the app plays**, with key, clefs and time signatures taken from the scan. The design said "from homr's MusicXML". The result for you is the same, but corrections from part 3 are then included without a second way of applying them.
6. **Tempo and pedal choices stay where they are** (in the browser's settings, by piece). They are part of an export, but changing them doesn't make a piece "not backed up".
7. **Left for later:** correcting notes and the "check this note/measure" marks (part 3; everything they need from the scan is stored now), importing MusicXML, a smaller OpenCV without FFmpeg.

## Global Constraints

- Everything in the first plan's "Global Constraints" still holds: no private sheet anywhere, nothing sent, interface words, four languages, colours, credits, ticks, tests first, exact versions, no local paths or private emails, **ask before each push**. Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Pictures and notes never leave the device except by the user's own export, download or share. Reports and errors never contain a file name.
- The scanner's files are downloaded only after the user agrees to the size shown. PDF.js is loaded only with the first PDF.
- homr stays unmodified and pinned. Its raw answer is stored as produced and never changed.
- One database transaction per change, covering the piece and its pages. A failure leaves the library as it was.
- Import never overwrites and checks the whole file before it changes anything.
- PDF pages are drawn at 200 dpi, at most 4000 pixels on the longer side. Photos are used as they are, turned upright, and scanned at 3200 pixels at most.
- Segmentation batch is 2 with a GPU. A GPU is used only if at least 99.5% of the trial's labels agree. The scan worker restarts after 10 pages.
- Every popup has a close button in its corner. Deleting always asks first.
- Browsers without JSPI, or with scanning off, keep every other feature.
- Test sheets: "Für Elise", the four sample pages in `proof/web/images`, and pictures and PDFs that tests make from them.

## Review Focus

1. **The tab dies or is closed in the middle of a scan:** pictures and finished pages are still there; the next visit opens normally and asks whether to go on. Tests in Tasks 3 and 7.
2. **Storage is full or blocked** (private window): a clear reason with the space needed, no half-saved piece, the example still works. Tests in Tasks 3 and 8.
3. **A PDF with a password, 0 readable pages, or 100 pages; a HEIC photo the browser can't open:** each is named with its reason, the other pictures stay. Tests in Task 5.
4. **Two tabs:** one scans, the other says so; deleting a piece in one tab while the other shows or scans it breaks nothing. Tests in Tasks 3 and 7.
5. **Pages that don't match each other** (one with a voice, the next without; no time signature on later pages; a tie or beam across the page break; a title page without staves): the piece still opens, and time runs on correctly. Tests in Tasks 1 and 7.

## Files

```
scanner/                          moves here from proof/: pins.json  build.py  make_loop.py  bridge.py  licences and credits of its parts
app/
  scripts/scanner-files.ts        Vite plugin: serves the built scanner files in development and tests, lists them for the app
  public/app.webmanifest  icons
  src/App.svelte                  which screen is shown: library or a piece, by the address (#piece/<id>)
  src/sw.ts                       service worker: offline copy of the app, headers for threads
  src/offline/isolate.ts          registers it; the one reload
  src/library/types.ts  database.ts  library.svelte.ts            pieces and pages, stored; what the library screen can do
  src/library/Library.svelte  PieceCard.svelte  PieceDialog.svelte  ImportDialog.svelte  Pages.svelte  Notices.svelte
  src/library/zip.ts  backup.ts   export files
  src/add/Add.svelte  Camera.svelte  Pictures.svelte               adding sheet music, in four steps
  src/add/picture.ts  sharpness.ts  pdf.ts
  src/scanner/protocol.ts  worker.ts  scanner.ts                   the worker and its interface
  src/scanner/device.ts  trial.ts  queue.svelte.ts                 what this device can do; pages one after the other
  src/scanner/layout.ts  heads.ts  quality.ts                      homr's answer -> Layout, places, "probably not read well"
  src/download/musicxml.ts  midi.ts
  tests/scan/*.spec.ts            real scans, run with `npm run test:scan`, not on GitHub
```

The mock-up has working versions of the scan, sharpness check, PDF pages, zip, MIDI and MusicXML. The controller hands an implementer the matching file as a reference for behaviour, not for style.

**All tests:** `npm test` as before, under a minute, with a stand-in scan worker. `npm run test:scan` scans for real (about 5 minutes) and runs on this computer before each push.

---

### Task 1: Pieces with several pages

**Files:** Modify `src/score/read.ts`, `types.ts`, `src/timeline/timeline.ts`, `src/practice/practice.svelte.ts` and their tests.

**Interfaces:** `Bar` gains `key: number | null` (fifths, only where printed) and `clefs: Clef[]`; `export interface Clef {staff: number; sign: "G"|"F"|"C"; line: number; octave: number}`. `TimedBar` gains `printed: Bar`, so that Task 9 finds key, clefs, repeats and endings.

- [ ] **Step 1: Failing tests** for what part 1 left open:
  - A later page without a time signature takes the one in force, also for its empty bars.
  - A tie across a page break joins, also when the bar before it was read too short.
  - A piece whose page 1 has a voice and two staves and page 2 only one staff: page 2's single part is "R", not a voice. A page with only a voice, between pages with voice and piano, is "V1" and not "R".
  - A part that is guitar tablature (C clef, under 1 pitch per bar, next to a part with real notes) is left out.
- [ ] **Step 2: Failing test:** key and clefs of the four sample pages' stored MusicXML, and of "Für Elise" with its clef change in the left hand.
- [ ] **Step 3:** Implement. Rows are decided for the whole piece: `readPage` returns part numbers, and `joinPages` names the rows.
- [ ] **Step 4: Failing test,** then the change: 5 seconds after a pause the audio context rests, and the next Play or step sounds without a delay you could hear (under 100 ms in the test). It saves the battery of phones.
- [ ] **Step 5:** `npm test`. Commit `fix: pieces with several pages`.

### Task 2: The scanner's files

**Files:** Move `proof/pins.json`, `build_site.py` (as `build.py`), `make_loop.py`, `web/bridge.py` to `scanner/`; create `app/scripts/scanner-files.ts`; modify what calls them in `proof/`, `.github/workflows/pages.yml`, `app/tests/server.ts`, `app/scripts/credits.ts`, `README.md`.

**Interfaces:** `scanner/build.py` writes `scanner/dist/<first 12 characters of the content's SHA-256>/<name>` and `scanner/dist/files.json`. Files that load each other by name stay together in one folder, whose address is made from the content of all of them: `pyodide/` with its packages, and `ort/`. Models, homr's code and `bridge.py` have an address each. `virtual:scanner-files` provides `{base: string; files: Record<string, {path: string; size: number}>; total: number}`. `base` is one setting (`SCANNER_BASE`, default `scanner/`), so the models can move to another host.

- [ ] **Step 1: Failing tests** in `scanner/test_build.py`: every file, or folder of files that belong together, sits at the address of its content; building twice gives the same addresses; changing `bridge.py` changes only its own address; the licences of homr, its models, Pyodide's packages and ONNX Runtime are there; the hash of each download is checked.
- [ ] **Step 2: Failing test** in `credits.test.ts`: a library that only a web worker uses is listed in `virtual:credits`, and one without a licence stops the build.
- [ ] **Step 3:** Implement. The scan test page keeps working from the new folder until Task 12; `proof/tests` pass.
- [ ] **Step 4:** The workflow copies `scanner/dist` to `site/scanner`. Commit `build: scanner files at addresses made from their content`.

### Task 3: The library's storage

**Files:** Create `src/library/types.ts`, `database.ts`, `library.svelte.ts` and tests, and `src/scanner/protocol.ts` with only the type `RawScan` from Task 6. Modify `src/settings/settings.svelte.ts` (`removePiece(id)`).

**Interfaces:** Produces:

```ts
export interface PieceRecord { id: string; title: string; composer?: string; tags: string[]; tempo: number; pages: string[];   // page ids in order
  created: number; changed: number; exported: number | null }
export type PageState = "waiting" | "ready" | "failed" | "empty";      // empty: no staves, skipped quietly
export interface Scan { homr: string; raw: RawScan; at: number }       // raw: the worker's answer, never changed (Task 6)
export interface PageRecord { id: string; piece: string; name: string; state: PageState; reason?: string; checked: boolean;
  scan: Scan | null; previous: Scan | null; example?: { xml: string; layout: Layout } }
// pictures are stored apart: { page: string; picture: Blob; thumbnail: Blob }
export class Library {
  readonly pieces: PieceRecord[];                                       // reactive, by title in the interface's language
  pagesOf(piece: string): Promise<PageRecord[]>; picture(page: string): Promise<Blob>; thumbnail(page: string): Promise<Blob>;
  add(title: string, pictures: { name: string; picture: Blob; thumbnail: Blob }[]): Promise<string>;
  update(id: string, values: Partial<Pick<PieceRecord, "title"|"tags"|"exported">>): Promise<void>;
  remove(ids: string[]): Promise<void>;
  saveScan(page: string, scan: Scan): Promise<void>; fail(page: string, state: "failed" | "empty", reason?: string): Promise<void>;
  usePrevious(page: string): Promise<void>;                              // swaps the scan and the previous one
  check(page: string, checked: boolean): Promise<void>;
  readonly temporary: boolean;                                          // nothing can be stored: pieces last for the visit
  readonly persistent: boolean | null;                                  // the browser's answer, null before it was asked
  arrange(piece: string, pages: string[]): Promise<void>;               // order; pages left out are deleted
  split(piece: string, pages: string[], title: string): Promise<string>; join(into: string, from: string): Promise<void>;
  addExample(): Promise<void>;
}
export class StorageError extends Error { kind: "full" | "blocked" | "failed"; needed?: number }
```

- [ ] **Step 1: Failing tests** in a real browser's IndexedDB, one database per test:
  - Add, read back after reopening, rename, tag, remove; removing a piece removes its pages, pictures and settings.
  - `arrange`, `split` and `join` move pages with their scans and "checked" marks; a piece left without pages is deleted.
  - A second scan keeps the first as `previous`; `usePrevious` swaps them.
  - A transaction that fails half-way (a faked quota error on the third picture) leaves nothing behind and gives `StorageError` "full" with the space needed.
  - Two `Library` objects on one database: what one changes, the other shows (`BroadcastChannel`). A scan saved to a page that was deleted meanwhile is dropped quietly.
  - The first start adds "Für Elise", checked; once deleted it stays away, until `addExample()`.
  - Without IndexedDB, pieces last for the visit, and `library.temporary` is true.
- [ ] **Step 2:** Implement `database.ts` as a thin promise layer (open, one transaction, get, list), with a version number for later changes.
- [ ] **Step 3:** After the first own piece, ask for persistent storage once; `library.persistent` tells the answer.
- [ ] **Step 4:** Commit `feat: a library stored in the browser`.

### Task 4: The library screen

**Files:** Create `Library.svelte`, `PieceCard.svelte`, `PieceDialog.svelte`, `Pages.svelte`, `Notices.svelte`, `tests/library.spec.ts`. Modify `App.svelte`, `Practice.svelte` (back button), `Help.svelte`, `Welcome.svelte`, `topics.ts`, the translations, `app/tests/app.ts`.

**Interfaces:** `#piece/<id>` shows a piece, anything else the library. The browser's back button works. `PracticeState` gets its `Piece` from `openPiece(library, id): Promise<{piece: Piece; missing: PageRecord[]}>`, with pictures as object addresses that are released on leaving. In this task only the example has notes; Task 6 adds scanned pages here.

- [ ] **Step 1: Failing Playwright tests:**
  - The app opens in the library with "Für Elise"; opening it, stepping, back button of the app and of the browser; reloading `#piece/fuer-elise` stays there; an unknown id leads to the library.
  - "⋯" menu: rename and tag, delete with a question. Tags in use filter the list. "Select" deletes or tags several.
  - Pages of a piece: move with buttons and by dragging (mouse and touch), delete, new piece from the selected pages, add another piece's pages, mark as checked.
  - "Not checked yet" shows on the card and in practice, with the button "Mark page as checked".
  - The two notices (your data, copyright) with the design's meaning; the words "fair use" appear nowhere.
  - The tour's offer in the library opens the example and starts the tour; with the example deleted, Help offers to bring it back.
  - All of it at 390×844 and by keyboard alone, in four languages, with nothing cut off (`sizes.spec.ts` gets the library as a screen).
- [ ] **Step 2:** Implement. Popups use `Dialog.svelte`. Buttons for scanning, export and downloads come with their tasks, not before.
- [ ] **Step 3:** Look at screenshots of 1440, 768 and 390. Commit `feat: the library`.

### Task 5: Adding sheet music

**Files:** Create `src/add/*` and tests, `tests/add.spec.ts`. Modify `package.json` (`pdfjs-dist`), `src/settings/credits.ts`.

**Interfaces:** Produces:

```ts
export interface Picture { name: string; picture: Blob; thumbnail: Blob; verdict: Verdict }
export type Verdict = "good" | "small" | "unsure" | "patchy" | "blurred" | "dark" | "empty";
export function measure(grey: Uint8Array, width: number, height: number): Sharpness;  export function judge(s: Sharpness): Verdict;
export async function* pdfPages(file: File): AsyncGenerator<{ name: string; picture: Blob; number: number; of: number }>;   // PdfError: "locked" | "damaged"
```

- [ ] **Step 1: Failing unit tests:**
  - `measure`/`judge` on `faehrmann-scan.png`: as it is "good"; blurred in the test by 1.5, 3 and 6 pixels it gets worse in this order and ends at "blurred"; one half blurred is "patchy"; reduced to 700 pixels wide it is "small"; darkened "dark"; a white page "empty"; with added grain the blurred one is not "good". The limits are the mock-up's: blurred 330, unsure 450, patchy 280, dark 80, pale 45.
  - `picture.ts`: a JPEG with a turned EXIF orientation comes out upright; a file the browser can't open gives a reason; the thumbnail is at most 320 pixels wide.
  - `pdfPages` on a two-page PDF that the test makes: 200 dpi, white background, names "x, 1", "x, 2"; a locked and a damaged one give their `PdfError`; a page of 5 m is limited to 4000 pixels; closing the window stops after the page at hand.
- [ ] **Step 2: Failing Playwright tests:** choose several pictures and a PDF together, sorted by name with numbers in order (2 before 10); a bad one shows its verdict in words and can be replaced, looked at in full size, or kept; reorder, remove; the title comes from the first file and can be changed; leaving asks before pictures are lost; "Add" makes one piece with waiting pages. With a faked camera, a computer shows the view and takes a picture; without a camera there is no such button; a touch device gets a file field that opens its camera app.
- [ ] **Step 3:** Implement. PDF.js loads by `import()` with the first PDF; its fonts, decoders and their licences ship with the app and are in the credits.
- [ ] **Step 4:** Commit `feat: add photos, pictures and PDFs`.

### Task 6: The scan worker

**Files:** Create `src/scanner/protocol.ts`, `worker.ts`, `scanner.ts`, `trial.ts`, `layout.ts`, `heads.ts`, `quality.ts` and tests, `tests/scan/pages.spec.ts`. Modify `scanner/bridge.py`, `openPiece` (Task 4), `tests/server.ts` (can send the headers for threads, as Task 10's service worker will).

**Interfaces:** Produces:

```ts
export interface RawScan { xml: string; width: number; height: number;           // of the scanned picture, in pixels
  systems: { edge: [[number, number], [number, number]][]; unit: number; staves: number }[];   // upper and lower edge at 9 places from left to right
  timePrinted: boolean[];                                                         // for each part: its first bar has a printed time signature, else homr guessed one
  heads: { x: number; y: number; staff: number; height: number }[] }             // height in half staff spaces above the lowest line
export interface Scanner { start(mode: Mode, progress: (done: number, total: number) => void): Promise<void>;
  scan(picture: Blob): Promise<RawScan>; stop(): void }                          // rejects with ScanError: "download" | "memory" | "failed" | "gpu"
export type Mode = "gpu" | "wasm";
export function pageOf(raw: RawScan): { xml: string; layout: Layout };           // what part 1 reads
export function doubts(raw: RawScan): "staves" | "bars" | null;                  // "probably not read well"
```

- [ ] **Step 1: Failing unit tests,** on raw answers of the four sample pages (made once by the controller, stored in `tests/pages/`):
  - `pageOf`: as many bars per line as the picture shows; bar lines grow from left to right and none lies on a note; `readPage(pageOf(raw))` works for all four; `faehrmann` agrees with part 1's checked layout within 1% of the width.
  - A time signature that homr guessed gets `print-object="no"` from `pageOf`. `readPage` knows it as guessed, and `joinPages` uses it only where none is in force yet: `mayer`'s guessed 3/4 on page 2 doesn't replace a printed 6/8 on page 1, alone it is used.
  - `heads.ts` groups heads into columns (closer than 1 staff space) and matches the steps of a bar to them in order; a step without a column keeps homr's place. On each sample page at least 95% of the steps lie within half a staff space of a head, and the report gives the number for each page.
  - `doubts`: "staves" when the number of staves changes between two systems; "bars" when more than a third of the bars, and at least 3, don't add up. None of the four pages has a doubt.
- [ ] **Step 2: Failing real-scan tests** (`npm run test:scan`): three sample pages give the same pitch, accidental, length, key and time as homr outside the browser (`faehrmann` is in `proof/tests/stored`; the controller makes the other two the same way); the number model is used (the time signature is read); a page with 2 in a batch asks for at most 2; a cut-off download resumes with the files it has; everything works offline afterwards; a wrong GPU result makes the trial fail.
- [ ] **Step 3:** Port `proof/web/worker.js` to TypeScript. Large files go into the cache `sheetcursor-scanner` by content address, so an app update keeps them; files no longer listed are deleted. The bridge also hands over systems and heads by wrapping `homr.main.parse_staffs`, without changing homr.
- [ ] **Step 4:** Commit `feat: read a page in the app`.

### Task 7: Device check and queue

**Files:** Create `src/scanner/device.ts`, `queue.svelte.ts` and tests, `tests/queue.spec.ts`. Modify `src/practice/practice.svelte.ts`, `Sheet.svelte`, `src/player/player.svelte.ts`, `Add.svelte`, `Library.svelte`, `Pages.svelte`, `Practice.svelte`, `src/player/awake.ts`.

**Interfaces:** `Device: { level: "practice" | "slow" | "full"; reason?: Reason; paused?: CrashNote }`. `Queue(library, scanner)` has `running: {page, number, of, secondsLeft} | null`, `start()`, `stop()`, `retry(page)`. Everything goes through `navigator.locks` ("sheetcursor-scan").

- [ ] **Step 1: Failing unit tests** with a stand-in scanner:
  - Pages are read one after the other in the order of the piece; each is saved before the next starts; the worker is renewed after 10 pages and after an error; stopping keeps waiting pages waiting.
  - One failed page doesn't stop the others. A page without staves becomes "empty" and is skipped in practice.
  - The GPU fails in the middle: the page is read again without it, and the next ones too.
  - The time estimate comes from the pages read so far on this device, and before the first one from its level.
  - Crash notes: one left over pauses scanning and asks; the same page twice in the same mode moves one mode down (GPU, no GPU, off); "try anyway" works; a note while another tab holds the lock is no crash.
  - Device levels from faked features: no JSPI, no GPU, a GPU that fails its trial, too little storage.
- [ ] **Step 2: Failing Playwright tests** with a stand-in worker: "Read again" and "Use the previous reading" in the list of pages; before the first download a notice gives the size and storage needed with "Start" and "Practise without scanning"; progress; the screen is kept on, or the user is asked to do so; practising page 1 while page 2 is read: page 2 appears below by itself, while stepping and while playing, and the current line stays at the same height on the screen, also when page 1 is read again and gets a different number of bars; closing and reopening the app in the middle asks whether to go on; a second tab says that another one is reading; without JSPI the button explains why and what helps.
- [ ] **Step 3: Failing unit tests** for `Practice.setPages(pages)`: with a page added at the end, step, loop, hands, tempo and what is sounding stay the same, and playback goes on into the new page; with an earlier page changed, step and loop stay on their page and bar, or on the nearest one left; at a page that isn't ready the player pauses, and Play goes on once it is.
- [ ] **Step 4:** Implement. A page with a doubt shows "Probably not read well. Taking the picture again may help." A failed page shows its reason, "Try again" and "Save the raw reading", a file for a bug report; the text beside it says that it contains the notes of the sheet.
- [ ] **Step 5:** Commit `feat: read pages in the background`.

### Task 8: Backup

**Files:** Create `zip.ts`, `backup.ts`, `ImportDialog.svelte` and tests, `tests/backup.spec.ts`.

**Interfaces:** `exportPieces(library, ids): Promise<Blob>`, `readBackup(file): Promise<Backup>` (throws `BackupError`: "damaged" | "newer" | "other"), `importPieces(library, backup, chosen): Promise<void>`. A file is `sheetcursor.json` (`{app: "SheetCursor", format: 1, pieces: [{folder, title, pages}]}`) and per piece a folder with `piece.json`, pictures and raw scans.

- [ ] **Step 1: Failing tests:** export and import of one piece, a selection and everything give back the same (title, tags, order, pictures byte for byte, scans, checked marks, tempo and pedal), without the previous scans; importing twice gives a copy and changes nothing else; picking some imports only those; pieces already there start unticked; a file cut off at 10 places, with a wrong checksum, with `../` in a name, from format 2, or of another program changes nothing and gives its reason; full storage while importing leaves the library as it was; the zip opens with Python's `zipfile`.
- [ ] **Step 2: Failing Playwright tests:** "Export", "Export everything" and "Import" with ticks; "not backed up" shows on the card and in the question before deleting, goes away after an export and comes back after a change; one suggestion for a backup after a scan, not blocking; the storage meter says "about"; a refused persistent storage is said.
- [ ] **Step 3:** Implement. Pictures are stored uncompressed in the zip. Phones that can share files get "Share" beside "Save".
- [ ] **Step 4:** Commit `feat: export and import pieces`.

### Task 9: MusicXML and MIDI files

**Files:** Create `src/download/musicxml.ts`, `midi.ts` and tests. Modify the piece's menu.

**Interfaces:** `musicXml(piece: {title; composer?; tempo}, t: Timeline, pedal: [number, number][]): string`, `midiFile(…same…): Uint8Array`.

- [ ] **Step 1: Failing tests:** each of "Für Elise" and the four sample pages, written and read back with `readPage`, has every note at the same time, pitch, length and row, with key, clefs, time signatures and repeats as scanned; the same for made-up cases: a tie over a bar line and a page break, triplets (with group marks), overlapping notes in one hand, an upbeat, grace notes, a length that is no single note value. Pedal marks are written as in playback. The MusicXML is valid against the 4.0 schema. The MIDI file, read by a small parser in the test, has one track per hand and one for the voice, joined ties, tempo and time signatures.
- [ ] **Step 2:** Implement. Neither file changes "not backed up".
- [ ] **Step 3:** The controller opens one file of each in a notation program, if there is one on this computer. Commit `feat: download as MusicXML and MIDI`.

### Task 10: Offline and threads

**Files:** Create `src/sw.ts`, `src/offline/isolate.ts`, `public/app.webmanifest`, icons, `tests/offline.spec.ts`. Remove `public/sw.js` (its clean-up moves into the new worker).

- [ ] **Step 1: Failing tests** with the server from `tests/server.ts`: after one visit the app, the example and its sounds work offline; a new version takes over on the next visit without mixing files of two versions and without a second reload; "Add sheet music" reloads at most once and comes back to the same window; `crossOriginIsolated` is true in the page and the scan worker; where the service worker is blocked, scanning runs on one thread; a browser with the oldest worker (`proof-`), with part 1's clean-up worker, or with the scan test page's worker gets the app, and other projects' caches stay; the app says "works offline" for scanning only when all files are stored.
- [ ] **Step 2:** Implement. The app's own files are stored per version, the scanner's by content (Task 6). Requests with `X-Direct` are left alone, and until Task 12 everything under `scan-test/`, which has its own service worker.
- [ ] **Step 3:** Commit `feat: works offline and scans with threads`.

### Task 11: Credits, help, languages, sizes

**Files:** Modify `credits.ts`, `About.svelte`, `Credits.svelte`, `Help.svelte`, `topics.ts`, translations, `sizes.spec.ts`, `README.md`, the design.

- [ ] **Step 1: Failing tests:** the credits have homr with its notice "Uses homr (https://github.com/liebharc/homr), licensed under AGPL-3.0", its extra permission, the model weights with their attribution and the note about the repackaged decoder, oemer, Polyphonic-TrOMR, relieur, Pyodide, NumPy, OpenCV with FFmpeg's sources, Pillow, typing-extensions, ONNX Runtime Web and PDF.js, each with its licence text, also offline. The README's list matches. Every pin in `scanner/pins.json` has an entry.
- [ ] **Step 2:** Help explains how to take a good photo, what the marks mean, and where data is stored. "What it can't do yet" is brought up to date.
- [ ] **Step 3:** All new screens in the size and contrast tests. Commit `feat: credits and help for the scanner`.

### Task 12: Retire the test page, documentation, release

- [ ] **Step 1: Failing test, then the move:** `/scan-test/`, its `credits.html` and the main address's old `credits.html` lead to the app; its service worker is replaced by one that deletes the `scan-test-` caches and goes away. `proof/` keeps the typesetting tests and the findings' scripts; what only the page needed is deleted, together with its tests, and the report names the test that now covers each.
- [ ] **Step 2:** README and design (decisions 1 to 6, and that part 2 is built). All tests in parallel, `npm run test:scan`, whole-branch review, one round of fixes.
- [ ] **Step 3:** **Ask the user before pushing.** Then check the live site: first visit, add a sample page, one reload, scan, offline, old scan test address.
- [ ] **Step 4: By hand, by the user:** the phone (take photos, order, scan, practise meanwhile, lock the screen), an own PDF, a backup from the computer to the phone. What isn't tested is named in the README.

## Order

1, 2 and 3 don't depend on each other. 4 needs 3; 5 needs 4; 6 needs 1 and 2; 7 needs 5 and 6; 8 needs 4; 9 needs 1 and 4; 10 needs 6; 11 and 12 come last. Tasks that touch the same files run one after the other.
