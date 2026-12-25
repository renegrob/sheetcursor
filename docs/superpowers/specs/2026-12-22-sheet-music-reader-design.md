# SheetCursor: design

Status: approved, 2026-12-22. Part 1, the practice view, part 2, the scanner and the library, and part 3, correcting notes with the
marks for likely mistakes, are built in `app/`. The text below says how they were built where that differs from the first plan. Of
[step 0](../../step-0-findings.md) the tests with typeset pages are left in `proof/`; its scan test page is gone, and its address leads to
the app. A clickable mock-up is not in the repository.

Items marked **(proposal)** are my calls, not things you asked for. Change any of them.

Gemini and ChatGPT reviewed the first draft. Seven changes from those reviews are included, as you approved.

## What it is and why

A free web app that helps people read sheet music. You give it a PDF or photos of a piece. It reads the notes
on your own device, shows their names for the left and right hand, and shows which keys to press. You step through
note by note, or let it play at your speed, with your place marked on the original sheet.

Nothing is uploaded. There is no account and no server.

## Goals

1. Import a PDF, JPG or PNG, or take a photo, and get readable notes without any server.
2. Group pages into pieces: reorder, join and split them.
3. Practice: note names (G, D#) for the left and right hand.
4. A keyboard that can be hidden, with the current keys highlighted, stepping, and playback at a chosen speed,
   with or without sound.
5. Mark the current position on the original sheet.
6. Correct misread notes.
7. Work on laptops first, and on tablets and phones too. Each device gets only the features it can handle.
   Scanning on a tablet or phone may need a flagship device.

## Not in the first version

- Instruments other than piano. Piano is the first goal, others follow (see "More instruments later").
- Tab, chord symbols, handwritten music. (Tab below normal staves is read since the
  [plan for fret numbers](../plans/2026-12-25-fret-numbers.md).)
- Sync between devices. Moving a piece uses an export file.
- Checking what the user plays. It came later, with a MIDI keyboard (see "Playing along").
- Editing layout, printing, or being a notation editor.

It would be a failure if the app:

- taught wrong notes while looking certain,
- lost someone's scanned pieces or corrections,
- crashed again and again on a device that can't scan.

## What the tests showed

| Finding | Effect on the design |
|---|---|
| About 98% of notes fully right on two moderately easy songs. Errors were mostly rhythm; denser music had wrong pitches too | Editing is in the first version, for length as well as pitch |
| All of homr runs in Chrome without rewriting its Python; 15 of 17 pages match native exactly | Scanner = homr's Python in the browser |
| 16-24 s per normal page with a GPU, 34-35 s without, 73-74 s on one thread | Scan in the background, page by page |
| About 200 MB first download, 220 MB stored | Download the scanner only when someone first scans |
| About 1-1.2 GB tab memory and 1.4 GB graphics memory | Scanning is optional per device |
| Tab memory drifts up by about 200 MB over 17 pages | Restart the scanner regularly |
| homr gives every note an image position: rough vertically, and sometimes halfway to the next note sideways | Mark a vertical band, not single notes, and line it up with the printed note heads |
| Measures that don't add up catch 12 of 26 misread measures, with 6 false alarms in 214 good ones | Show it as a hint, never as proof |

Added by step 0, with the numbers in [the findings](../../step-0-findings.md):

| Finding | Effect on the design |
|---|---|
| Typeset PDFs are mostly read without a mistake, but shared stems and beams can ruin the rhythm of a whole page | Go on. The "check this measure" mark matters more than a better scanner |
| One missed staff can scramble a whole page | Warn when the number of staves changes within a page |
| Very low notes are often misread, and very high ones probably too (not measured) | Mark them "check this note" ([homr issue 271](https://github.com/liebharc/homr/issues/271)) |
| On one dense page, 3 chords with neighbouring notes were misread | A later candidate for the same mark, once more pages were looked at |
| The GitHub Pages workaround works, also offline | Hosting stays as planned |
| A phone reads a page in about 1 minute and a photo in 2, without running out of memory | Phones can scan too, with a time estimate |
| A blurred photo gives wrong notes without any error | Check the sharpness before reading |

All times on a computer come from one fast desktop computer. Not tested: ordinary laptops, tablets, Safari, Firefox, Chrome on Windows and macOS.

Browser support, looked up on 2026-12-22:

- **JSPI** (needed for any scanning): Chrome 137, Firefox 153, Safari 27, or newer.
- **WebGPU through ONNX Runtime Web:** its support table lists Chrome and Edge on Windows, macOS and Android, but not
  Safari or Firefox. Those are expected to scan slowly, without the GPU. In Safari and on iPhones the app doesn't even try it,
  since the tab dies ([findings](../../step-0-findings.md#safari-on-an-iphone-2026-12-25)).
- **Chrome on Linux:** browser data lists WebGPU for newer Intel graphics only. The GPU times above came from a Chrome
  started with a special setting. An everyday Chrome 159 on the same computer (AMD graphics) offered no GPU.

## Approaches

**Chosen: A. Keep homr's Python in the browser** through Pyodide, with ONNX Runtime Web for the models.
Proven in the tests, and homr's updates are easy to adopt. Costs about 21 MB more download and needs a newer
browser feature (JSPI).

**B. Rewrite homr's Python in TypeScript.** No JSPI and a slightly smaller download, but a large rewrite that could
add reading errors, and homr's updates would have to be ported by hand. It stays possible because the scanner sits
behind one narrow interface.

**C. A local server or desktop app.** Easiest to run homr, but it is not "just open a URL".

## How it works for the user

### Library

The app opens here, with the built-in example as the first piece. It shows a list of pieces with thumbnails, sorted by name.
Each piece has a "⋯" menu: **rename and tag**, **export**, **download as MusicXML file**, **download as MIDI file**,
**delete**. Tags are free words. The tags in use show above the list and filter it.

**Select** switches to choosing several pieces, which can then be exported, tagged or deleted together. Deleting always
asks first, and says so when something is not backed up.

**Import** reads an export file and lists the pieces in it, all ticked. The user picks which ones to import. A piece that
is already in the library starts unticked; importing it anyway adds a second copy and never overwrites the first.

Every popup has a close button in its corner.

Two downloads are for using the notes in other apps:

- **MusicXML file**, for notation programs such as MuseScore. It is written from the notes the app plays, with key, clefs
  and time signatures as scanned, so corrections will be included without extra work. Triplets need their group marks, or
  readers take them for plain notes. Importing MusicXML is left for later: such a file has no page image, so the app would
  have to draw it.
- **MIDI file**, for sound programs: one track per hand and one for the voice, with tied notes joined, the tempo and the
  time signature. It follows the playing order, "as printed" or "with repeats", since MIDI has no repeat signs.

Both take the tempo and the pedal that are set for the piece on the practice screen.

Neither has the page images or can restore a piece, so neither counts as a backup. The export file is the backup.

**Adding sheet music** goes in this order, and reading starts only at the end:

1. **Take or choose the pictures**, one page after the other. They form one piece, with a page for each image or PDF page.
   Taking and choosing are two buttons, because a phone may offer only its gallery when asked for a picture. On phones
   and tablets the camera button opens the device's own camera app. On a computer the page shows the camera's view with a button
   to take the picture; without a camera there is no camera button.
2. **Check them.** Each picture is judged at once: sharp, small, a bit soft, blurred, blurred in places, too dark or pale, or no
   sheet music seen. A bad one can be replaced on the spot and looked at in full size. This is advice: the user can read
   the page anyway.
3. **Put them in order**, by dragging or with the up and down buttons. Pages can be removed. They start sorted by file name.
4. **Read them.** The app keeps the screen on meanwhile, because a phone that locks its screen can slow a scan down or end it.
   If the browser doesn't allow that, the app asks the user to keep the screen on. Stopping, closing the window or a failure
   keeps the pictures, so nothing has to be taken again.

Pictures that were not added yet are kept too, and the next visit offers them, because a phone may close the tab while its camera
app is open.

**Two notes for the user** are on the start screen and, shorter, in the window for adding sheet music, before any picture is
chosen:

- **Your data.** Pictures and notes are stored in this browser and read on this device. They are never uploaded. The app and
  the scanner are downloaded from the website, whose host (GitHub) sees that request as with any website, but no sheet music.
  Sheets leave the device only when the user exports or shares them. Clearing the browser's data deletes them, so export a
  backup.
- **Copyright.** Most sheet music is protected. Please scan only sheets you are allowed to use, for your own practice, and don't
  pass on scans or exports without permission. This is a request in plain words, not legal advice: the law differs by
  country, so the app doesn't use the term "fair use".

Later, the same organiser can delete a page, start a new piece from selected pages, or add another piece's pages.

The sharpness check measures how steep the edges in the print are against the page width, after taking off the grain. So it
notices blur and too few pixels alike. The limits come from trials, see the findings.

Each page shows its state: waiting, scanning (with a time estimate), ready, failed (with a retry). You can practise
the pages that are ready while others are still scanning. A page that becomes ready joins by itself, and nothing on the screen moves.
Until then its place says that it is being read, and playback that gets there pauses. If an earlier page is read again, the place,
the loop and what is shown stay the same.

A newly scanned page says **"not checked yet"** until the user marks it as checked. This shows in the library and in
practice, because the app can't tell by itself whether a pitch is right.

Each piece shows **"not backed up"** when it has changed since its last export. Another tempo or pedal is no such change. The example
shows it only once it has pages of the user. **Export everything** saves the whole
library in one go. After a scan or a round of corrections, the app suggests a backup once, without blocking.

### The built-in example

The library starts with one piece: the first part of Beethoven's "Für Elise", on one page and without the repeats. Its notes are
already checked and its pedal marks are included, so stepping, playback, the keyboard and the downloads can be tried at once, before the scanner has been
downloaded. It can be deleted like any other piece, and Help brings it back. The notes come from the Mutopia Project's edition, which its
typesetter placed in the public domain. The page is our own drawing, made with Verovio by `examples/fuer_elise.py`.

### Practice

```
+- original sheet ---------------------------------+
|   . . .  |x|  . .        band = where you are    |
+--------------------------------------------------+
  Voice (optional):  D5
  Left:  G2                 Right:  G4  B4  D5
+- keyboard, one colour per hand ------------------+
+--------------------------------------------------+
  |<  play  >|   bar 1   metronome  ♩ = 70 --o--   loop   voice  piano   left|both|right   along  pedal  sound
```

- **Show or hide:** the piano and the voice each have their own switch. There is no separate basic or advanced mode.
  The piano is one unit: the left and right note rows, the choice of left, both or right, and the keyboard appear and
  disappear together, and the sheet gets the space. While the piano is hidden, both hands are stepped and played. The
  choice of hands comes back with the piano. Correcting notes needs the piano, so `E` shows it, and hiding it ends the
  correcting. The piano starts shown and the voice hidden.
- **Step** with buttons, keys, a page-turn pedal, or a tap on the sheet to jump there.
- **Order:** one switch, "as printed" or "with repeats", used by both stepping and playing. It starts as "with repeats", since that is how
  the piece is meant.
- **Play** at 30-200 beats per minute, notes on or off, looping between two chosen measures.
- **Metronome:** a click on every beat while playing, higher on the first beat of each measure. It has its own switch and
  starts switched off. The speaker mutes only the notes, so you can practise with the click alone. Both can be switched
  while playing. Stepping by hand doesn't click.
- **Sustain pedal:** its own button beside the speaker (`P`), on at first. If the piece has pedal marks, playback follows
  them; otherwise a rule decides. The scanner doesn't read pedal marks or words such as "senza Ped." yet, so for now only
  the built-in example has marks, and scanned sheets get the rule until the user switches the pedal off. A small
  arrow on the button opens a short menu that says when it is lifted and pressed again. The controls themselves show only the
  button, since this is rarely changed:
  - "as marked on the sheet": only for a piece with marks, and then the default. The pedal stays up where nothing is marked.
  - "with the harmony" (otherwise the default): when the chord changes, worked out beat by beat from the notes, so that passing notes
    don't count. In one long harmony at least every second measure, and at a bar line also with a new bass note below C3.
  - "every bar"
  - "every bar and new bass note": also within a measure when the bass moves to a lower note or by a step, but not within
    an eighth note after a change.

  The new chord is struck just before the old one is damped, as players do. Both settings are remembered for each piece.
  Notes let go while the pedal is down ring on until it is lifted; a voice part is not affected. Stepping by hand
  doesn't use it. The MIDI and MusicXML downloads carry the same pedal, if it is on.
- **Hands:** show or play right, left, or both. A voice part has its own row, off by default when there is piano.
- **Names:** the voice and hand rows always show the octave (C4, E4), with middle C as C4 in every language. The keys on
  the keyboard show only the letter, since their place already tells the octave. Sharps and flats
  follow the printed note, so a printed Eb is never shown as D#. German names (H/B) and Do, Re, Mi are settings too. Until the user picks
  one, German starts with H/B, and French and Italian with Do, Re, Mi **(proposal)**.
  Do is always C, whatever the key, and the setting says so: "Do, Re, Mi (Do = C)".
- Measures that don't add up carry a small "!" at their beginning. Its help text says that it only finds rhythm
  errors, misses about half of them, and never finds a wrong pitch.
- Very low and very high notes carry a "!" too, since homr was most likely never trained on them (see the
  step 0 findings): in the bass clef from the lowest C down, in the treble clef from the second-highest C up. homr
  often reads such a note as a nearby one, so the mark can't go by the note it reports. It goes by the height of the
  printed note head, which another step of homr measures. The help text says that some are missed and some marked notes
  are right. A note the user has corrected or confirmed loses its mark.
- The piece shows how many places are marked, such as "3 places to check": in the top bar, or on a narrow screen at the lower
  right of the sheet. One click jumps to the next one. While correcting, "This is right" beside it takes a mark away. The app
  never shows an overall accuracy, because it can't know it for this piece.
- **Keys:** left and right arrow or `Page Up` and `Page Down` step (many page-turn pedals send these), `Space` plays and
  pauses, `E` edits, `L` switches the loop, `H` cycles both, right, left while the piano is shown, `K` shows or hides the piano, `V` the voice,
  `M` mutes the notes, `T` switches the metronome, `P` the sustain pedal, `A` playing along. Keys do nothing while the user types in a field.

**Layout:** the clickable mock-up of 2026-12-22 is approved: sheet on top, then the note names, the keyboard and the
controls.

- The controls use common icons, with a word beside the less obvious ones where there is room, and always a tooltip and
  a name for screen readers.
- Hands is a choice of three: left, both, right. Sound is a speaker that turns into a crossed-out one.
- Tempo is written as on sheet music, "♩ = 70", next to its slider, without a percentage or the word "Speed". The
  metronome icon beside it is the button that switches the click. The note is the beat of the piece: a dotted quarter in 6/8, for example **(proposal)**. The slider never
  sits beside the speaker, where it would look like a volume control.
- Edit, "page checked" and settings are in the top bar. Settings holds note names, playing order, language and "About and
  licences", and can also be opened from the library.
- The left hand's names stand on the left and the right hand's on the right, as on the keyboard. On a narrow screen they
  are stacked, right above left, as on the sheet.

The keyboard keeps its proportions: a white key is at most 1/4.5 as wide as it is long. On a wide screen it is centred
below the sheet at about the same width, and the note rows line up with it. Where a name is too wide for a black key,
the sharp or flat goes below it.

On a phone (narrower than 680 pixels or lower than 500), the sheet is as wide as the window, without the pages' margins
above and below the music. The current line moves to the top, with the next lines below it, so that one can read ahead; only
the last lines may stand lower. All other lines are there too: a finger scrolls to them, and a tap goes there.
The yellow band stands only in the current line. The keyboard shows only the octaves of that line **(proposal)**. When it is held sideways, the names stand beside the keyboard.
A key shows its name only where it fits.

Scrolling by hand is respected on every screen. While the music plays, the sheet follows it again 5 seconds after the last
scroll, or after the last finger was lifted from it; while it is stopped, at the next step. Play, a tap on the sheet and turning the phone bring the current line back at once.

### Help and the tour

- A "?" in the top bar opens the help: start the tour, choose a topic, and questions that fold open: what reading needs, how to
  take a good photo, what the marks on pieces and pages mean, where the data is and how to back it up or move it to another
  device, what the two downloads are for, what the app can't do yet, and all keys.
- On the first visit a slim line below the top bar offers a short tour. It takes its own space instead of covering anything, can
  be closed, and doesn't come back once it was closed or used.
- The tour demonstrates each function with the real controls: the band moves, a passage plays, the hands switch. A small card
  explains it in one or two sentences. One can go on at any time, go back, see it again, pick a topic from a list, or end it.
- Afterwards everything is as it was before: place, tempo, hands and switches. One topic only points at the
  way to the library, where one adds one's own sheets. Later parts add their own topics, such as correcting.

### Languages

The app comes in English, German, French and Italian. More languages can be added later as one text file each. A native
speaker checks each translation before the first public release.

- **Automatic** is the default: the app goes through the browser's preferred languages in order and takes the first one it
  has. Regional variants count as their language, so Swiss German gets German. If none fits, it uses English.
- The language can be changed in the settings, at once and without reloading. The choice is remembered on the device and
  then wins over the browser. "Automatic" goes back to following it.
- A text that has no translation yet appears in English, never as an empty spot or a code name. A test lists missing ones.
- The page tells the browser and screen readers which language it is in. Licence notices stay in their original wording.
- Texts in other languages are longer, so each layout is checked in all four, on phone size as well.

### About and licences

"About and licences" in the settings shows what the app is, its licence and that it comes without warranty, links to the
source code and the licence text, the notice homr asks for, the model weights' licence, and the main libraries. From there
one button opens the full Credits screen. All this is loaded only when it is opened.

### Before the first scan

A notice in the same dialog says how much will be downloaded and roughly how much storage it needs. That is asked when the first
reading starts, not when "Add sheet music" is opened. The choices are to
start or to **practise without scanning**. The library shows a storage meter with "about", since browsers only estimate,
next to "Export everything".

### Colours

A starting point, not a finished style. Colour is never the only sign: each hand also has its label.

| Use | Colour | Note |
|---|---|---|
| Background, surface, panel | `#f7f5f0`, `#ffffff`, `#efece4` | |
| Text, quiet text | `#18181b`, `#5c5c66` | |
| Right hand, left hand, voice | `#2458a6`, a little darker than `#b45309`, `#0f766e` | `#b45309` is too pale for small text on the panel |
| Position band | neutral grey or yellow | it marks both hands, so not the right hand's blue |
| Warning | clearly different from the left hand, with an icon | |

All small text has a contrast of at least 4.5. A dark set can follow later.

### Correcting

The pencil in the top bar or `E` starts it. The controls make way for a bar with what can be corrected, and the instrument is shown.
The picked note is one of the current step, and its name can be tapped to pick another.

- **Pitch:** a key of the keyboard or a place on the neck, the arrow keys up and down for one step, and flat, natural or sharp. A place
  on the neck also sets the string.
- **Length and time:** if a length changes, the notes after it in the same voice move along. "Earlier" and "Later" move a note to the next
  sixteenth, or to where another note starts.
- **Hand:** for one note, or for the bars of the loop, for music where the hands cross or share a staff.
- **Ties**, also over three notes and more, deleting, and adding a note to the chord, after a note or in an empty bar.
- **Repeats:** where one starts and ends, and how often it is played. The sheet shows what was changed. First and second endings, clefs, keys
  and time signatures can't be corrected yet.

While correcting, steps go along the page; playing follows the repeats as always.

You can undo each change, and go back to the original scan for a page. Corrections survive reordering pages.

### More instruments later

The first version had only piano. Since then there is also an [electric guitar](2026-12-25-electric-guitar-design.md).
These rules keep the way open for more:

- Stored notes don't depend on an instrument: they keep pitch, spelling, length, staff and part. So a page that was
  already scanned can be shown for another instrument without a new scan.
- Piano knowledge stays in two places: the keyboard view, and the rule that turns staves into right and left hand
  (rule 8 below). The scanner, score reader, library and player don't need it. The keyboard is one view that receives
  the current step, so a fretboard or a fingering chart can take its place.
- The instrument will be a view setting of the piece, not part of the scan.
- Each instrument brings its own unit with everything that belongs only to it: for the piano the hand rows, the choice
  of hands and the keyboard. One switch, named after the instrument, shows or hides the unit. The sheet, the voice,
  stepping, tempo, metronome, loop and sound stay the same for all instruments.

Each instrument gets its own short design. Open points for then: which part of the score to follow; written against
sounding pitch (a B flat clarinet sounds lower than written, a guitar an octave lower); and several possible positions
for one note on strings.

### Notes that come towards you, later

Asked for on 2026-12-25, for after playing along: a second view that can take the place of the note names. Not designed in detail yet.

- **Piano:** blocks fall onto the keys of the keyboard. Their length is how long the note lasts, their colour the hand, and thin lines
  mark the bars. The keyboard stays as it is, so the blocks need the same key positions and nothing else.
- **Guitar (proposal):** six lanes, one for each string, above the neck. Blocks with the fret number run along them to a line where they are
  played. Falling onto the neck itself would not tell the string, as several notes of one fret would cover each other.
- It moves with the music while it plays, and by steps otherwise. With "Wait for me" it stands still until the right keys are pressed.
- It needs height, so on a phone it would have to replace the sheet or leave it one line. With reduced motion it moves by steps only.

### Playing along

With a MIDI keyboard connected, the app hears what the user plays. "Wait for me" is built; how it was decided is in
`docs/superpowers/plans/2026-12-25-playing-along.md`.

- **Wait for me:** the place moves on once all notes of a step sound together. A wrong key has to go up first, so pressing everything
  doesn't help. Pauses and steps where the chosen hand has nothing are passed. The arrow keys skip a step. At the end, and before a page
  that isn't ready, it stays and says why.
- Only the chosen hand is checked. The app plays the other hand, which can be switched off, and a voice that is shown, from the
  user's step to the next one. If the user is faster, what hasn't begun is dropped.
- The user's own keys are silent in the app unless that is chosen, for keyboards without sound. The sustain pedal of the keyboard counts.
- If that is chosen, the names of the keys pressed together stand in a small bubble above the button. It also shows whether the keyboard gets through.
- A right key gets a tick and light green, a wrong one a cross, light red and its name. On a page that nobody has checked, the app says
  from the start that a right key can count as wrong. Notes that are held on may be pressed again.
- The browser is asked for access only after the button was pressed, and nothing that is played is stored or sent.
- The button is there for the piano, from 360 pixels of width on, and where the browser has Web MIDI: Chrome, Edge and Firefox, not Safari.
  On a phone it opens its menu, where the switch is.
- **Keep the tempo**, to be built next: the music goes on, and what was missed or wrong is marked and can be looked through afterwards.

## Rules for turning notes into steps

These decide whether practice feels right, so they are fixed here:

1. A **step** is every moment where at least one shown note starts. Notes belong to the same step when they start at
   exactly the same musical time, counted in whole units from the MusicXML, never by their position on the image.
2. A **tied** note is struck once. On later steps it is shown as held, in a lighter colour. If a tie's end can't be
   matched to a start, treat it as a normal note.
3. **Grace notes** are shown with the note they lead to, and do not get their own step **(proposal)**.
4. Each measure lasts as long as its longest staff, not what the time signature says. A misread measure may
   then play too short or too long, but both hands still start the next one together.
5. When pages are joined, a page without its own time signature takes the one in force at the end of the previous
   page. This is worked out when the piece is opened, so reordering never needs a new scan.
6. **Repeats** and first/second endings are followed by stepping and playback alike in "with repeats" order, and by
   neither in "as printed" order. The timeline builds both orders from the same notes, and switching keeps the current
   place. D.S., D.C. and coda jumps are not followed, because homr doesn't report them. The app says so in its help.
7. A measure is marked "check" if any staff's length differs from the time signature, except the first and last
   measure of the piece.
8. **Hands:** in a two-staff part, the upper staff is right and the lower is left unless the user changes it. Staff and
   hand are stored separately, so a changed hand never moves the note on the sheet. Other parts are "voice", unless
   the piece has only one single-staff part, which is then shown as the right hand.
9. When pages are joined, parts are matched by role (hands or voice), not by position, so a piano-only first page
   joins correctly to pages with a voice. Two or more voices each get their own row.
10. A note the user adds takes the sheet position of the step it belongs to, or sits evenly between its neighbours.
11. homr gives no tempo, so playback starts at 100 quarter notes per minute, and the user's choice is saved with the
   piece **(proposal)**.

12. The **metronome** clicks on the beat of the time signature, a dotted quarter in 6/8, and counts anew at the start of
   each measure. A short first measure counts towards its end, so its last beat leads into the next measure. It has the
   number 0, so that measure numbers match the printed ones, and MusicXML marks it as an upbeat. Clicks and
   notes are planned on the same audio clock, a little ahead, so the beat stays even through rests, long notes and loops
   **(proposal)**.

## Parts of the app

Each part has one job and a small interface, so each can be tested alone.

| Part | Job | Knows nothing about |
|---|---|---|
| Importer | Files, camera and PDFs to page images | scanning |
| Scanner | Page image to homr's MusicXML with note positions | storage, screens |
| Score reader | MusicXML to notes per page | where the XML came from |
| Corrections | Apply a list of edits to a page's notes | screens |
| Timeline | Pages of notes to steps and playback events, using the rules above | screens, sound |
| Library | Save and load pieces, pages, corrections; export and import | how notes were read |
| Player | Play events in time | screens |
| Views | Library, organiser, practice, editor | Python, models |
| Device check | Decide which features to offer | everything else |

**Technology (proposal):** TypeScript, Svelte and Vite; IndexedDB for storage; PDF.js for PDFs; Web Audio for sound.
Sound comes from recordings that ship with the app, about 2.2 MB in all: the piano is the small version of "Upright
Piano KW" from the FreePats project, and the metronome click is a woodblock from the Versilian Community Sample
Library. Both are CC0. A recorded note also serves its neighbours at a slightly changed speed, each recording is trimmed
to its first sound so that notes and clicks start together, and long bass notes repeat a part of the recording. Pausing
lets the notes fade out quickly. Until the recordings are loaded, a simple built-in tone stands in. A larger piano could
become an optional download later.

### Scanner

Runs in its own Web Worker, so the screen never freezes. Its interface is: start, scan one image, report progress,
stop. This boundary is what keeps approach B possible.

- PDF pages are rendered at 200 dpi, as in the tests, one after the other, and join the list of pictures. Pictures and PDFs
  can be mixed. A locked or damaged PDF is named as such in the window. PDF.js loads with the first PDF; the parts we need,
  with its fonts and image decoders, are about 4 MB. Photos keep their picture as it is, but lose what the camera noted in
  them, such as the place, except how they were held.
- With a usable GPU, image models run on WebGPU and the decoder on WASM. Otherwise everything runs on WASM.
  "Usable" means that a trial run of a real model gave the right result, not just that the browser reports a GPU.
- One page at a time. The worker restarts after every 10 pages **(proposal)**.
- Uses the looped decoder from Test B1, built by a script in the repository from homr's published model.
- Lines each step up with the printed notes. homr's own positions are estimates, and one can lie between two notes. The
  scanner groups the note heads that homr locates into columns and matches the steps to them in order, from left to
  right. A step with no column found keeps homr's position. All notes of a step share one position, so showing or hiding
  a hand or the voice never moves the band. On the mock-up's page this put all 57 steps on their notes; other pages are
  not checked yet, and homr finds note heads less reliably in poor photos.
- Passes on the heights of the note heads that homr locates, for the marks on very low and very high notes, and also of those with more than
  four ledger lines, which homr itself leaves out. The limits come from a drawn page with such notes, see the step 0 findings.
- homr is pinned to one version and kept unmodified. A test guards against the skipped number-model file from Test B2.
- Title reading is left out. The piece takes its name from the file.

### Data

- **Piece:** id, title, tags, page order, tempo to start with, created, changed and last exported dates. The tempo and pedal
  that the user chose are in the browser's settings, by piece, and go into its export file.
- **Page:** id, image, thumbnail, state, homr's answer exactly as produced (its MusicXML, where it saw notes and
  bar lines, and how sure it was of each symbol), homr version, corrections,
  checked or not, and the previous scan with its corrections, if there was one.

homr's output is never changed. Corrections are stored separately and applied on top, which makes undo and "back to
original" simple. If a page is scanned again, the old scan and its corrections are kept as one previous version that the
user can switch back to. They are not merged into the new scan, since its notes may differ.

Corrections refer to a page by its fixed id and to a note by its place in that scan, so moving pages can't misplace them. Each is a small
record of what was done and when; the last one can be taken back first. If a page was corrected in another tab meanwhile, the change is refused
and the page shown as it is stored.

Each change is saved completely or not at all, in one database transaction covering the piece and its pages.

Browsers may delete stored data. The app asks for persistent storage, says when the browser refuses, and offers
export. An **export file** is one zip with a format version and a list of its pieces: one, a selection or all of them.
Each piece has its own folder with its name and tags, images, MusicXML, corrections and the "checked" marks, but not
previous scans. Import checks the file first and changes nothing if it is damaged or comes
from a newer version of the app.

## Matching features to the device

| Level | Needs | Features |
|---|---|---|
| Practice | A modern browser | Everything except scanning |
| Slow scan | JSPI, enough storage | Adds scanning, with a time estimate |
| Full scan | Also a GPU that passes the trial run | Adds full-speed scanning |

Browsers don't report free memory reliably and a tab that runs out simply dies, so checks run in three stages:

1. **Before downloading:** JSPI, WebGPU adapter, threads, free storage, and memory where the browser reports it.
2. **First scan:** do the GPU trial run, then measure the speed and use it for time estimates. If WebGPU fails, then or
   later, continue on WASM.
3. **Crash memory:** write a note with the page and mode before each scan or GPU trial run, and clear it after. If the note
   is still there on the next visit, the app opens normally with **scanning paused** and asks whether to continue. Only when
   the same page fails twice in a row in the same mode does it move one mode down: GPU, then WASM, then scanning off. A tab
   that the user closes or reloads during a scan makes the app ask too, but doesn't count as a failure. While one tab scans,
   a second one says so instead of taking its note for a crash.

When scanning is off, the app says why, offers to import a piece from another device, and has a "try anyway" button.
The scanner always looks at a page in **small batches**: 2 pieces at a time instead of homr's 8 **(proposal)**. Step 0
measured this on one desktop graphics card: peak graphics memory fell from about 1.4 GB to 0.55 GB, pages took at most 2%
longer, and the notes were the same. So there is no separate level with smaller batches. The tab's own memory stays at about
1.2 GB either way. A phone also managed homr's 8, so 2 is a safety margin.

## Hosting

GitHub Pages, as a PWA that works offline after the first load.

- **Threads:** Pages can't send the two headers that multi-threading needs, so a service worker adds them. That needs one
  reload, which happens when "Add sheet music" is opened for the first time, before any picture is chosen. If it doesn't
  work, scanning still runs on one thread.
- **Downloads:** the scanner's files are fetched on the first scan, with a size warning and progress, then cached.
- **Limits:** every model file is under GitHub's 100 MB file limit. The soft limit of about 100 GB a month allows
  roughly 500 first-time scanner downloads. The model address is one setting, so models can move elsewhere.
- **Updates:** GitHub's servers can hand out an old file for minutes. So the service worker keeps
  each version of the app apart and uses a new one only once all its files are there and match their checksums. It takes over at the
  next start of the app by one quick reload, if no other tab has the app open. The scanner's files have addresses made from their
  content, so an update downloads only what has changed.
- **Offline:** the app promises offline scanning only once all models and libraries are stored.
- **OpenCV:** the ready-made package contains FFmpeg, which the scanner doesn't need. A build without it is smaller and has fewer
  licence duties **(proposal)**. Until then its sources are offered with the app, as in step 0.

## Licence and credits

These are three separate things:

- **homr's code** is AGPL-3.0, with an extra permission that lets separate code calling it use another licence, as long
  as homr itself stays AGPL, its source is provided and its notice is shown.
- **The model weights** are CC BY-SA 4.0, and so is our repackaged decoder. The app's own licence doesn't change that.
- **The training data** has open questions. homr's own licence notes say the weights' licence can't grant rights the
  training data doesn't give. The Credits screen links to those notes.

The app's own code is published as open source under AGPL-3.0
**(proposal: the simplest fit with homr)**.

**Everything the app uses is credited**, in two places: a Credits screen that also works offline, and a section in the
README. Each entry has the name, a link, the licence and the licence text. The texts of the scanner's parts come with the
scanner, so they can be read offline once it is on the device. The list covers:

- homr, with the notice it asks for: "Uses homr (https://github.com/liebharc/homr), licensed under AGPL-3.0"
- homr's model weights, with their attribution line, noting that we repackaged the decoder as a loop with the weights unchanged
- the work homr builds on: oemer, Polyphonic-TrOMR and relieur
- Pyodide with CPython, Emscripten and what is built into them, and the Python packages it loads (NumPy, OpenCV, Pillow,
  typing-extensions)
- the detectors (Haar cascades) in the OpenCV package, which the app doesn't use: the package stays unmodified, so they are credited
- FFmpeg, which is built into OpenCV: LGPL, with links to its source code, also as a copy from us
- ONNX Runtime Web, PDF.js, Svelte, the service-worker script, and any other library that ships with the app
- the example piece: "Für Elise", from the Mutopia Project, typeset by Stelios Samelis, public domain; page drawn with
  Verovio (LGPL-3.0, not shipped), whose music font Leipzig is under the SIL Open Font License
- in the README only: the sample pages for the tests, from sheet-music-photos. The app doesn't contain them.

The JavaScript part of the list is generated at build time, and the build fails if a shipped library has no licence
entry. The homr, model and Python entries are kept by hand, and a test compares them with the pinned versions.

Before the first release, the exact homr version, model files and licence of each part are recorded in the repository.
The app makes no promise about commercial use, which would need a closer look at the training data.

## When things go wrong

| Problem | What happens |
|---|---|
| No music found on a page | The page is marked, stays in the piece, and can be deleted or retried. A title page without staves is skipped quietly |
| The number of staves changes within a page, or many measures don't add up | The page gets the note "probably not read well", with the advice to take it again |
| Scan fails | The page shows the reason and a retry; other pages continue |
| Download interrupted | Resumes with the files already fetched |
| Storage full | The import stops before saving half a page, and says how much space is needed |
| Output can't be read | The page is marked failed, and the raw output can be exported for a bug report |

## Testing

- **Score reader and timeline:** the MusicXML from Test A, including the pages with known misreads, plus small
  hand-written cases for each rule above.
- **Scanner:** three pages end to end in a real browser, compared with stored homr output on pitch, accidental,
  length, key and time.
- **Device check:** faked browser features, a GPU that fails its trial run, and one and two leftover crash notes.
- **Library:** export and import gives back the same piece, for one piece, a selection and everything. Picking
  some pieces of a file imports only those, and a second import never overwrites.
- **MusicXML and MIDI files:** read back, each has every corrected note at the right time and length. Cases include ties
  over bar lines, triplets and overlapping notes. A damaged file, full
  storage or an interrupted save leaves the library as it was.
- **Credits:** every shipped library and sound recording has an entry, and the homr notice is present.
- **By hand before the first release:** the published site on a laptop without a graphics card, a flagship tablet and
  phone, Firefox, Safari, and Chrome on Windows and macOS; the sound by ear, on an iPhone
  also with its silent switch on, which may mute the app. A native speaker checks each translation. Firefox was only tried
  briefly so far, headless on Linux: it showed the sheet, stepped and played. What is not tested yet is listed in the [README](../../../README.md#not-tested-yet).

## Order of work

0. **Proof of the risky parts (done, see [the findings](../../step-0-findings.md)):** a short throwaway test on GitHub Pages under the app's real address, published only
   after you agree to the repository. It answers:
   - Does the header workaround work there, for the page and the scanner's worker, and also offline?
   - Can a real tablet scan a page, and how much memory does it take? This needs a tablet to test on.
   - Do smaller batches save enough memory?
   - How well does homr read modern typeset PDFs and a harder piano piece?

   If tablets can't scan, they get the Practice level, and the rest of the design stays as it is. If typeset PDFs read
   badly, we stop and rethink before building.
1. **Practice view** with the built-in example: notes, steps, keyboard, position band, playback. **Built.**
2. **Scanner and library:** import, scanning, organiser, storage, export and backup, device check, "not checked yet". **Built.**
3. **Corrections** and the marks for likely mistakes. **Built.**
4. **Playing along** with a MIDI keyboard.
5. **More instruments**, each as a separate project with its own design. The [electric guitar](2026-12-25-electric-guitar-design.md)
   came first, before part 3. **Built.**

Step 0 ends in a short findings note. Each of 1-3 gets its own plan and ends in something you can use.

## Left to the builder

Visual style, exact layout, component structure, database library, edit gestures, and wording.
