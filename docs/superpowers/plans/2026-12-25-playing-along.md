# Playing Along with a MIDI Keyboard (Part 4), Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With a MIDI keyboard connected, the app hears what you play. It either waits until you have pressed the right keys, or keeps the tempo and shows afterwards what you missed.

**Architecture:** `Midi` turns the browser's messages into "key down", "key up" and "pedal". Two plain checkers know nothing of screen or browser: one for a step, one for a stretch of time. A `PlayAlong` object connects them with the steps and the player, and gives the screen one small record of what was right, missed and wrong. The player gets a count-in, plays only what the user doesn't, and tells when each step is heard.

**Tech Stack:** as it is (TypeScript, Svelte 5, Web Audio, Vitest, Playwright), and the browser's Web MIDI. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-22-sheet-music-reader-design.md`, sections "Playing along later", "Practice" and "Rules for turning notes into steps". It asks for a short design of this part first: that is the next section.

## Decisions to confirm

1. **Where it is.** A new button beside the hands, "Play along" (`A`), with an arrow for its menu. The first press makes the browser ask for permission. Nothing is asked before. The button is there only for the piano, and only where the browser can do it.
2. **Wait for me** (the default). The place moves on by itself once all notes of the step are down together. A chord may be rolled if the keys stay down or the pedal holds them. A wrong key turns red and must go up again before it goes on, so that pressing everything doesn't help. The arrow keys skip a step.
3. **Keep the tempo.** Play gives one bar of clicks first, then the music goes on whatever you do. A key counts if it comes within a quarter of a second before or after its time. What was missed or wrong is marked on the sheet, and "8 places to look at" goes from one to the next. How early or late a key was isn't shown.
4. **Only the chosen hand is checked:** Left, Both or Right, as set now. The app plays the other hand if you want, and the voice if it is shown. In "Wait for me" it plays them from step to step, right after your keys.
5. **Your own keys make no sound in the app,** because most pianos have their own. A switch in the menu turns it on for keyboards without sound.
6. **Right gets a tick, wrong a cross,** and light colours, while the hands keep their full ones. A wrong note is also named, "D4", because it may lie outside the keys on the screen.
7. **Grace notes** may be played or left out. Notes that are held on need no second press.
8. **Nothing you play is stored or sent.** The marks go when you start again, close the piece or switch playing along off. Only the choices in the menu are kept.
9. **In two rounds:** after Task 4 "Wait for me" is complete. Then you try it on a real keyboard, and it can be published, before the second mode is built.
10. **Left for later:** a history of your progress, early and late, loudness, guitars with MIDI, playing in another octave, and correcting notes from the MIDI keyboard.

## What was tried first (2026-12-25)

- Chrome 159 on Linux: the live site gets access to MIDI, with and without the headers that the scanner needs. A message sent through the system's own port was in the page after 0.1 to 0.3 ms.
- On Linux there is always a port "Midi Through Port-0", so a port is no proof of a keyboard.
- Playwright must allow both `midi` and `midi-sysex`; with `midi` alone Chrome refuses. The app itself never asks for `sysex`.
- From documentation, not tried: [Chrome 43 and Edge 79 on, Firefox 108 on](https://developer.chrome.com/blog/web-midi-permission-prompt), each after the user allows it. [Safari can't](https://caniuse.com/webmidi), nor can Firefox on Android; Chrome on Android can. Firefox asks by offering a small add-on.

## Global Constraints

- The "Global Constraints" of the earlier plans still hold: no private sheet anywhere, nothing sent, four languages, colour never the only sign, tests first, no local paths or private emails, **ask before each push**. Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- With playing along off, everything is as today: the same steps, sounds, places and button order.
- `requestMIDIAccess()` is called only after the user pressed "Play along", and never with `sysex` or `software`.
- Checked are notes that sound at the pitch of the key, as MIDI numbers. Rows beginning with "V" are never checked.
- `WINDOW = 250` milliseconds to each side. `COUNT_IN` = one bar.
- Colours: right `--good: #166534` on `#dcfce7`, wrong and missed `--wrong: #b91c1c` on `#fee2e2`. Each with its sign, ✓ or ×.
- Targets of at least 44 px, and no more lines at the bottom than the controls have today at that width (4 at 320 px).
- Texts say "right", "wrong" and "missed", never "error", "score" or a percentage.

## Review Focus

1. **The keyboard is unplugged, switched off or connected late:** no key hangs as pressed, the app says what is missing, and it goes on by itself once the keyboard is back. Tasks 1 and 3.
2. **The same note twice in a row, or a key still down from the step before:** it must be pressed anew, and a key that is held over legato is never wrong. Task 2.
3. **The sheet was misread:** the user can skip on, and on a page that isn't checked the app says that the sheet may be wrong, not the player. Task 3.
4. **Something changes while playing along:** hand, loop, tempo, instrument, a page that joins, a correction, the tour. No old mark stands at another note, and checking goes on from the new place. Tasks 3 and 6.
5. **Sound that comes late, as with Bluetooth headphones:** the time counts at which the music is heard, not when it was planned. Task 5.

## Files

```
app/src/midi/messages.ts            bytes into key events
app/src/midi/midi.svelte.ts         access, connected keyboards, keys that are down
app/src/along/step.ts               has this step been played?
app/src/along/time.ts               which key belongs to which note, in time
app/src/along/along.svelte.ts       connects keys, steps and player
app/src/along/AlongButton.svelte    the button and its menu
app/src/text/spelled.ts             a MIDI number as a note in a key (moved from editing.svelte.ts)
app/tests/midi.ts                   a keyboard for the browser tests
app/tests/along.spec.ts
```
Changed: `player/plan.ts`, `player/player.svelte.ts`, `player/audio.ts`, `practice/practice.svelte.ts`, `practice/editing.svelte.ts`, `Practice.svelte`, `Controls.svelte`, `Keyboard.svelte`, `NoteRows.svelte`, `Sheet.svelte`, `Icon.svelte`, `keys.ts`, `settings/settings.svelte.ts`, `theme.css`, `help/topics.ts`, `help/Answers.svelte`, the texts.

---

### Task 1: Hearing the keyboard

**Interfaces, produced:**
```ts
// midi/messages.ts
export type KeyEvent = {kind: "down" | "up"; midi: number; time: number} | {kind: "pedal"; down: boolean; time: number};  // time: of performance.now()
export function keyEventOf(data: Uint8Array, time: number): KeyEvent | null;   // null: anything else
// midi/midi.svelte.ts
export type MidiState = "off" | "asking" | "refused" | "none" | "ready";       // none: allowed, but no keyboard is connected
export class Midi {
  static get possible(): boolean;             // the browser has requestMIDIAccess
  get state(): MidiState;
  get names(): string[];                      // of the connected keyboards
  get down(): ReadonlySet<number>;            // keys that are down now, on any of them
  get pedal(): boolean;
  start(): Promise<void>;                     // asks the browser; again after "refused"
  listen(heard: (event: KeyEvent) => void): () => void;
  close(): void;
}
```
All inputs are listened to together, except those whose name begins with "Midi Through".

- [ ] `messages.test.ts`: `[0x90, 60, 64]` is down 60 and `[0x80, 60, 0]` is up 60, on all 16 channels; `[0x90, 60, 0]` is up; `[0xB0, 64, 127]` and `[0xB0, 64, 0]` are the pedal down and up, with 64 as the lowest value for down; `[0xFE]`, `[0xF8]`, `[0xB0, 1, 9]` and an empty message are null.
- [ ] `midi.test.ts`, with a made-up `requestMIDIAccess`: only "Midi Through Port-0" gives `none`; a keyboard that is connected later gives `ready` with its name; taking it away while 60 is down reports up 60, and the pedal up, and gives `none`; the same key on two keyboards is up only when both let go; a refusal gives `refused`, and a second `start()` asks again; after `close()` nothing is heard; `start()` twice at once asks once; the call has no `sysex`.
- [ ] See them fail, implement, `npm run test:unit`, `npm run check`. Commit `feat: hearing a MIDI keyboard`.

### Task 2: Has this step been played?

**Interfaces, produced:**
```ts
// along/step.ts
export interface Asked { notes: ReadonlySet<number>; allowed: ReadonlySet<number> }   // allowed: grace notes
export function askedOf(step: Step, mine: Row[], sounds: (note: TimedNote) => number): Asked;
export interface Played { right: ReadonlySet<number>; missed: ReadonlySet<number>; wrong: readonly number[] }  // MIDI numbers; wrong: in the order played
export class StepCheck {
  constructor(asked: Asked, pedal: boolean);
  hear(event: KeyEvent): void;
  get played(): Played;        // missed is always empty here
  get done(): boolean;         // all notes sound together, and no wrong key is down
}
// text/spelled.ts
export function spelled(midi: number, fifths: number): Pitch;   // as in editing.svelte.ts now, which imports it from here
```
A note sounds from its press until its key is up and the pedal isn't down. Only presses since the check began count.

- [ ] `step.test.ts`:
  - C4 and E4: C, then E while C is down is done. C down, C up, E is not; with the pedal down it is. After letting go, C counts no longer as right.
  - C, E and a wrong D that stays down is not done; it is once D is up, and D stays in `wrong`.
  - A key that was down before the check began is neither right nor wrong when it goes up, and has to be pressed again if it is asked for.
  - Both hands on the same C4 need one key. A tied note that is held on isn't asked for. A grace note is never wrong and never needed.
  - `askedOf` with `["R"]` leaves out L and V1. A step with only V1 asks for nothing.
- [ ] `spelled` moves with its tests in `editing.test.ts` unchanged.
- [ ] See them fail, implement, all unit tests. Commit `feat: checking the keys of a step`.

### Task 3: Wait for me

**Consumes:** Tasks 1 and 2. **Interfaces, produced:**
```ts
// settings.svelte.ts, for all pieces, stored
along: {mode: "wait" | "tempo"; others: boolean; ownSound: boolean};      // default: wait, true, false; damaged values count as missing
// along/along.svelte.ts
export class PlayAlong {
  constructor(practice: Practice, player: Player, midi: Midi, settings: Settings);
  get possible(): boolean;          // the browser can, and the instrument is the piano and shown
  get on(): boolean; set on(on: boolean);
  get mine(): Row[];                // R, L or both, of those the piece has
  get played(): Played | null;      // for the step that is shown; null while nothing is checked
  get message(): string | null;     // English, for t()
  close(): void;
}
```
- `on = true` calls `midi.start()`. While on, a new `StepCheck` begins whenever the step, the hands or the pages change. When it is done, the place goes to the next step that asks for something (`practice.select`, no `player.forward()`, so nothing is struck), in the order that is set, and around a loop. At the end of the piece it stays, and the message is "You have reached the end."
- While the app plays (space bar), nothing is checked; after the pause it goes on from there. Correcting and the tour switch it off. Hiding the piano or choosing the guitar does too.
- The screen stays awake while it is on (`stayAwake`), and the app doesn't start a new version meanwhile (`busy`).
- Messages: "Allow the access to MIDI devices in the browser's question.", "The browser doesn't let SheetCursor hear your keyboard. You can change that in its settings for this site.", "No MIDI keyboard found. Connect it and switch it on.", and on a page that isn't checked, after the first wrong key: "This page isn't checked yet, so a right key can count as wrong. The arrow keys skip a place, and the pencil corrects it." They stand where the controls' messages stand now.
- `AlongButton.svelte` is a `SplitButton` with a new icon. Its menu: "Wait for me", "Keep the tempo" (from Task 6 on; until then the menu has no modes), the names of the connected keyboards. `A` in `keys.ts` switches it.
- `Keyboard` and `NoteRows` get `played?: Played | null`. A right key and its name get the light green and ✓, a wrong key the light red and × as long as it is down. After the names stands a chip "× D4" for each wrong note, spelled in the bar's key, at most the last 4, until the step is done. Screen readers hear "wrong: D4" politely, and never the right ones.
- `tests/midi.ts`: `plugIn(page, name = "Test piano")` puts a made-up `requestMIDIAccess` into the page before it loads; `press(page, ...midi)` and `release(page, ...midi)`; `unplug(page)`.

- [ ] `along.test.ts`: right keys move on, wrong ones don't; Right only, with voice shown, passes steps with only the voice; a loop of two bars goes around; repeats are followed; changing the hand begins the step anew; a page that joins before keeps the step and what is pressed; correcting switches it off; a damaged setting gives the default.
- [ ] `along.spec.ts`, on the example: `A`, the first six right-hand notes E5 D♯5 E5 D♯5 E5 B4 move the place each time; a wrong key shows × and its name, and going on works after it is let go; unplugging gives the message and plugging in goes on; a refusal gives its message; without `requestMIDIAccess` there is no button; with the guitar there is none.
- [ ] `sizes.spec.ts`: the button fits at all widths that are tested now, in four languages, with voice and loop, with the same number of lines as before. If there is no room at 320 px, the gaps get narrower first, then the tempo slider.
- [ ] Look at screenshots of 1280, 768 and 375 px with right and wrong keys. Commit `feat: the app waits until the right keys are pressed`.

### Task 4: The other hand, and the sound of your keys

**Interfaces, produced:**
```ts
// player/plan.ts
export function othersFrom(p: Playable, others: Row[], from: Place, until: number): Sound[];   // what these rows play from a place to a printed time in its bar
// player/audio.ts, Output
press(midi: number): void;       // sounds from now until released
release(midi: number): void;
```
- `others`: the hand that isn't chosen, unless "Both" is, and the voices that are shown. Off with the switch "The app plays the other hand", which stands in the menu only while one hand is chosen; voices follow the voice button.
- After a step is done, `othersFrom` gives what starts between it and the next step, at the set tempo. What starts together with the step sounds at once. If the user is faster, what hasn't begun yet is dropped and the next stretch begins.
- "Sound my keys in the app": `press` and `release` with the chosen sound; the pedal holds the notes on; it follows the button that mutes the notes. When the keyboard goes or playing along ends, all keys are released.

- [ ] `plan.test.ts`: with the left hand as others, notes between two right-hand steps come at their times; a note held over the bar line keeps its length; a grace note comes before its note, once; nothing beyond `until`; at 120 the times are half of those at 60; no notes of `mine`.
- [ ] `audio.test.ts`: a pressed note goes on until released and then fades; pressing the same key twice doesn't leave one behind; `silence()` ends pressed ones.
- [ ] `along.test.ts`: the left hand sounds when the right one is done, not before; faster playing drops the rest; the switch off gives silence; with "Both" only a shown voice sounds.
- [ ] Help: an answer "How do I practise with a MIDI keyboard?" with the browsers that can, and "Is what I play stored?" ("No. It stays in this page and is gone when you close it."). Tour topic "along" where the browser can: it explains, and neither asks for permission nor switches anything on. All texts in de, fr and it. README and design say what is there.
- [ ] Type check and all unit and browser tests. On this computer only: the built app in Chrome gets real messages with `aseqsend -p 14:0`, for which a throwaway build doesn't leave out "Midi Through".
- [ ] Commit `feat: the app plays the other hand`. One fresh reviewer for Tasks 1 to 4, findings fixed test-first, then a local preview. **The user tries it on a real keyboard. Ask before pushing.** Then the live check: button, permission, offline, update from the version before.

### Task 5: The player keeps the tempo for you

**Interfaces, produced:**
```ts
// player/plan.ts
Playable.along?: {mine: Row[]; others: Row[]} | null;   // planFrom() then gives the sounds of others only
// player/player.svelte.ts
play(options?: {countIn?: boolean}): Promise<void>;
onstep: ((step: Step, heardAt: number) => void) | null;  // when a step was planned; heardAt: performance.now() when it is heard
// player/audio.ts, Output
heardAt(at: number): number;                             // of a time on the clock of now()
```
- Count-in: clicks for one bar of the time signature in force, which end at the place, with the accent where the bar's own first beat falls. They sound with the metronome off too, then it is as it was. The place doesn't move meanwhile, and a pause ends it. A loop counts in only the first time.
- `heardAt` uses `AudioContext.getOutputTimestamp()`. If that is missing or gives zeros, `outputLatency`, else `baseLatency`. Without sound it is the computer's clock. A result of more than 1 second is taken as 0.

- [ ] `plan.test.ts`: with `along`, `planFrom` keeps the steps, clicks and seconds of today, and only the notes differ; without it nothing changes.
- [ ] `player.test.ts`: in 3/4 the count-in is 3 clicks and the first step comes after them; before an upbeat of one eighth in 3/8 the accents are where the bars begin; metronome off stays off afterwards; pause within the count-in; `onstep` is called for each step in order, also at a jump and around a loop, with a tempo change in between; a hidden page ends it.
- [ ] `audio.test.ts`: `heardAt` with an output timestamp 180 ms behind gives 180 ms more; with zeros it takes `outputLatency`.
- [ ] See them fail, implement, all tests. Commit `feat: a count-in, and the player tells when a step is heard`.

### Task 6: Keep the tempo

**Interfaces, produced:**
```ts
// along/time.ts
export class TimeCheck {
  constructor(window?: number);                                   // WINDOW
  expect(place: string, asked: Asked, at: number): void;          // milliseconds, in the order of time; the same place anew replaces its marks
  hear(event: KeyEvent): void;
  settle(now: number): void;                                      // what lies more than the window back is decided
  playedAt(place: string): Played | null;
  get marks(): {place: string; played: Played}[];                 // only decided ones with something missed or wrong
}
// along.svelte.ts, PlayAlong
get marks(): {spot: Spot; played: Played}[];
goToMark(): void;                                                 // the next one after the place, then from the start again
```
- A press takes the nearest expected note of its pitch in the window that has no press yet. It turns green at once. Without one it stays plain until the window is over, then it is wrong, at the step nearest in time. A key pressed up to 250 ms before a step that isn't planned yet therefore still finds it.
- Marks are kept by `Spot`, so that a page that joins doesn't move them. A corrected step loses its mark. A new start removes those of the steps it reaches.
- In this mode the play button and the space bar begin with the count-in. Pausing or the end of the piece decides what is open: notes not yet due are not missed.
- `Sheet` shows a "×" for each mark, over the step, as `doubt` is shown now; a tap goes there. While it is on, "8 places to look at" stands in the place of "places to check", also in its narrow form; with none, after the end: "Everything was right." At such a step the names show what was missed, with × and "missed", and the wrong ones as chips.

- [ ] `time.test.ts`: 249 ms early and late are right, 251 are missed and wrong; four times the same note, 125 ms apart, each finds its own; a chord with one missing note; a wrong key goes to the nearer step; a key before `expect` is right afterwards; a grace note is neither missed nor wrong; `settle` in the middle leaves later ones open; the second time around a loop replaces the first.
- [ ] `along.test.ts`: pausing right after a step doesn't make it missed; changing the hand while it plays checks the new hand from the next step on; a page that joins keeps the marks at their notes; correcting a marked note removes the mark.
- [ ] `along.spec.ts`: two bars of the example at 40 with one note left out and one wrong: two marks, the button goes to both, the names say what it was, and a new start removes them.
- [ ] `sizes.spec.ts` as for "places to check". Screenshots of 1280, 768 and 375 px are looked at. Commit `feat: playing along in tempo`.

### Task 7: Texts, and the end

- [ ] Menu, help and tour name both modes; all texts in de, fr and it. README, and in the main design "Playing along later" becomes "Playing along" with what was built, "Order of work" says so too.
- [ ] Type check, unit and browser tests, then `npm run test:scan` alone. In a made-up piece of 12 pages with 6,000 notes a pressed key shows within 50 ms on this computer.
- [ ] One fresh reviewer for Tasks 5 to 7, findings fixed test-first, then a local preview. **Ask before pushing.** Then the live check as in Task 4.
- [ ] By hand, by the user: a real keyboard in both modes, with loudspeakers and with Bluetooth headphones; Firefox; Windows or macOS; an Android phone with a cable.
