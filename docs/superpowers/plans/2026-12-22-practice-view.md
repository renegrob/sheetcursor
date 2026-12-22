# Practice View (Part 1), Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The first part of the real app: practise "Für Elise" in the browser, with the position on the sheet, note names, keyboard, stepping and playback, in four languages, with a short tour that shows how it works.

**Architecture:** Plain TypeScript modules turn MusicXML into notes, then into steps and sounds; they know nothing about screens. Svelte components draw what one `Practice` object holds. The built-in example goes through the same path as a scanned page: homr-style MusicXML plus a small layout file with the lines and bar lines of the picture. Part 2 only has to deliver these two things.

**Tech Stack:** TypeScript 7.1.2, Svelte 5.63.0, Vite 8.4.5, Vitest 5.1.2 in browser mode, Playwright 1.66.1 driving the installed Google Chrome, Web Audio, Node.js 26.15.1 (build only).

**Spec:** `docs/superpowers/specs/2026-12-22-sheet-music-reader-design.md`, sections "Practice", "Languages", "About and licences", "Colours", "Rules for turning notes into steps", "Parts of the app", "Licence and credits".

## Decisions to confirm

1. **Node.js** is needed to build the app; it is not on this computer. Version 26.15.1 from nodejs.org (35 MB) goes into a folder of its own, without administrator rights. The build tools come from npm, with exact versions and a lock file. Users of the app need none of this.
2. **Address:** the app gets the main address, `https://renegrob.github.io/sheetcursor/`. The scan test page moves to `https://renegrob.github.io/sheetcursor/scan-test/` until part 2 brings scanning into the app. Whoever used it before downloads its 200 MB once more there.
3. **What this part shows:** the app opens straight in "Für Elise". Library, adding sheets, the "page checked" button, MIDI and MusicXML downloads and offline use come in part 2; correcting and the "check" marks in part 3. No button for them is shown before.
4. **Tempo note:** a dotted quarter in 6/8, 9/8 and 12/8, otherwise as in the time signature, but never shorter than a quarter. So "Für Elise" (3/8) keeps "♩ = 72" with a click on every eighth, as in the mock-up.
5. **Loop** always goes through the chosen measures as printed, also in "with repeats" order.
6. **Playback pauses when the page is hidden**, because browsers slow down hidden pages and the beat would stumble. While playing, the screen is kept on.
7. **Introduction:** a help button "?" in the top bar, and on the first visit a slim line below it: "New here? Take a short tour." with "Start the tour" and a close button. It takes its own space, so it covers nothing, and it comes only until it is used or closed. The tour works the app's real controls while you watch.

## Global Constraints

- The approved mock-up's layout is kept: sheet on top, then the note names, the keyboard and the controls. Left hand left, right hand right.
- **No private sheet** (title, composer, notes, picture) in code, tests, reports, commit messages or agent prompts. Test music is "Für Elise", the four sample pages in `proof/web/images`, or made up.
- Nothing is sent anywhere. No fonts, scripts or sounds from other servers. Everything works under a subpath.
- Interface words: no "Speed", no percentage, no "Basic" or "Advanced", no "fair use". Tempo is "♩ = 70". Measures are called "bar" in English.
- Languages: English, German (Swiss spelling: "ss", «»; informal "du"), French ("vous"), Italian. The English text is the key; a missing translation shows in English.
- Middle C is C4 in every language. Do is always C: "Do, Re, Mi (Do = C)".
- Colours: right `#2458a6`, left `#a34a08`, voice `#0f766e`, warning `#9d174d`, band `#facc15`, text `#18181b`, quiet text `#5c5c66`, background `#f7f5f0`, surface `#ffffff`, panel `#efece4`. Small text has a contrast of at least 4.5. Colour is never the only sign.
- Every shipped library, recording and picture has a credits entry with its licence text. The app is AGPL-3.0.
- Musical time is a whole number of ticks, 10080 per quarter note. Never compare times as fractions.
- Test first. Tests check behaviour, don't overlap, and run in under a minute, in parallel.
- Exact versions in `package.json`; `npm ci` everywhere. `node_modules` and build results are not committed.
- No local paths, private email addresses or personal names in committed files. Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. **Ask the user before each push.**

## Review Focus

1. **Sound can't start** (blocked, or a recording fails to load): the band still moves, simple tones stand in, nothing hangs. Test in Task 7.
2. **Space bar while a button has the focus:** plays or pauses once, never also presses the button. Test in Task 9.
3. **Storage blocked** (private window): the app opens and settings last for the visit. Test in Task 9.
4. **The chosen hand has nothing at this place, or in the whole piece:** the row says "rest", stepping doesn't get stuck or fail. Tests in Tasks 3 and 5.
5. **Hands, tempo or order changed while playing:** it goes on from the same place, no note keeps hanging. Test in Task 7.

## Files

```
app/
  package.json  package-lock.json  tsconfig.json  vite.config.ts  playwright.config.ts  index.html
  scripts/credits.ts              Vite plugin: licences of the bundled libraries; fails if one is missing
  public/pieces/fuer-elise/       page-1.jpg  page-1.musicxml  page-1.layout.json  piece.json   (made by examples/fuer_elise.py)
  public/sounds/                  26 piano recordings and woodblock as .flac, sounds.json with the loop points
  src/main.ts  src/App.svelte  src/theme.css
  src/score/types.ts  read.ts  places.ts          MusicXML -> notes of a page; places on the picture
  src/timeline/timeline.ts  repeats.ts  steps.ts  beats.ts  pedal.ts
  src/player/plan.ts  player.ts  audio.ts  awake.ts
  src/practice/practice.svelte.ts                 the state of the practice screen, and what the controls do
  src/practice/Practice.svelte  Sheet.svelte  NoteRows.svelte  Keyboard.svelte  Controls.svelte  keyboard.ts  keys.ts
  src/settings/settings.ts  Settings.svelte  About.svelte  Credits.svelte  credits.ts
  src/help/tour.ts  topics.ts  Tour.svelte  Help.svelte  Welcome.svelte
  src/text/names.ts  i18n.svelte.ts  de.ts  fr.ts  it.ts
  tests/*.spec.ts                                 Playwright, the built app in Chrome
  tests/pages/faehrmann.layout.json               a scanned page with a voice, for tests only
```

Unit tests stand beside the module as `*.test.ts`. The mock-up's code is a reference for behaviour, not for style; the controller hands an implementer the parts named in a task.

**All tests:** `npm test` in `app/` runs type check, unit tests and Playwright at the same time.

---

### Task 1: An empty app that builds, is tested and gets published

**Files:** Create the files in the first two lines of the list, `src/main.ts`, `src/App.svelte`, `src/theme.css`, `tests/open.spec.ts`. Modify `.gitignore`, `.github/workflows/pages.yml`, `README.md`, `proof/web/sw.js`, `proof/drive.py`. Create `public/sw.js`.

**Interfaces:** Produces `npm run dev | build | test`. The build goes to `app/dist` and uses relative addresses (`base: "./"`). `credits.ts` provides `virtual:credits`: `{name, version, link, licence, text}[]`.

- [ ] **Step 1:** Install Node.js (decision 1) after comparing the checksum with nodejs.org's `SHASUMS256.txt`. Set `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`; both test runners use `channel: "chrome"`.
- [ ] **Step 2: Failing test** in `tests/open.spec.ts`: the built app, served from `/sheetcursor/`, has the title "SheetCursor", an `h1`, no console errors, and requests to its own address only.
- [ ] **Step 3: Failing test** in `scripts/credits.test.ts`: `creditsFor(["svelte"])` returns an entry whose `licence` is "MIT" and whose `text` contains "Permission is hereby granted"; `creditsFor(["no-licence"])`, for a fixture package without a licence file, throws an error that names the package.
- [ ] **Step 4:** Implement `creditsFor(packages: string[]): Credit[]`. The plugin collects the packages from the modules that end up in the bundle, so build tools are not listed.
- [ ] **Step 5:** In the workflow add `actions/setup-node` v7.2.0 (`8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`), then `npm ci`, `npm test`, `npm run build` in `app/`, and put together `site/`: `app/dist` at the top, `proof/site` as `scan-test/`.
- [ ] **Step 6: Failing test, then the move:** a browser that still has the old test page's service worker at the main address gets the app, also on the second visit; the old worker and its `proof-` caches are gone, and those of other projects stay. For this a small `app/public/sw.js` replaces the old worker, deletes the caches and unregisters itself. `proof/web/sw.js` gets the new prefix `scan-test-`. All tests in `proof/tests` still pass, served from `/sheetcursor/scan-test/`.
- [ ] **Step 7:** `npm test`. Expected: all pass. The README gets a section "The app" with these commands.
- [ ] **Step 8:** Commit `feat: an empty app with tests and credits`.

### Task 2: Reading a page of MusicXML

**Files:** Create `src/score/types.ts`, `read.ts`, `places.ts` and their tests, `public/pieces/fuer-elise/*`, `tests/pages/faehrmann.layout.json`. Modify `examples/fuer_elise.py`, `examples/test_fuer_elise.py`.

**Interfaces:** Produces:

```ts
export const TICKS = 10080;                       // per quarter note
export type Row = "R" | "L" | `V${number}`;       // V1 is the first voice
export interface Note { id: number; bar: number; at: number; length: number; row: Row; staff: number;
  step: "C"|"D"|"E"|"F"|"G"|"A"|"B"; alter: number; octave: number;
  tieStart: boolean; tieStop: boolean; graceTo?: number;   // graceTo: `at` of the note it leads to
  x: number | null }                              // 0..1 across the picture
export interface Meter { beats: number; beatType: number }
export interface Bar { length: number; meter: Meter | null;    // meter only where it is printed
  repeatStart: boolean; repeatEnd: number;        // times to play, 0 = no repeat
  endings: number[] }
export interface PageScore { bars: Bar[]; notes: Note[]; pedal: { bar: number; at: number; down: boolean }[] }
export interface Layout { width: number; height: number; systems: { top: number; bottom: number; bars: number[] }[] }  // 0..1; n+1 bar lines for n bars
export function readPage(xml: string, layout: Layout): PageScore;   // throws ScoreError with a reason
export const midi: (n: Pick<Note, "step"|"alter"|"octave">) => number;
```

- [ ] **Step 1:** `fuer_elise.py` writes `page-1.musicxml` with homr's comment `<!-- imgpos: X, Y -->` in every note (whole pixels of the 1600 pixel picture), `page-1.layout.json`, and `piece.json` reduced to `{title, composer, tempo, pages: ["page-1"]}`. Change its test first: 147 notes with a position, positions grow within each line and hand, 23 bars in 4 lines.
- [ ] **Step 2: Failing tests** in `read.test.ts`:
  - Für Elise: 147 notes, 93 R and 54 L, 23 bars; bar 0 is 5040 ticks long, bar 1 15120, bar 22 10080; first note E5 at 0, 2520 long; 14 pedal marks down and 14 up; lowest key 40, highest 88.
  - `faehrmann-scan.musicxml`: 22 bars; 41 V1 notes, two of them grace notes, and 218 R and L notes; the grace notes have length 0 and `graceTo` is the start of the next real note.
  - Small cases: a chord shares its `at`; `backup` and `forward` move the time; `divisions` changing in the middle; triplets (`divisions` 3) give 3360; a bar lasts as long as its longest staff, not the time signature; a bar with rests only keeps the length of its rests; an empty bar takes the time signature in force.
  - Rows (design rule 8): two staves are R and L; a single part with one staff is R; other parts are V1, V2 in order.
  - Endings: `<ending type="start" number="1">` without an end lasts to the repeat sign or to the next ending. homr writes such files.
  - Broken XML, and XML without a part, throw `ScoreError`.
- [ ] **Step 3: Failing tests** in `places.test.ts` for `placeSteps(page: PageScore, layout: Layout): PageScore`: notes with the same start get the middle one of their positions; positions within a bar always grow (at least 0.003 apart); a start without a position sits evenly between its neighbours; more bars than the layout has throws `ScoreError`.
- [ ] **Step 4:** Implement with `DOMParser`; `readPage` ends with `placeSteps`.
- [ ] **Step 5:** The controller makes `faehrmann.layout.json` with the mock-up's scanner and checks it by eye. It is only for tests.
- [ ] **Step 6:** Run `npm test` and `python -m pytest examples`. Commit `feat: read a page of MusicXML with places on the picture`.

### Task 3: Bars, repeats and steps

**Files:** Create `src/timeline/timeline.ts`, `repeats.ts`, `steps.ts` and their tests.

**Interfaces:** Consumes `PageScore`. Produces:

```ts
export interface TimedBar { start: number; length: number; number: number; page: number; barOnPage: number; meter: Meter }
export interface TimedNote extends Note { start: number; end: number; struck: boolean }  // bar: index in the piece
export interface Timeline { bars: TimedBar[]; notes: TimedNote[]; pedal: [number, number][] | null; repeated: number[] }  // repeated: bar indexes in playing order
export function joinPages(pages: PageScore[]): Timeline;
export type Order = "printed" | "repeats";
export interface Step { at: number; bar: number; pass: number; from: number; struck: TimedNote[]; held: TimedNote[]; grace: TimedNote[]; x: number }
// at: time in the chosen order; from: time as printed; pass: how often this bar came before
export function stepsOf(t: Timeline, order: Order, rows: Row[]): Step[];
export function samePlace(steps: Step[], old: Step | undefined): number;   // index of the same or the next place, 0 if there is none
```

- [ ] **Step 1: Failing tests for joining:** pages follow each other; a page without a time signature takes the last one in force; a piano-only first page joins a page with a voice by role; numbers start at 1, but a first bar shorter than its time signature is 0 (Für Elise: 0 to 22); without any time signature it counts as 4/4.
- [ ] **Step 2: Failing tests for ties:** a tie across a bar line and across a page becomes one struck note with the full length; a tie end without a start is a normal struck note.
- [ ] **Step 3: Failing tests for `playingOrder(bars: Bar[]): number[]`:** `|: A B :| C` gives A B A B C; no start sign repeats from the beginning or from the last repeat end; endings 1 and 2 give A B(1) A C(2); `times="3"` plays three times; a start sign without an end changes nothing; a second ending without the first plays once.
- [ ] **Step 4: Failing tests for steps:** Für Elise has 131 steps with both hands and 93 with R alone; a note still sounding is in `held`; a grace note is shown with its main note and adds no step; the same `x` whatever rows are shown; rows without notes give `[]`; `samePlace` finds the nearest later step when the rows change, and keeps the bar when the order changes.
- [ ] **Step 5:** Implement; run; commit `feat: timeline with repeats and steps`.

### Task 4: Beats and the sustain pedal

**Files:** Create `src/timeline/beats.ts`, `pedal.ts` and their tests.

**Interfaces:** Consumes `Timeline`. Produces:

```ts
export function beatTicks(m: Meter): number;       // the metronome's beat
export function tempoUnit(m: Meter): { ticks: number; note: "half" | "quarter" | "dotted-quarter" };   // decision 4; longer beats than a half count in halves
export function clicksOf(bars: TimedBar[]): { at: number; first: boolean }[];
export type PedalRule = "sheet" | "harmony" | "bar" | "bass";
export function pedalSpans(t: Timeline, rule: PedalRule): [number, number][];
export const defaultRule: (t: Timeline) => PedalRule;     // "sheet" with marks, else "harmony"
```

- [ ] **Step 1: Failing tests for beats:** 4/4 clicks 4 times, 6/8 twice, 3/8 three times, 2/2 twice, only the first in the bar is `first`; an upbeat of one eighth in 3/8 clicks once, not as `first`; the short last bar of Für Elise (one quarter) clicks twice. Tempo note: 6/8 dotted quarter, 3/8 quarter, 2/2 half.
- [ ] **Step 2: Failing tests for the pedal** (times in quarters here):
  - Für Elise, "sheet": 14 spans, the first `[2, 3.375]`, the last `[30.5, 31.875]`.
  - Für Elise, "harmony": 18 changes, at 0, 2, 3.5, 5, 8, 9.5, 11, 12.5, 14, 15.5, 17, 18.5, 21.5, 24.5, 26, 29, 30.5, 32.
  - Four bars of 4/4, C major three times and then G major: "harmony" gives `[0,8] [8,12] [12,16]`; "bar" gives one span per bar.
  - C major with the passing notes C D E C above it stays one harmony: `[0,8]`.
  - "bass" with C3 G3 B2 G3 in quarters: `[0,2] [2,4]`.
  - Voice notes never change the result.
- [ ] **Step 3:** Implement. Carry over the rules and their numbers from the mock-up's `pedal.js` unchanged, with ticks instead of fractions: 24 major and minor chords, cost of a change 0.5 at a bar line and 1.1 elsewhere, 0.35 for the root in the bass, at least every second bar, new bass below C3 at a bar line, "bass" not within an eighth after a change.
- [ ] **Step 4:** Run; commit `feat: metronome beats and pedal rules`.

### Task 5: The state of the practice screen

**Files:** Create `src/practice/practice.svelte.ts`, `src/settings/settings.ts` and their tests.

**Interfaces:** Consumes Tasks 2 to 4. Produces:

```ts
export interface Piece { id: string; title: string; composer?: string; tempo: number;      // quarter notes per minute
  pages: { picture: string; xml: string; layout: Layout }[] }
export type Hands = "both" | "right" | "left";
export class Practice {
  constructor(piece: Piece, settings: Settings);
  readonly piece: Piece; readonly timeline: Timeline; readonly steps: Step[]; readonly step: Step | undefined;
  readonly rows: Row[];             // what is stepped and played now
  readonly hasVoice: boolean;
  hands: Hands; piano: boolean; voice: boolean; order: Order;
  loop: { from: number; to: number } | null;     // bar indexes, both included
  sound: boolean; metronome: boolean; pedal: boolean; pedalRule: PedalRule; tempo: number;
  forward(): void; back(): void; goTo(page: number, x: number, y: number): void; toggleLoop(): void; nextHands(): void;
}
export class Settings {             // localStorage, or memory where that is blocked
  language: "auto" | "en" | "de" | "fr" | "it"; names: "auto" | "plain" | "german" | "solfege"; order: Order;
  forPiece(id: string): { tempo?: number; pedal?: boolean; pedalRule?: PedalRule };
  savePiece(id: string, values: { tempo?: number; pedal?: boolean; pedalRule?: PedalRule }): void;
}
```

- [ ] **Step 1: Failing tests:** starts with both hands, piano shown, voice hidden, printed order, sound on, metronome off, pedal on, tempo from the piece or 100.
- [ ] **Step 2: Failing tests:** `forward` and `back` stop at the ends; in a loop they go round between its bars; `toggleLoop` takes the current and the next bar; `nextHands` goes both, right, left; with the piano hidden both hands are stepped, and the choice returns with it; a hand without any notes leaves `step` undefined and nothing fails.
- [ ] **Step 3: Failing tests:** `goTo` picks the line nearest to `y`, then the step nearest to `x` in it; with an unknown page nothing changes. Changing hands, voice or order keeps the place.
- [ ] **Step 4: Failing tests for settings:** they survive a new `Settings`; a damaged entry counts as missing; with a storage that throws, values last for the visit.
- [ ] **Step 5:** Implement; run; commit `feat: state of the practice screen`.

### Task 6: Sheet, note names and keyboard

**Files:** Create `src/text/names.ts`, `src/practice/keyboard.ts` with tests; `Practice.svelte`, `Sheet.svelte`, `NoteRows.svelte`, `Keyboard.svelte`; `tests/practice.spec.ts`. Modify `App.svelte`, `theme.css`.

**Interfaces:** Consumes `Practice`. Produces `noteName(n, style: "plain"|"german"|"solfege", language): string`, `keysFor(notes: {step, alter, octave}[]): {midi, black, left, width}[]` (left and width as fractions of the keyboard; whole octaves from C to C), and the first screen that can be used.

- [ ] **Step 1: Failing tests for names:** plain: C♯, E♭, F𝄪 is written F♯♯; German: H, B, Cis, Es, As, Des, Fis; solfège: Do♯, Si♭, French "Ré", Italian "Re". A printed E♭ is never D♯. With the octave: "C4".
- [ ] **Step 2: Failing tests for the keyboard:** keys 40 to 88 give C2 to C7, 36 white and 25 black keys; no black key beyond the last C; every black key lies over the gap of its neighbours.
- [ ] **Step 3: Failing Playwright tests:**
  - The app shows the page, the band on the first note, "Right: E5", "Left: rest", and one highlighted key.
  - Tapping the sheet at bar 2 moves the band there, and the names are those of that bar.
  - The band lies within 1% of the page width of the note heads, for all 131 steps (checked against the positions in the MusicXML).
  - With the sample page and `faehrmann.layout.json` put in place of the example by Playwright's `route`: switching the voice on (through `Practice`, the button follows in Task 8) shows a voice row, also in bars where it rests.
  - A piece that can't be read shows its reason instead of an empty page.
- [ ] **Step 4:** Implement as in the mock-up. The band is as tall as the line of music, 3.6% wide and drawn as a multiplying layer; the sheet scrolls when the line isn't fully visible, without animation under `prefers-reduced-motion`. Struck notes are filled, held ones outlined. A white key is at most 1/4.5 as wide as it is long; the note rows line up with the keyboard. Highlighted keys show their name, with the sharp or flat below it if it is too wide.
- [ ] **Step 5:** Run; look at screenshots at 1440×900 and 390×844 next to the mock-up's. Commit `feat: sheet with position band, note names and keyboard`.

### Task 7: Playing

**Files:** Create `src/player/plan.ts`, `player.ts`, `audio.ts`, `awake.ts` and tests; `public/sounds/*`. Modify `practice.svelte.ts`.

**Interfaces:** Produces:

```ts
export interface Sound { at: number; until: number; midi: number; }                      // seconds from the start of the step
export function planStep(p: Practice, index: number): { notes: Sound[]; clicks: { at: number; first: boolean }[]; seconds: number; next: number | null };
export interface Output { now(): number; ready(): Promise<void>; note(s: Sound, at: number): void; click(first: boolean, at: number): void;
  volume(notes: boolean, clicks: boolean): void; silence(): void }
export class Player { constructor(p: Practice, out: Output); readonly playing: boolean; play(): Promise<void>; pause(): void; strike(): void }
export class AudioOutput implements Output { constructor(base: string) }
```

- [ ] **Step 1:** Take the 26 piano recordings, the woodblock and the loop points out of the mock-up's `sounds.js` into `.flac` files and `sounds.json` (`[{midi, file, loop?: [from, to]}]`), with a `LICENCE.txt` that names FreePats "Upright Piano KW" and the Versilian Community Sample Library, both CC0. All together at most 2.3 MB.
- [ ] **Step 2: Failing tests for `planStep`:** at 60 quarters a minute a quarter lasts 1 s; with the pedal a piano note rings until the pedal goes up, a voice note doesn't; the clicks up to the next step include those in long rests; before the first step of a loop the silent rest of its bar is counted; the last step ends with its bar, or goes back to the loop's start; the grace notes come just before their main note, 0.08 s each, and never before the step begins to sound at the start of the piece.
- [ ] **Step 3: Failing tests for `Player`** with a fake output and clock:
  - 200 steps without drift: the last planned time equals the sum of the lengths to 1 ms, although each timer comes 20 ms late.
  - Pausing calls `silence` once and plans nothing more. Playing again goes on from the same step; at the end it starts from the beginning.
  - Changing the tempo, hands or order while playing counts from the next step on; the place stays.
  - Muting changes the volume only, the plan stays. Stepping by hand strikes once, without clicks and without pedal.
  - An output whose `ready()` fails or never answers: after 1 s the band moves without sound, and the player says `silent`.
  - `visibilitychange` to hidden pauses.
- [ ] **Step 4:** Implement. Plan each step 60 ms ahead on the audio clock; two volume controls, for notes and clicks, before one limiter; the nearest recording is played faster or slower; the bar's first click is 1.33 times as fast. Until the recordings are loaded, or if they fail, a triangle tone stands in. `awake.ts` asks for a screen wake lock while playing and again when the page comes back; a refusal is ignored.
- [ ] **Step 5: Failing, then passing Playwright test:** Play moves the band through the first two bars in the right time (±15%), Pause stops it, and an analyser at the output finds sound; with the `sounds/` requests blocked it still plays.
- [ ] **Step 6:** Run; commit `feat: playback with metronome and sustain pedal`.

### Task 8: Controls

**Files:** Create `Controls.svelte`, `tests/controls.spec.ts`. Modify `Practice.svelte`.

**Interfaces:** Consumes `Practice`, `Player`. Everything visible goes through `t()` from Task 9; until then `t` returns its key.

- [ ] **Step 1: Failing Playwright tests,** all through roles and names, as a screen reader finds them: "Step back", "Play" (becomes "Pause"), "Step forward"; "Bar 0, step 1"; "Metronome"; "Tempo" slider from 30 to 200 whose text is "72 quarter notes per minute" and that shows "♩ = 72"; "Loop" with "bars … to …"; "Left", "Both", "Right"; "Voice" only when the piece has one; "Piano"; "Sustain pedal" with its choice of rules, where "as marked on the sheet" is offered only with marks; "Mute the notes".
- [ ] **Step 2: Failing tests:** hiding the piano hides rows, hands and keyboard together and gives the sheet the space; switches tell their state by `aria-pressed`; a loop shades its bars; choosing a loop end before its start moves the other end along.
- [ ] **Step 3:** Implement with the mock-up's icons and order. The slider is never beside the speaker. Every control is at least 44 pixels high.
- [ ] **Step 4:** Run; commit `feat: practice controls`.

### Task 9: Keys, settings, languages, credits

**Files:** Create `src/practice/keys.ts`, `src/text/i18n.svelte.ts`, `de.ts`, `fr.ts`, `it.ts`, `Settings.svelte`, `About.svelte`, `Credits.svelte`, `src/settings/credits.ts`, tests. Modify all components for `t()`.

**Interfaces:** Produces `t(english: string, values?: Record<string, string | number>): string`, `pickLanguage(choice, wanted: readonly string[]): "en"|"de"|"fr"|"it"`, `onKey(e: KeyboardEvent, p: Practice, player: Player): void`.

- [ ] **Step 1: Failing tests for the language:** `["de-CH","en"]` gives German; `["rm","fr-CH"]` French; `["ja"]` English; a choice wins; back to "auto" follows the browser again. Every text used by the app exists in all three translations (the test collects the `t("…")` calls), no translation is left over, and each keeps the `{values}` of its English text. German has no "ß" and no „“.
- [ ] **Step 2: Failing tests for keys:** the table in the design's "Keys", without `E` (part 3): arrows and `Page Up`/`Page Down`, `Space`, `L`, `H`, `K`, `V`, `M`, `T`, `P`. Nothing happens in a text field, with Ctrl, Alt or Meta held, or while a dialog is open. On a focused slider or list the arrow keys keep their normal use. `Space` on a focused button only plays or pauses.
- [ ] **Step 3: Failing Playwright tests:** settings hold "Note names", "Playing order", "Language", "About and licences"; changing the language changes everything at once and sets `<html lang>`; German starts with H and B, French and Italian with Do, Re, Mi, until the user picks; the choice is there after reloading, and the app also works with storage blocked; Escape closes a dialog and the focus returns to its button.
- [ ] **Step 4: Failing test for credits:** the credits contain Svelte with its licence text, Upright Piano KW, the VCSL woodblock, "Für Elise" (Mutopia Project, Stelios Samelis, public domain; page drawn with Verovio, font Leipzig under the SIL Open Font License), and the app's AGPL-3.0 with a link to the source and "without any warranty".
- [ ] **Step 5:** Implement; take the mock-up's translations over where the text is the same. The page asks for no font from outside: `"Atkinson Hyperlegible"` only if installed, else Verdana, sans-serif.
- [ ] **Step 6:** Run; commit `feat: keys, settings, four languages and credits`.

### Task 10: Help and the tour

**Files:** Create `src/help/tour.ts`, `topics.ts` and tests, `Tour.svelte`, `Help.svelte`, `Welcome.svelte`, `tests/tour.spec.ts`. Modify `App.svelte`, `Practice.svelte`, `settings.ts`, the translations.

**Interfaces:** Consumes `Practice`, `Player`, `Settings`, `t`. Adds `welcomed: boolean` to `Settings`. Produces:

```ts
export interface Topic { id: string; title: string; text: string;      // English keys for t()
  target: string;                                                      // the control it points at, as a data-tour name
  fits?(p: Practice): boolean;                                         // left out if false, such as the voice
  show(p: Practice, player: Player, wait: (seconds: number) => Promise<void>): Promise<void> }   // the demonstration
export const TOPICS: Topic[];
export class Tour { constructor(p: Practice, player: Player, topics?: Topic[]); readonly topics: Topic[]; readonly topic: Topic | null;
  start(id?: string): void; next(): void; back(): void; replay(): void; stop(): void }
```

Topics, in this order, each at most two short sentences and at most 8 seconds of demonstration:

| Topic | What it demonstrates |
|---|---|
| Your place on the sheet | the band moves over three steps, then jumps to another bar as if tapped |
| Step by step | three steps forward, one back |
| Note names and keys | two steps, with the rows and the keyboard marked |
| Play | plays two bars |
| Tempo and metronome | plays slower, with the click on |
| Left, both, right | switches through the three |
| Voice (only if there is one) | shows and hides it |
| Practise a passage | loops two bars once |
| Sustain pedal | the same bar without and with it |
| More room for the sheet | hides the piano and shows it again |
| Settings and keys | points at settings, names the main keys |

- [ ] **Step 1: Failing tests for `Tour`** with an output that makes no sound and a fake clock: `next` in the middle of a demonstration ends it at once and starts the next one; `back`, `replay` and `start("play")` do the same; `next` after the last topic ends the tour; a topic that doesn't fit is skipped and not in the list; **however the tour ends, place, hands, tempo, loop, switches and pedal are exactly as before, and nothing the tour changed is saved for the piece**; nothing plays on.
- [ ] **Step 2: Failing Playwright tests for the welcome line:** it is there on the first visit, moves the sheet down instead of covering it, takes no focus and blocks no key; "Start the tour" starts it; closing it or starting the tour makes it stay away after reloading.
- [ ] **Step 3: Failing Playwright tests for the tour:** a small card beside the marked control shows the text, "3 of 10", and "Back", "Next", "Show again", "Topics", "End tour"; it never covers the marked control; "Topics" lists all topics and jumps to the chosen one; `Escape` ends it, arrow keys go back and on; if the user presses any other control, the demonstration stops and the control does its job; the text is read out by screen readers (`aria-live="polite"`); without animation under `prefers-reduced-motion`.
- [ ] **Step 4: Failing Playwright test for help:** "?" with the name "Help" opens a window with "Start the tour", the list of topics, all keys, and what the app can't do yet: D.S., D.C. and coda jumps are not followed.
- [ ] **Step 5:** Implement. The demonstrations call the same methods as the controls. The button being shown is drawn as pressed for a moment, so that one sees where to press. Translate everything.
- [ ] **Step 6:** Run; commit `feat: help and a tour that demonstrates the app`.

### Task 11: Phones, tablets and accessibility

**Files:** Modify the components and `theme.css`. Create `tests/sizes.spec.ts`.

- [ ] **Step 1: Failing Playwright tests** at 1440×900, 1024×768, 768×1024, 390×844 and 844×390, each in all four languages: nothing is wider than the window; the sheet keeps at least a quarter of the height; play and step buttons are visible without scrolling; no button's text is cut off. The same with the welcome line, and with the tour's card at each topic.
- [ ] **Step 2: Failing tests for phones** (narrower than 680 pixels, or lower than 500): the sheet shows only the current line, as wide as the window; the keyboard shows only the octaves of the current line's notes; the hands are stacked, right above left.
- [ ] **Step 3: Failing test:** computed contrast of all visible small text is at least 4.5.
- [ ] **Step 4:** Implement; look at a screenshot of every size. Run; commit `feat: layouts for phones and tablets`.

### Task 12: Documentation and release of part 1

**Files:** Modify `README.md`, the design's "Order of work" and status line, `proof/web/index.html` (one link: "To the app").

- [ ] **Step 1:** README: what works, how to build and test, and the credits section with the same entries as the app. A test in `scripts/credits.test.ts` compares the names in both.
- [ ] **Step 2:** All tests of `app/`, `proof/` and `examples/` in parallel. Whole-branch review, one round of fixes.
- [ ] **Step 3:** **Ask the user before pushing.** Then check the live page: open, step, play, change the language, take the tour, and the scan test page still scans at its new address.
- [ ] **Step 4: By hand, by the user:** listen to playback with metronome and pedal on the computer, take the tour, and try both on the phone. Everything not tested is named in the README.
