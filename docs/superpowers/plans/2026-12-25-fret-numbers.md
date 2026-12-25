# Reading Fret Numbers and Choosing the Guitar's Line, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a sheet for several guitars the user chooses the line to play, also one that is written only as fret numbers (tablature).

**Architecture:** homr doesn't read tablature, but its scan tells where the bar lines are, and those of a tab staff are five spaces high. From them and the stored picture, code of our own straightens each tab staff, finds the numbers with a tiny neural network, and reads the rhythm from the stems and beams above. The result is stored beside the scan and becomes a line of its own in the score.

**Tech Stack:** as it is. The network has about 32,000 weights and runs in plain TypeScript in a worker. It is trained once, offline, with numpy. No new dependency in the app.

**Spec:** `docs/superpowers/specs/2026-12-22-sheet-music-reader-design.md`, sections "Rules for turning notes into steps" and on instruments. Reading tablature is new there; Task 6 adds it.

## Decisions to confirm

1. **Choosing the line.** The arrow beside the guitar button gets "Which line do you play?" with one entry for each line of a system, from top to bottom: "Line 1", "Line 2: fret numbers", "Line 3: fret numbers". The names printed at the left are not read. The choice is kept for the piece, and the yellow band moves to the chosen line, so it is easy to see which one it is.
2. **What is heard:** only the chosen line. A switch in the same menu, "The app also plays the other lines", is off at first.
3. **At first** the lowest line with ordinary notes is chosen, as today. Without one it is the first line of fret numbers.
4. **The neck shows the printed place** for lines with fret numbers, not a suggestion.
5. **Which tablature is a line of its own:** one with stems or beams above it. Without them it belongs to the notes above, as in many song books. Then its numbers only tell the neck where to press.
6. **Sheets that are in the library already** are read from the stored picture when they are opened, without a new scan. It takes about a second a page.
7. **What isn't certain is marked** like other doubts, with "!": a number the app isn't sure of, and a bar whose lengths don't add up. Both can be corrected with the pencil.
8. **Left out for now:** bends, slides, hammer-ons and vibrato are not played, only their notes. Muted strings (X) are shown but silent. Tablature with neither stems nor notes above has no rhythm and stays left out. Only standard tuning with six strings, no capo.

## What was tried first (2026-12-25)

- Two private photos of guitar pages, tried on this computer only. In both, all tab staves were found from the stored scan alone (8 and 3).
- Matching with drawn digits: 132 of 134 positions on the page it was adjusted to, but useless on the other, where the string lines go through the digits.
- A network trained for a minute on self-drawn digits: 145 of 146 numbers on the first page, about 86 of 100 on the second. Most of the rest there were bends and X. Wrong extra numbers came from repeat signs and bend arrows.
- Rhythm on the first page: 128 of 132 right. All 4 mistakes were missed dots. In two of these bars the length shows it; in the other two only the rest of the bar, or the line below, can tell.
- So these two pages have been used up for tuning. Task 6 needs a page that nothing was adjusted to.

## Global Constraints

- The "Global Constraints" of the earlier plans still hold: no private sheet, title or picture of one in the repository, tests, plans or reports; nothing sent; four languages; tests first; **ask before each push**. Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- A sheet without tablature is read, shown and played exactly as today, and nothing is loaded for it.
- `RawScan` is never changed. What is read from the tablature is stored for itself with a version number, and read anew when the version is raised, without losing corrections.
- The network is trained only on digits drawn from fonts with a free licence. The script, its seed and the list of fonts are in the repository.
- Strings are numbered 1 (high E) to 6 (low E), open strings as MIDI 64, 59, 55, 50, 45, 40.

## Review Focus

1. **A wrong line is worse than none:** if the number of bars doesn't fit the system, the line is marked in that system and never shifts the bars of the others. Task 3.
2. **String lines through the digits, blurred or curved pages.** Task 1.
3. **Lines come and go from system to system or page to page:** the chosen line rests where it is missing, and never jumps to another instrument. Task 3.
4. **Older pieces, backups and corrections** stay as they were. Task 4.
5. **What looks like a number and isn't:** repeat signs, "TAB", rests, bar numbers, bend arrows, pencil marks. Task 1.

## Files

```
tools/frets/train.py            draws digits and trains the network
app/src/frets/network.ts        the network, and its weights in network.bin
app/src/frets/staves.ts         finds and straightens the tab staves
app/src/frets/numbers.ts        numbers and X on the strings
app/src/frets/rhythm.ts         stems, beams, dots and rests
app/src/frets/read.ts           a page's tab lines, bar by bar
app/src/frets/worker.ts
app/tests/tablature.ts          draws made-up tablature for the tests
```
Changed: `score/types.ts`, `score/read.ts`, `scanner/tab.ts`, `timeline/timeline.ts`, `timeline/doubts.ts`, `practice/practice.svelte.ts`, `instruments/fingering.ts`, `instruments/InstrumentButton.svelte`, `settings/settings.svelte.ts`, the library's store and backup, help and texts.

---

### Task 1: Numbers on strings

**Interfaces, produced:**
```ts
// frets/staves.ts
export interface TabStaff { system: number; top: number[]; strip: Float32Array; width: number; scale: number; bars: number[] }  // ink from 0 to 1, 24 rows from string to string
export function tabStaves(raw: RawScan, picture: ImageData): TabStaff[];
// frets/numbers.ts
export interface Fret { string: number; fret: number | "X"; x: number; sure: number }
export function fretsOn(staff: TabStaff): Fret[];
```
- [ ] `tests/tablature.ts` draws staves with a list of numbers, in three fonts, with and without string lines through the digits, bent by up to a third of a space, blurred, with "TAB", repeat signs, rests, arrows and slurs.
- [ ] `staves.test.ts`: three tab staves in a system beneath one of notes; a staff whose bar line homr missed in one place; a page without tablature gives none.
- [ ] `numbers.test.ts`: every number from 0 to 24 on every string, in each font and with each kind of line; chords of 2 to 6 strings; "10 12 12 10" close together; two single digits "1 2" that are not 12; nothing at repeat signs, "TAB", rests and arrows.
- [ ] `train.py` with a held-out set of fonts: at least 99 % right on those. Commit `feat: reading fret numbers`.

### Task 2: Rhythm

**Interfaces, produced:** `rhythmOf(staff: TabStaff, frets: Fret[], meter: Meter): {bars: TabBar[]; stems: boolean}`, with `TabBar {notes: {frets: Fret[]; at: number; length: number; tied: boolean}[]; fits: boolean}` in ticks.
- [ ] `rhythm.test.ts`: quarters, halves, eighths, sixteenths and mixed beams; half beams on either side; dots beside stem and number; ties; whole, half and quarter rests, also at the start of a bar; a bar one dot short is completed if only one place is possible, else `fits` is false; without stems `stems` is false.
- [ ] Commit `feat: reading the rhythm above fret numbers`.

### Task 3: Lines in the score

**Interfaces, produced:** `PageScore.lines: {notes: Note[]; tab: boolean}[]`, `Note.place?: {string: number; fret: number}`, `Layout.systems[i].lines: {top: number; bottom: number}[]`. `joinPages(pages, gaps, {line})` gives the chosen line the row "R", the others "V1" and on.
- [ ] Tests: a page of notes and two tab lines gives three lines with the same bars; another number of bars marks the line there and leaves the others alone; a system without the third line has rests in it; tab without stems gives the notes above their places and is no line; a page without tablature is equal to today's in every field.
- [ ] Commit `feat: each guitar has a line of its own`.

### Task 4: Reading in the background, and storing

- [ ] `readPage` gets what was stored; a worker reads what is missing when a piece is opened or a scan ends. Until then the piece can be used as today, and the place stays when the lines come.
- [ ] Tests: an older piece gets its lines once and has them at once after a reload, also offline; a raised version reads anew and keeps the corrections; two tabs read it once; export and import keep it, and older versions can still open the file; a deleted page ends the reading.
- [ ] Commit `feat: fret numbers of stored sheets are read`.

### Task 5: Choosing the line

- [ ] `PieceSettings.line` and `others`; the menu as in decisions 1 to 3; the band, the start picture and "next lines" on a phone follow the chosen line; the neck takes `Note.place`; downloads as MIDI and MusicXML have all lines, the chosen one first.
- [ ] `guitar.spec.ts`: choosing line 2 changes names, neck, sound and band, and is kept after a reload; with one line there is no choice; the piano has none either; a correction in line 2 stays there.
- [ ] `sizes.spec.ts`: the menu fits at 320 px in four languages. Commit `feat: choose the line the guitar plays`.

### Task 6: The end

- [ ] Help says what is read of tablature and what isn't, instead of "Tablature is left out"; texts in de, fr and it; README and design.
- [ ] Type check, unit, browser and scan tests. Then the private pages, on this computer only. The first page must have at least 145 of 146 numbers and all bar lengths right or marked. A page that was never used before is counted once, and its result is reported as it is.
- [ ] One fresh reviewer, findings fixed test-first, a local preview for the user. **Ask before pushing.** Then a live check with a made-up sheet.
