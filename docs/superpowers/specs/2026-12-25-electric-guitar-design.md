# Electric guitar

The first instrument besides the piano. It builds on "More instruments later" in the
[main design](2026-12-22-sheet-music-reader-design.md). **(call)** marks what the builder of this design decided, not the user.

## Why

A scanned guitar sheet is shown on piano keys, sounds like a piano, and an octave too high. Someone who plays the guitar should
see where to press, and hear a guitar.

## Goals

- A guitar neck can take the place of the piano keyboard. It shows one place for each note clearly and the others pale.
- The piece sounds like an electric guitar, clean or crunch.
- The app guesses the instrument where the sheet tells it. The user can change it for each piece.
- An instrument can have several sounds. Only the chosen one is downloaded; the upright piano stays built in.

Not now: grand piano, harpsichord and synth (the next step, without rebuilding anything), acoustic guitar, bass, other tunings,
capo, left-handed necks, bends and slides, showing two instruments at once.

It would be a failure if the piano changed for those who only play that, if the app became much bigger for them, or if the neck
looked as if it showed the places of the printed tablature.

## Instrument and sound

- Both are settings of the piece, saved like the tempo, and part of an export. A piece without a choice uses the guess.
- **The guess:** electric guitar if tablature was left out on any page and no page has a staff pair for two hands; else piano.
  It is worked out from the stored reading, so it also holds for pages that are already in the library. **(call)** It is never
  stored, so a better guess in a later version helps old pieces too. No other sign counts: few notes or a low range prove nothing.
- **Sounds:** upright piano for the piano; clean and crunch for the guitar. Clean is the default **(call)**. The chosen sound is
  remembered for each instrument, so changing to the piano and back keeps crunch.

### Where to choose

The "Piano" switch in the bar gets the name and picture of the instrument, and still shows or hides its unit (`K`). An arrow beside it,
as on the pedal button, opens a menu:

    Instrument      ● Piano
                    ○ Electric guitar
    Sound           ● Clean
                    ○ Crunch

"Sound" is there only if the instrument has more than one. Beside a sound that isn't on the device yet stands its size.

## Written and sounding notes

Guitar music is written an octave higher than it sounds. (Under a treble clef with a small 8 below, notes are read as low as they sound, and named so.
The app doesn't lower those again.) With the guitar, the app plays all notes of its staves an octave lower and
finds the places on the neck for the pitch that sounds. The note names stay as written, so that they match the sheet **(call)**. The
voice is not moved.

Chords are strummed, in the app and in MIDI files: the strings sound 20 ms after one another, faster in very short chords, so that the last
one comes within the first third of the chord. On the beat it goes from the low string to the high one, between the beats back up. Arrows
that are printed in the sheet aren't read, since homr doesn't report them.

## The guitar's unit

What belongs to the piano goes when the guitar is chosen: the rows and colours for left and right, the choice of hands (`H`) and the
sustain pedal (`P`). The piano's choices come back with it. All staves that aren't the voice make one row, "Guitar".

Where tablature has lines of its own (added later), each line has a button with its number in the bar (`1` to `9`), as the hands have for the
piano. Lines that are on are heard, have a row with their notes, and the band stands on each of them, in one piece where they follow each
other. The neck shows one of them: "Show on the neck" in another row changes that, and if that line is switched off, the first of the others
takes its place. One line always stays on. Small numbers at the left edge of the page, beside the current system, say which is which. All is kept for each piece.

### The neck

    fret             1    3    5    7    9    12   15
    thin E string    -    -    -    -    -    -    -
    B string         ●    -    -    -    -    -    -
    G string         -    -    ○    -    -    -    -
    ...

- Lying, with the nut on the left and the thin string on top, as in tablature. Six strings, standard tuning (E A D G B E), 22 frets.
- The place to press is a filled dot with the note's name. The others are small rings without a name, so the difference isn't only in
  the colour. An open string has its dot left of the nut.
- It shows frets 0 to 12, or up to the highest one used. On a phone it shows only the frets used on the current line, at least five,
  with their numbers **(call)**; the piano also shows only the octaves of the line there.
- A note that the neck doesn't have still sounds and keeps its name in the row, with the hint "not on the neck".
- Help and the menu say that the places are the app's suggestion and can differ from the tablature. Where fret numbers are read, the
  places are the printed ones (added later, see the [plan](../plans/2026-12-25-fret-numbers.md)).

### Which place it suggests

- One note for each string, and all pressed frets of a chord within four frets. Open strings don't count for that.
- Over the whole piece the hand moves as little as possible; between equal ways, the lower frets win.
- The suggestion depends only on the notes, not on how the user got there: the same step always shows the same places.
- If a chord can't be played that way, as with a piano piece, it shows places for as many notes as possible, from the lowest and highest
  inwards. The rest get only rings.

## Sound

- **Clean:** a recorded electric guitar, about 25 notes cut as the piano's were, at most 3 MB. First choice is FreePats' clean electric
  guitar (CC0 according to its page; check the licence file). Before downloading, ask the user.
- **Crunch:** the same recording through an amplifier that the app computes with Web Audio: louder, distorted, then without the harsh
  highs. All notes go through one amplifier, so chords growl together. No second download.
- **Listen first:** before anything else is built, a local test page plays the same bars clean and in two or three kinds of crunch. The
  user picks. If none is good enough, crunch waits, or gets its own recording.
- All sounds are equally loud. A note ends where it is written to end, with the short fade of a damped string.

### Downloading and keeping

- The upright piano and the woodblock stay among the files that every visitor gets. The guitar's files don't belong to those.
- They are downloaded when a piece with that sound is opened or the sound is chosen, then kept on the device for offline use, each version
  apart. They come from the app's own address, like everything else.
- Until they are there, or without a connection, the simple tones play that the app has now, and the line below the controls says
  "The guitar sound couldn't be loaded." after a failure. The next time it tries again. The piano's sound is not a stand-in, as that
  would look like a wrong setting **(call)**.
- Where the browser keeps nothing, it is downloaded for each visit.

## Downloads of the piece

MIDI files get the guitar's sound number and the lower octave. MusicXML keeps the written notes, and says that they sound an octave lower
and which instrument it is. Neither has pedal marks then.

## Help and texts

The tour has no "hands" topic for a guitar piece, and one about the neck instead. "The piano is the only instrument so far" goes. The
credits name the recording. All texts in the four languages.

## How it is built

- **Instruments are data plus a view:** name, picture, sounds, how many semitones lower it sounds, whether it has hands and a pedal, and
  the component that shows a step. Nothing else in the app asks which instrument it is.
- **Fingering is a unit of its own** without a screen: from the notes of all steps to places. It is tested with made-up notes.
- **The scan stays as it is.** Leaving out tablature also reports that there was some.
- An older version of the app that opens a newer export ignores the two new settings.

## Approaches

1. **Guitar first (chosen):** neck, clean, crunch, guess and menus; the piano keeps its one sound for now. Something to try soonest.
2. **All sounds at once:** the guitar would wait for choosing and cutting the other recordings.
3. **Only computed sounds:** nothing to download, but guitar and harpsichord would sound artificial.

## Done when

- A scanned page with tablature opens as electric guitar, without a new scan, and sounds an octave lower than on the piano.
- Changing instrument and sound works for any piece, and both are still chosen after a reload and in an imported backup.
- A visitor who only uses the piano downloads nothing of the guitar.
- A guitar piece that was opened once plays with its sound offline.
- Each printed tablature the user compares is plausible to play as suggested. It need not be the same.

## Known limits

- Muted strikes, printed as "x", are read as normal notes by the scanner.
- Some notes are read wrong. They can be corrected on the neck, which also sets the string.
- A page where the scanner didn't notice the tablature at all opens as piano; one click changes that.

## Left to the builder

The look of the neck, the pictures for the buttons, wording, the exact weights for the hand's movements, and names in the code.
