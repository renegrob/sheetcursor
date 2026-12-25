# Correcting Notes (Part 3), Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People put right what was misread, with the printed sheet in view, and the app shows them where a mistake is likely.

**Architecture:** homr's answer is never changed. Each page keeps a list of edits, and a plain function applies them to the notes after they were read and placed on the sheet. Steps, sound, neck, MIDI and MusicXML all come from those notes, so they follow without code of their own. An `Editing` object holds the picked note and turns buttons, keys and taps into edits; the screen changes at once and saving follows.

**Tech Stack:** as it is (TypeScript, Svelte 5, IndexedDB, Vitest, Playwright). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-22-sheet-music-reader-design.md`, sections "Practice" (the two marks), "Correcting", "Rules for turning notes into steps" (7, 8, 10), "Data", "Testing".

## Decisions to confirm

1. **How it works on the screen.** A pencil in the top bar (`E`) starts correcting. The controls at the bottom make room for the correcting bar; sheet, note names and keyboard or neck stay. You go to a place as always, tap a name to pick a note, and change it.
2. **Fastest way to a right pitch:** tap the key on the keyboard, or the place on the guitar's neck. With tablature you tap the printed fret, and the dot then stays on that string, also where the app would suggest another. Buttons and the up and down keys move the note by one step of the staff.
3. **A changed length moves what follows.** homr counts through a bar, so one wrong length shifts all later notes of that voice. They move along when it is put right. "Earlier" and "Later" do the same for a wrong rest. A deleted note leaves a rest.
4. **Repeats are corrected in the same bar as notes.** Its "Repeat" menu sets how often the passage you are in is played, from 2 to 8 times (your
   "4x"), and adds or removes the signs where a repeat starts and ends. Repeats are played by default since 2026-12-25; the menu says so if the
   playing order was set to "As printed".
5. **Ties can be set and removed.** The design doesn't mention them, but without this a tied note couldn't get another length.
6. **"Check this" marks** stand on pages that nobody has marked as checked, and go when you correct the place, say "This is right", or mark the page as checked. They find rhythm mistakes and notes with more than 5 ledger lines, nothing else.
7. **homr's own certainty isn't used for marks.** On the private guitar page it was at least 90% sure of 7 of the first 9 notes it read, and all 9 were wrong. Marks from it would look like a promise.
8. **Undo** takes back the last change in the piece, also after a reload. There is no redo.
9. **Left for later:** first and second endings, clefs, keys and time signatures; grace notes other than pitch and deleting; reading fret numbers from the tablature.

## Global Constraints

- The "Global Constraints" of the earlier plans still hold: no private sheet anywhere, nothing sent, four languages, colour never the only sign, tests first, no local paths or private emails, **ask before each push**. Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- `scan.raw` and `example` are never changed. A page without edits gives exactly the notes it gives today.
- Times are whole ticks, 10080 per quarter note.
- One database transaction per change, covering the piece and its pages. A failure leaves the library as it was, and the screen shows what is stored.
- All of it works with the keyboard alone and with fingers: targets of at least 44 px, no more lines at the bottom than the controls have at that width (4 at 320 px).
- Texts say "correct", never "edit the score". The app never says that a page has no mistakes.

## Review Focus

1. **Many changes in quick succession, or in two tabs:** none is lost or applied twice, and the screen doesn't jump back while saving. Tasks 4 and 5.
2. **Storage is full when a change is saved:** the change is taken back on the screen, and the reason is said. Task 5.
3. **A note tied over a bar line or a page break:** pitch, hand and deleting go for all of it, and one undo takes all of it back. Tasks 3 and 5.
4. **A corrected page is read again, moved, split off or exported,** also to a device with an older app: corrections stay with their reading, and an older app refuses the file instead of dropping them. Task 4.
5. **Bars with several voices, triplets or an upbeat:** only the note's own voice moves, and no time becomes negative or a fraction. Task 2.

## Files

```
app/src/score/correct.ts               the edits, and what they do to a page's notes
app/src/timeline/doubts.ts             the places to check
app/src/practice/editing.svelte.ts     the picked note, and what the buttons do
app/src/practice/EditBar.svelte        the correcting bar
app/tests/correcting.spec.ts
```
Changed: `score/types.ts`, `score/read.ts`, `score/places.ts`, `scanner/layout.ts`, `scanner/quality.ts`, `timeline/timeline.ts`, `library/types.ts`, `library.svelte.ts`, `open.ts`, `backup.ts`, `Opened.svelte`, `Pages.svelte`, `BackupHint.svelte`, `practice/practice.svelte.ts`, `Practice.svelte`, `NoteRows.svelte`, `Keyboard.svelte`, `Sheet.svelte`, `keys.ts`, `instruments/Neck.svelte`, `instruments/fingering.ts`, `instruments/neck.ts`, `help/topics.ts`, `help/Answers.svelte`, the texts.

---

### Task 1: Names for notes and bars that never change

An edit must find its note after an update of the app that reads scans better. So a note is named by its number in homr's raw answer, not by its place in what the app makes of it.

**Interfaces, produced:**
```ts
// score/types.ts
Note.source: number;     // which <note> of the raw XML it is, from 0; below 0: added by the user
Note.voice: number;      // of the staff, as in the XML; 1 if it says nothing
Bar.source: number;      // which <measure> of its part in the raw XML, from 0
Bar.ends: {part: number; staff: number; voice: number; end: number}[];   // was number[]
```
- [ ] `layout.test.ts`: `pageOf()` writes the number of each `<note>` and `<measure>` into the XML as `id="n12"` and `id="m3"`, before `withoutTab` leaves anything out. After a tab staff was left out, the notes keep their numbers. `raw.xml` is the same string as before.
- [ ] `read.test.ts`: `source` comes from that `id`, else from counting, as for the example. For the four sample pages `source` equals the index into `sure.notes`. Voices 1 and 5 of a two-staff part are kept; rests count for the `end` of their voice.
- [ ] `quality.ts` compares the longest voice of each staff; its tests stay as they are.
- [ ] See them fail, implement, `npm run test:unit`, `npm run check`. Commit `refactor: notes and bars keep the number they have in the scan`.

### Task 2: What an edit does

**Interfaces, produced:**
```ts
// score/correct.ts
export type Edit = {when: number} & (    // when: Date.now(), or 1 more than the last one if that is later; edits of one action share it
  | {kind: "pitch"; note: number; step: Note["step"]; alter: number; octave: number; string?: number}   // string: of the neck, 0 is the thickest
  | {kind: "length"; note: number; length: number}
  | {kind: "move"; note: number; by: number}
  | {kind: "hand"; notes: number[]; hand: "R" | "L"}
  | {kind: "tie"; note: number; start?: boolean; stop?: boolean}
  | {kind: "delete"; note: number}
  | {kind: "add"; note: Pick<Note, "source" | "at" | "length" | "part" | "staff" | "voice" | "step" | "alter" | "octave">; bar: number; push: number}
  | {kind: "repeat"; bar: number; start?: boolean; times?: number}   // what isn't given stays; times 0: no repeat ends here
  | {kind: "right"; note?: number; bar?: number});   // the user says so
export function correct(page: PageScore, edits: Edit[]): PageScore;   // a new page; the old one stays as it is
export const isEdit = (value: unknown): value is Edit;                // for imports
// score/types.ts
Note.hand?: "R" | "L"; Note.string?: number; Note.unsure?: true; Bar.right?: true;
// score/read.ts
export function readPage(xml: string, layout: Layout, edits?: Edit[]): PageScore;
```
Notes and bars are named by `source`. An edit whose note or bar isn't there does nothing.

- **length:** goes for the whole chord (same voice, start and length). Later notes of the voice in the bar, from the old end on, move by the difference, and so does the voice's `end`.
- **move:** the chord, its grace notes and all later notes of the voice in the bar. Never before the end of the note before it in that voice, or the start of the bar.
- **delete:** nothing else moves, and the voice's `end` stays.
- **add:** `push` moves the later notes of the voice first.
- **pitch** without a `string` forgets the one from before.
- **pitch**, **length**, **move** and **right** take `unsure` off their note. The bar's `length` is the latest `end`.
- `readPage` reads and places the page as today, then corrects it, then places it again with what is known by then and without `layout.steps`, whose times may no longer fit. Notes that start together share the place of the first that has one, and an added note without one stands evenly between its neighbours (rule 10).

- [ ] `correct.test.ts`, with the made-up pages of `tests/pieces.ts`:
  - no edits: deep-equal to the page; all four samples and "Für Elise" too.
  - quarter read for an eighth, then two eighths: after `length` the starts are 0, ½, 1 quarter, the bar is ½ shorter, and the other staff and the second voice haven't moved.
  - `move` by −1 quarter with half a quarter of rest before it moves by −½; by +¼ inserts a rest; a grace note goes along.
  - in a triplet all times stay whole numbers.
  - `delete` one of a chord, and a lone note; `add` with and without `push`, then `pitch` on the added note (`source` −1).
  - `repeat` with `times` 4 and 0, with `start` true and false, and one of them leaves the other as it was; an edit for note 9999 and bar 9999 changes nothing.
- [ ] `places.test.ts`: after a `move`, notes that now start together have one `x`, and places still grow within the bar; pages without edits have the same places as before.
- [ ] `isEdit` refuses unknown kinds, fractions, a `step` "H", an `alter` beyond ±2, `times` of 1 or above 8, and a `length` of 0 or less.
- [ ] Fail, implement, pass. Commit `feat: edits to the notes of a page`.

### Task 3: Corrected notes in the piece

**Consumes:** `Note.source`, `Note.hand`, `Bar.right`, `Note.unsure`.
**Produces:** `TimedNote.sources: {page: number; source: number}[]` (all printed notes of a tied one, `page` as an index of the piece's pages); `Page.edits?: Edit[]` in `practice.svelte.ts`.

- [ ] `timeline.test.ts`: `hand` "L" puts a note of the upper staff in row L, and does nothing to a voice; its place on the sheet stays. A note tied over a bar line and one tied over a page break list both sources.
- [ ] `fingering()` takes `string?: number` with each note and gives only that string's place, if the note is on it. `fingering.test.ts`: A2 goes to fret 5 of the low string instead of the open one; a second note fixed on the same string gets null; a string that doesn't have the note is ignored.
- [ ] `repeats.test.ts` needs nothing new; one test in `timeline.test.ts`: `times` 4 on `|: A B :|` gives A B four times in `repeated`, and signs added around B in A B C give A B B C.
- [ ] `midi.test.ts` and `musicxml.test.ts`, one test each: a page with a changed pitch, length and hand and with `times` 4 is written that way (`times="4"` in MusicXML; the left hand's staff has the note).
- [ ] `practice.test.ts`: `Practice` reads a page with its edits; a page whose edits changed is read again, the others aren't; the place stays.
- [ ] Commit `feat: a piece is played as corrected`.

### Task 4: Stored with the reading

**Interfaces, produced:**
```ts
// library/types.ts
PageRecord.edits?: Edit[]; PageRecord.previousEdits?: Edit[];
// Library
/** All or none. False if one of the pages has other edits by now than `before`, or another reading; then nothing is stored. */
saveEdits(changes: {page: string; read: number | null; before: Edit[]; after: Edit[]}[]): Promise<boolean>;   // read: scan.at, null for the example
```
- [ ] `library.test.ts`: saving counts as a change of the piece ("not backed up"), for the example too; `saveScan` moves `edits` to `previousEdits`, and `usePrevious` swaps them with the scans; `arrange`, `split` and `join` keep them; two libraries on one database: the second save with an old `before` gives false; two pages in one call are stored together or not at all.
- [ ] `backup.test.ts`: edits survive export and import. A file with edits has format 2, one without still has 1. Both are read; format 3 is "newer"; a page with something that isn't an edit makes the file "damaged". Previous readings and their edits aren't exported, as now.
- [ ] `open.test.ts`: `openPiece` gives each page its edits, and a page whose edits changed is a new object with the same picture address. `notesOf` has them too.
- [ ] `Pages.svelte`: "Read again" on a corrected page asks first: "Your corrections stay with the reading before. You can go back to it."
- [ ] Commit `feat: corrections are kept with their page`.

### Task 5: Editing

**Interface, produced:**
```ts
// practice/editing.svelte.ts
export class Editing {
  constructor(practice: Practice, save: (pages: {id: string; edits: Edit[]}[]) => void);   // the screen has changed already
  on: boolean;                              // starting pauses the music and shows the instrument, if there is one
  readonly note: TimedNote | null;          // the picked one; follows the step, in the same row if it can
  readonly emptyBar: number | null;         // a bar without notes that was tapped
  pick(note: TimedNote): void;
  setPitch(midi: number, string?: number): void;   // sounding; spelled with the key's sharps or flats, naturals without a sign
  stepBy(by: 1 | -1): void;                 // to the next line or space, with the key's sign
  setAlter(alter: -1 | 0 | 1): void;
  setLength(ticks: number): void;           // not for a tied note: canSetLength is false
  moveBy(by: 1 | -1): void;                 // to the next 16th of the bar, or to a start in another row if that is nearer
  setHand(hand: "R" | "L", wholeLoop?: boolean): void;   // wholeLoop: all of that note's row in the bars of the loop
  toggleTie(): void;                        // with the note of the same pitch that starts where it ends, also in the next bar
  remove(): void;
  addAbove(): void;                         // to the chord: the picked note, two steps higher
  addAfter(): void;                         // same pitch and length, right after it; pushes what follows by what the rest there lacks
  confirm(): void;
  readonly repeat: {from: number; to: number; times: number} | null;  // bars of the passage the place is in, if a repeat sign ends it and it has no endings
  setTimes(times: number): void;            // of that passage
  readonly startsHere: boolean; readonly endsHere: boolean;   // the signs of the bar the place is in
  toggleStart(): void; toggleEnd(): void;   // a new end: 2 times
  undo(): void; readonly canUndo: boolean;  // the newest `when` in the piece, on all its pages; goes there
  reset(page: string): void;                // back to the scan
}
```
`Opened.svelte` owns saving: it swaps the changed pages at once with `practice.setPages`, then calls `saveEdits` one after the other. While some are waiting, `look()` takes nothing over from the library; after the last one it does. On false it takes over what is stored and says "This page was changed in another tab." On an error it does the same with the reason from `reasonFor`.

- [ ] `editing.test.ts`:
  - pitch: in F major, key 70 gives B flat and `stepBy(1)` from A gives B flat; in D major, 66 gives F sharp; in C, 61 gives C sharp. On the guitar, 42 sounding gives F sharp 3 written, or F sharp 2 under a clef with an 8 below.
  - a note tied over a page break: one action, edits with one `when` on two pages, one `undo` takes both back.
  - `addAfter` before a rest of a quarter with an eighth pushes nothing; without a rest it pushes the later notes by its length.
  - `addAbove` in `emptyBar` gives a quarter at its start: B4 for the right hand, D3 for the left.
  - after `moveBy`, `remove` and `undo` the picked note is the same one, or the nearest that is left.
  - `repeat` is null outside, before a second start sign, and with endings; `setTimes(4)`; `toggleStart` and `toggleEnd` make a passage where there was none and take it away again; `setHand` for a loop of two bars leaves the other row and the bars around it.
  - `undo` after building `Editing` anew, as after a reload.
- [ ] `tests/correcting.spec.ts`: ten changes as fast as the keys repeat are all there after a reload; two tabs; a full storage takes the change back and says so.
- [ ] Commit `feat: correcting notes`.

### Task 6: The correcting bar

**Consumes:** `Editing`. `EditBar.svelte` stands in the place of `Controls.svelte` while `editing.on`.

```
  <  >   Bar 3, step 2     v  ^   b  =  #     whole half quarter 8th 16th 32nd  .  3     Earlier Later
  Left|Right (arrow: whole loop)   Tie   Add (arrow: to the chord, after it)   Delete   Repeat (menu)   Undo (arrow: back to the scan)   Done
```
- `NoteRows`: while correcting, struck and grace notes are buttons (`aria-pressed` for the picked one). `Keyboard` and `Neck` get `ontap?: (midi: number, string?: number) => void`, and then show a pointer; the keyboard shows one octave more on each side. Screen readers and the keyboard use the bar instead. On the neck each string and fret is a target; on a phone it shows frets 0 to 12 while correcting and scrolls sideways.
- Keys: `E` starts and ends, `Escape` ends; up and down change the pitch, `Delete` deletes, `Ctrl` or `Cmd` with `Z` undoes. Left, right, space, `L`, `M` and `T` do what they always do. Each change sounds the step, if the sound is on.
- Hiding the instrument ends correcting. A piece with only voices can be corrected without keyboard or neck.
- The menu "Repeat": "Bars 11 to 12 are played: 2x 3x 4x ... 8x" where there is a passage, "A repeat starts at this bar", "A repeat ends after this bar". Repeat signs that differ from the scan are drawn on the sheet at their bar line, with the number of times.
- "Back to the scan" asks first. `BackupHint` in the library also counts corrections made since its last suggestion, and says "New sheet music or corrections aren't backed up yet."

- [ ] `keys.test.ts`: the keys above, only while correcting, and never while someone types in a field.
- [ ] `correcting.spec.ts`: with a finger and with the keyboard alone: pick, tap a key, change a length, add, delete, undo, done; the names, the steps and the sheet's band follow; on the guitar a tap on fret 2 of the low string gives F sharp, and a tap on fret 5 of it puts the dot there. `E` while the music plays pauses it. The accessibility check of `sizes.spec.ts` covers the bar.
- [ ] `sizes.spec.ts`: at 1600, 1100, 680, 390 and 320 px and 844 x 390 the bar has no more lines than the controls, nothing is cut off, and the current line of the sheet is fully visible.
- [ ] Look at screenshots of 1280, 768 and 375 px for both instruments. Commit `feat: the correcting bar`.

### Task 7: Places to check

**Interfaces, produced:**
```ts
// timeline/doubts.ts
export interface Doubt { bar: number; note: TimedNote | null }                 // null: the bar doesn't add up
export function doubtsOf(t: Timeline, checked: (page: number) => boolean): Doubt[];   // in the order of the piece
// score/types.ts
Layout.far?: {bar: number; at: number; part: number; staff: number; low: boolean}[];  // steps with a printed head beyond 5 ledger lines
```
- **Bar:** a staff's longest voice differs from the time signature in force. Not the first and last bar of the piece, not without any time signature so far, not with `Bar.right`.
- **Note:** `pageOf` compares head heights, in half staff spaces above the lowest line: below −10.5 or above 18.5, the same in every clef, because homr's training left out what has more than 5 ledger lines. (In the usual clefs that is C1 and lower, C7 and higher, as in the design.) `readPage` sets `unsure` on the lowest or highest note of that step in that staff, before it corrects.

- [ ] **Measure first:** draw a page with Verovio, as `examples/fuer_elise.py` does, with every C, D and E from A0 to E2 in the bass clef and from C6 to C8 in the treble clef. Scan it with `npm run test:scan` and print the height of each head. If the limits don't part C1 from D1 and B6 from C7, move them so that all of C1 and lower and C7 and higher are marked, and write the numbers into `docs/step-0-findings.md`. If homr finds too few of the high heads, only low notes get marks, and the help says so.
- [ ] `doubts.test.ts`: a bar one eighth short in the left hand only; first and last bar; a bar after a time change; a guessed time signature counts; `right` for a bar and a note; checked pages; a corrected length takes the mark away, and a wrong one brings one.
- [ ] `layout.test.ts`: heads at −11 and 19 give `far` with the right part and staff on a page with a voice and a piano; with a staff missing in a line there is none for that line. The four sample pages have none.
- [ ] `Sheet.svelte`: a small sign with "!" at the top of the bar, or beside the note head, in the warning colour, with a name for screen readers; a tap goes there. In the top bar "3 places to check" goes to the next one, and starts again after the last. While correcting, "This is right" stands in the bar at such a place.
- [ ] `correcting.spec.ts`: a made-up scan with a short bar and a low head has 2 places; one is corrected and one confirmed; none is left after a reload, and the page still says "not checked yet".
- [ ] Help says what the marks find, that they miss about half of the wrong rhythms and all other wrong pitches, and that some marked places are right.
- [ ] Commit `feat: marks where a mistake is likely`.

### Task 8: Help, texts, and the end

- [ ] Tour topic "correcting", which changes nothing that is stored: it starts correcting, picks a note and ends. `tour.test.ts` checks that no edit is saved. `Answers.svelte`: "you can't correct them here yet" goes, the ways to correct and "How do I change a repeat?" come. All texts in de, fr and it.
- [ ] README, the main design ("Correcting", "Data", "Order of work") and the guitar design are brought up to date.
- [ ] At the same time: `npm run check`, unit tests, and the browser tests in two halves with their own output folders; then `npm run test:scan` alone. An edit in a made-up piece of 12 pages with 6,000 notes shows on the screen within 200 ms on this computer, with the neck too; if not, the places on the neck are worked out only for the page that changed.
- [ ] On this computer only: the private guitar page is corrected by its tablature from start to end, with 4x in the chorus. Note how many taps the first line takes; if it is more than three for each wrong note, say so to the user before going on.
- [ ] One fresh reviewer for the whole change, findings fixed test-first, then a local preview for the user. **Ask before pushing.** Then the live check: correct, reload, offline, update from the version before, export and import.
