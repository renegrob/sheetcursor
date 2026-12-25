# Electric Guitar, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A guitar sheet is shown on a guitar neck and sounds like an electric guitar, clean or crunch.

**Architecture:** An instrument is a data record; `Practice` holds which one the piece has, and rows, player, bar and downloads ask that record, never a name. The neck is a view beside the keyboard. Which place it suggests is worked out once for the piece by a function without a screen. The guitar's recordings are outside the app's offline list and kept in a cache of their own.

**Tech Stack:** as it is (TypeScript, Svelte 5, Web Audio, Vitest, Playwright). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-25-electric-guitar-design.md`

## Global Constraints

- The "Global Constraints" of the two earlier plans still hold: no private sheet anywhere, four languages, colour never the only sign, credits, tests first, no local paths or private emails, **ask before each push and each download**.
- Guitar: strings E2 A2 D3 G3 B3 E4 (MIDI 40 45 50 55 59 64), frets 0 to 22, sounds 12 semitones lower than written. Names stay as written. The voice is not moved.
- The guitar's recordings are at most 3 MB together. Who only uses the piano downloads none of them.
- For the piano nothing changes: no other request, no other sound, the same screen except for the arrow beside its button.
- `midi(note)` stays the written pitch. Only what sounds and the neck use the lower one.

## Review Focus

1. **A chord that no hand can play** (a piano piece with ten notes, or two notes that exist only on the same string): as many as possible get a place, the rest only rings, nothing fails or hangs. Task 3.
2. **The connection breaks while the guitar's sound loads, or the browser keeps nothing:** simple tones and a message; no half set of recordings; the next opening tries again. Task 6.
3. **The instrument is changed while the piece plays, with the left hand chosen or the pedal down:** the beat goes on, all notes of the guitar sound, and the piano's choices are back after changing back. Tasks 2 and 6.
4. **Pages join while one practises, and only the later one has tablature:** the instrument on the screen doesn't change by itself. Task 2.
5. **An export with an instrument or sound that this version doesn't know:** the piece opens with the guess and the default. Task 2.

## Files

```
app/src/instruments/instruments.ts      the records, and the guess
app/src/instruments/fingering.ts        from notes to places on the neck
app/src/instruments/neck.ts             which frets are shown and where they are drawn
app/src/instruments/Neck.svelte         the view
app/src/instruments/InstrumentButton.svelte   switch, arrow and menu; takes over from the "Piano" switch in Controls.svelte
app/src/player/recordings.ts            loads the recordings of a sound; taken out of audio.ts
app/src/player/amplifier.ts             the crunch
app/public/sounds/guitar/               recordings, sounds.json, LICENCE.txt
```
Changed: `score/types.ts`, `score/read.ts`, `scanner/layout.ts`, `scanner/tab.ts` (tablature is reported), `practice/practice.svelte.ts`, `Practice.svelte`, `Controls.svelte`, `NoteRows.svelte`, `keys.ts`, `player/plan.ts`, `player/audio.ts`, `settings/settings.svelte.ts`, `scripts/service-worker.ts`, `sw.ts`, `download/midi.ts`, `download/musicxml.ts`, `help/topics.ts`, `help/Answers.svelte`, `settings/credits.ts`, the texts.

---

### Task 1: Listen first

A page on this computer only, in the folder beside the repository. Nothing of it is committed.

- [ ] Ask the user, then download from FreePats' GitHub releases: `EGuitarFSBS-direct-SFZ+FLAC-20220911.7z` (74 MiB, without an amplifier) and `EGuitarFSBS-clean-bridge-small-SFZ+FLAC-20260807.7z` (3 MiB, through one). Read the licence file in each.
- [ ] Cut about 25 single notes from each, E2 to D6, as `soundtools/pack.py` does for the piano: start at the attack, mono, 44.1 kHz, FLAC, equally loud. Print the total size; it must be at most 3 MB.
- [ ] A page plays the same made-up bars (single low notes, a power chord, a four-note chord, a melody up high) with: clean A (small bank), clean B (direct, with a soft amplifier), and crunch 1 to 3 (direct, more and more distortion).
- [ ] **Gate:** the user picks clean and crunch by ear. If one recording serves both, only that one ships. If no crunch is good enough, the rest is built with clean only, and "Sound" doesn't appear in the menu.

### Task 2: Instruments, the guess, and what is saved

**Interfaces, produced:**
```ts
// instruments/instruments.ts
export type InstrumentId = "piano" | "guitar";
export type SoundId = "upright" | "clean" | "crunch";
export interface Instrument { id: InstrumentId; sounds: SoundId[]; lower: number; hands: boolean; pedal: boolean }  // lower: semitones
export const INSTRUMENTS: Record<InstrumentId, Instrument>;
export function guess(pages: Pick<PageScore, "parts" | "tab">[]): InstrumentId;
// score/types.ts
PageScore.tab: boolean;  Layout.tab?: true;
// settings: PieceSettings gets
instrument?: InstrumentId; sounds?: Partial<Record<InstrumentId, SoundId>>;
// Practice gets
instrument: Instrument (get), setInstrument(id), soundId: SoundId (get/set)
```
- [ ] Tests in `read.test.ts` and `tab.test.ts`: `tab` is true when `withoutTablature` or `withoutTab` left something out, else false.
- [ ] `instruments.test.ts`: tab on the second of two pages → guitar; tab and a part with two staves → piano; no tab → piano; no pages → piano.
- [ ] `practice.test.ts`: the saved instrument wins over the guess; the guess isn't saved; `setPages` with a first tab page leaves the instrument; piano → guitar → piano brings back hands, pedal and rule; on the guitar `rows` has all hands' rows whatever `hands` is, and `pedalSpans` is empty; the sound is remembered for each instrument; `tryOut()` puts both back.
- [ ] `settings.test.ts`: unknown instrument or sound, or a sound of another instrument, counts as missing. `backup.test.ts`: both survive export and import.
- [ ] See them fail, implement, see them pass, `npm run check`, commit `feat: a piece has an instrument`.

### Task 3: Fingering

**Interface, produced:**
```ts
// instruments/fingering.ts
export interface Place { string: number; fret: number }   // string 0 is the thickest
export const STRINGS = [40, 45, 50, 55, 59, 64], FRETS = 22;
export function placesOf(midi: number): Place[];           // all, from the lowest fret
/** For each moment the notes that sound then, held ones too. The place of each note by its id; null: only rings. */
export function fingering(moments: {id: number; midi: number}[][]): Map<number, Place | null>;
```
Approach: for each moment all ways to give its notes different strings with the pressed frets at most 3 apart (a hand over four frets), the 40 cheapest kept; then the cheapest path through all moments (Viterbi). A way costs its frets a little, and the distance of the hand from the moment before more; a moment of only open strings leaves the hand where it was. A held note keeps its place, so ways that move it are out. If a moment has no way, notes are left out from the middle inwards until there is one.

- [ ] `fingering.test.ts`: C4 (60) has places B1, G5, D10, A15 and, on the low E, 20; 39 and 87 have none.
- [ ] The open chord E2 B2 E3 G#3 B3 E4 gets frets 0 2 2 1 0 0. The power chord F#2 C#3 F#3 gets 2 4 4.
- [ ] A scale from E4 up to E5 and back never moves the hand by more than 4 frets at once, and gets the same places when it is asked again.
- [ ] A held note keeps its place while others change. Two notes that exist only on the low string (40, 41 together): one place, one null.
- [ ] Ten notes at once, and 5,000 moments of four notes: a result in under 1 second, every place used once for each moment.
- [ ] Fail, implement, pass, commit `feat: places on the guitar's neck`.

### Task 4: The neck

**Consumes:** `placesOf`, `fingering`. **Produces:** `Neck.svelte` with props `{notes, step, places, style}` like `Keyboard.svelte`, and in `neck.ts` `fretsShown(places: Place[], phone: boolean): {from: number; to: number}`.

- [ ] `neck.test.ts`: on a large screen 0 to 12, or to the highest fret used; on a phone from the lowest to the highest used on the line, at least five frets, fret 0 only if an open string or fret 1 is used.
- [ ] Component test: the suggested place has the name and the class of a filled dot, the others are rings without a name; both are in the text for screen readers ("C, B string, fret 1"); an open string's dot is left of the nut.
- [ ] Implement in SVG: thin string on top, marks at 3 5 7 9 12 15 17 19 21, fret numbers below, no wider than its frets need, as with the keys. The colour is the right hand's blue; the rings are grey.
- [ ] Screenshots at 1280, 768 and 375 pixels, compared by eye. Commit `feat: the guitar's neck`.

### Task 5: On the practice screen

- [ ] Browser tests in `tests/guitar.spec.ts` with a made-up scan with a tab staff: it opens with the neck, one row "Guitar", without hands and pedal; `H` and `P` do nothing; `K` hides row and neck; the menu changes to the piano and everything of it is there; after a reload the choice is kept; a note below E2 shows "not on the neck"; the menu works with the keyboard alone.
- [ ] `InstrumentButton.svelte` as `PedalButton.svelte` is built (one button to the eye, `Menu`): groups "Instrument" and "Sound", the second only with more than one sound. A sound that isn't on the device shows its size.
- [ ] `Practice.svelte` shows Keyboard or Neck by the instrument. The remark "The places are a suggestion and can differ from the tablature." stands in the menu.
- [ ] At widths 1600, 1360, 1100, 680 and 360 the bar still fits (`sizes.spec.ts`). Commit `feat: choose the instrument`.

### Task 6: The sound

**Interfaces, produced:** `loadRecordings(folder: string): Promise<Recording[]>`; `Output.use(sound: SoundId): void`; `Player.soundMissing: boolean`; `amplifier(context: BaseAudioContext): {input: AudioNode; output: AudioNode}`.

- [ ] `plan.test.ts`: with the guitar, hand notes sound 12 lower and the voice doesn't; no note is held beyond its end.
- [ ] `audio.test.ts` with an `OfflineAudioContext`: the crunch has overtones that the clean one doesn't, and its loudness is within 3 dB; changing the sound while a note sounds ends that softly and stops no beat.
- [ ] `recordings.test.ts`: all or none of the files; after a failure the next `use()` tries again; what is kept isn't asked for again; without a cache it still loads.
- [ ] `scripts/service-worker.ts`: `sounds/guitar/` isn't in the list for every visitor, but `sw.ts` gets its files and SHA-256 as a second list. It answers for them from the cache `sheetcursor-sounds`, keeps what it downloads if it matches, and drops what no version lists any more. `activate()` leaves that cache alone.
- [ ] Browser tests in `offline.spec.ts`: a visit with only the piano asks for no guitar file; after a guitar piece was opened once, it plays its recordings offline and after an update of the app. In `guitar.spec.ts`: a cut-off download shows the message and simple tones.
- [ ] Commit `feat: the sound of an electric guitar`.

### Task 7: Downloads, help, credits, and the end

- [ ] `midi.test.ts`: programs 27 (clean) and 29 (overdriven), counted from 0, notes 12 lower, one track "Guitar", no pedal. `musicxml.test.ts`: written notes, `<transpose><chromatic>0</chromatic><octave-change>-1</octave-change></transpose>`, the instrument's name and MIDI program; valid against the schema as in part 2.
- [ ] Tour: `fits` leaves out "hands" and "pedal"; the topics "notes" and "room" get texts for the neck. Help: the sentence about the only instrument goes, one about the guitar comes. Credits for the recordings. All texts in de, fr and it.
- [ ] README and the main design are brought up to date.
- [ ] `npm test`, `npm run test:scan`; the private guitar page is imported on this computer only and looked through: every step has a plausible place.
- [ ] A review of the whole change by a fresh reviewer; findings fixed. A local preview for the user. **Ask before pushing.** Then the live check: first visit without guitar files, a guitar piece, offline.
