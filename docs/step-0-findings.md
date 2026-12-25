# Step 0 findings

## The answers in short

Step 0 ended on 2026-12-22. **The approach works, so we go on with the practice view.**

| Question | Answer |
|---|---|
| Does the workaround for the headers work on GitHub Pages? | **Yes**, for the page and the scanner's worker, with 4 threads after one reload, and offline too. [Details](#the-published-page-2026-12-22) |
| Can a tablet scan? | **Not tested, as there was no tablet. A phone can:** an Android phone with Chrome 159 read four pages in a row in 53 to 66 seconds each, far below the limit of 180 (the plan asked for five; there are only four sample pages now), and a full photo in 2 minutes, with at most 688 MB for the scanner. [Details](#scans-on-a-phone-2026-12-22) |
| Do smaller batches save memory? | **Yes**, about 0.8 to 0.9 GB of graphics memory with batches of 2, for at most 2% more time, on a desktop graphics card. The phone managed homr's 8 as well. [Details](#do-smaller-batches-save-memory) |
| How well does homr read typeset PDFs? | **Mostly without a mistake.** Shared stems and beams between hands or voices can ruin the rhythm, and very low notes the pitch, probably very high ones too (not measured). [Details](#can-homr-read-typeset-computer-made-pdfs) |

All times "on the computer" come from one desktop computer (12-core AMD Ryzen 9 3900X, Radeon RX 7600 series). **An ordinary
laptop was not tested** and is probably slower.

The scan test page, with which the scans in the browser were measured, went away once the app could read sheets itself. The last
commit on `main` that has the page and its scripts is d605b7a, and the README there says how to build and run them.

Still open, and to be checked by hand before the first release: an ordinary laptop, a tablet, Safari, Firefox, Chrome on Windows and macOS, other
phones, and really shaky photos.

## The pages the numbers come from

**The sample pages were replaced before publishing.** The pages of 'Taint So and Mister Gallagher, on which many of the
numbers below were measured, are public domain in the USA. But Willard Robison, the composer of 'Taint So, died in 1968,
so the song is protected in Switzerland until the end of 2038, and it is disputed who wrote Mister Gallagher, the piece on
the photo. The numbers stay as they were measured. Those of the new pages are [at the end](#the-new-sample-pages).

## Can homr read typeset (computer-made) PDFs?

**Yes for most typeset pages we tried, but not for all. Two of three real PDFs, one easy and one hard, were read without a
single wrong note in the part we checked. In the third, a Chopin prelude where the two hands share stems and beams,
the pitches are almost all right but the rhythm is badly wrong.**

### What we did

We took the 7 pages that have a human-checked score (voice and piano, two songs from the 1920s). We let notation
software (Verovio) draw each score again as a clean A4 PDF, gave that PDF to homr, and compared every note with the
score. "Fully right" means right pitch, right length and right place in the bar, the same measure we used for scans.

The score files do not say that the two piano staves belong together, although the printed pages show this with a
brace (the curly bracket at the left).

**The order matters, so here it is.** Our first run drew the files as they are, without the brace, and scored **94.2%**,
below the 95% at which we would stop. We then added the brace, because the printed pages have one, and ran again. Nothing
else was changed.

### Result with the piano brace (as on the printed pages)

| Page | Notes | Fully right | Wrong pitch | Wrong rhythm | Missing | Extra |
|---|---|---|---|---|---|---|
| Mister Gallagher, page 1 | 332 | 100% | 0 | 0 | 0 | 0 |
| Mister Gallagher, page 2 | 289 | 100% | 0 | 0 | 0 | 0 |
| Mister Gallagher, page 3 | 257 | 100% | 0 | 0 | 0 | 0 |
| 'Taint So, page 1 | 273 | 100% | 0 | 0 | 0 | 0 |
| 'Taint So, page 2 | 211 | 100% | 0 | 0 | 0 | 0 |
| 'Taint So, page 3 | 276 | 100% | 0 | 0 | 0 | 0 |
| 'Taint So, page 4 | 291 | 100% | 0 | 0 | 0 | 0 |
| **All 7** | **1929** | **100%** | **0** | **0** | **0** | **0** |

This is above the 95% we need. Scans of the same pages reached 97.6%.

The notes per page for Mister Gallagher pages 2 and 3 differ from the scan test. There, one bar was counted on page 3,
where it is printed, although the score file has it at the end of page 2. Here each page is drawn from its own file, so no
such correction is needed. The total is the same.

### The weak spot: without the brace, one page fails

Drawn without the brace, the total is **94.2%**, below 95%. Six pages are still 100%, but 'Taint So page 3 falls to
59.8% (0 wrong pitch, 1 wrong rhythm, 110 missing, 103 extra). The page ends with a single short bar on its own line.
There homr found only two of the three staves, and then put the whole page on one staff instead of three. The notes
were largely read, but they ended up in the wrong place. A scorer and a player both see that as badly wrong.

The brace is the only difference between these two runs, and normal piano music has one. The failure also depends on the
page layout, not only on the brace: in one more test, without the brace but with the line breaks stored in the score
files (so the lone last bar is gone), the total was **99.9%**, with 1 missing note. Still, the lesson for the app is
that **one missed staff can scramble a whole page**, not just one bar.

### Why 100% is probably too optimistic

- The drawn pages are simpler than real ones: no lyrics, no chord diagrams, and fewer markings than the originals.
- They come from one program with one music font, at one size.
- Only two songs, both moderately easy.
- Only notes are compared. Ties, slurs, dynamics and repeat signs are not checked.

### Real typeset PDFs

We took three free piano PDFs from the Mutopia Project and gave homr page 1 of each. We wrote down about the first 100
notes from the enlarged print **before** looking at homr's reading, compared the two lists by script, and looked at
every difference again in the print. None of the differences was a mistake in our own list.

| Piece | Notes checked | Wrong pitch | Wrong length | Missing | Extra |
|---|---|---|---|---|---|
| Bach, Prelude in C, BWV 846 (easy), bars 1-6 | 108 | 0 | 0 | 0 | 0 |
| Joplin, Maple Leaf Rag (hard), pickup and bars 1-6 | 100 | 0 | 0 | 0 | 0 |
| Chopin, Prelude Op. 28 No. 15 (hard), bars 1-7 | 102 | 1 | 39 | 2 | 1 |

**The easy piece passes:** 0 errors, and the limit is 5 in 100.

One Chopin note has both a wrong pitch and a wrong length, so 41 of its 102 printed notes are wrong or missing.
Ties count as one note per notehead. Grace notes are left out (one in the Chopin part, which homr found).

**Bach and Joplin.** Ties, repeat signs, first and second endings, clef changes and accidentals were right too, and
every bar adds up. Comparing the rest of page 1 with the print showed no wrong notes.

**What goes wrong in the Chopin:**

- **Triplets that are not there (26 notes).** Plain left-hand notes, 25 eighths and one quarter, are read as triplets.
- **A group of 7 fast notes (6 wrong lengths, 1 missing, 1 wrong pitch).** homr reads it as two triplets of 3. The
  same happens in bar 23.
- **Notes shared by two voices or two hands (7 other wrong lengths, 1 missing).** A half note that is also part of a
  group of eighths is read as a half note only, so the next notes start too late. Stems that run from one staff to the
  other cause trouble too. One right-hand note ended up in the left hand.
- **Bars that are too long.** 11 of the 23 bars on the page do not add up to 4 beats (bars 1-7, 13, 19, 22 and 23), some
  reach 6 or more. In the checked part about 60 of the 102 notes start at the wrong time. A player would hear this, and
  a cursor would drift.
- **Wrong bars that do add up.** Bars 8, 20 and 21 have wrong note lengths but still 4 beats. Checking that bars add up
  finds most of the bad bars, not all.

The bars with plain writing (9-12 and 14-18) looked right. So the trouble depends on how the music is written, not on
the page as a whole.

In all three pieces homr leaves out text, crescendo and diminuendo signs, and pedal marks. Notes are not affected.

**A longer piece, made with another program.** We also ran a private, copyrighted piano piece in typeset PDF form: 80
bars on 6 pages. Only the numbers are published here. This PDF stores its note heads as characters with exact positions,
so a script could work out every printed pitch.

| Notes printed | Found | Extra | Wrong pitch | Bars that don't add up |
|---|---|---|---|---|
| 1918 | 1918 | 0 | 13 (0.7%) | 1 of 80 |

- **All 13 wrong pitches are very low notes.** The lowest C on the piano (C1) was wrong 8 of 8 times, A0 1 of 1, D1 3 of
  17 (read as D sharp), and one C2.
- **Likely cause: homr was never taught such low notes.** Its training code leaves out music with more than 5 ledger
  lines, as it counts them. In the bass clef that excludes C1 and everything below, and in the treble clef C7 and
  everything above. D1 is just inside the limit. The notes were not cut off: they are visible in the image homr reads,
  and reading with larger margins did not fix them (11 and 18 wrong pitches instead of 13, C1 still wrong every time).
- homr's separate step that locates note heads does see most of them, and there C1 lies clearly below E1. So the app
  could mark such notes as "too low to read reliably". We reported this to homr as
  [issue 271](https://github.com/liebharc/homr/issues/271).
- The bar check found the one bar with a wrong rhythm, but none of the wrong pitches.
- Rhythm was only checked by whether bars add up and whether the hands line up, not note by note.
- The title page has no staves, and homr reports that as an error. The app should skip such pages.

**Limits of this check:**

- The three Mutopia pieces: about 100 notes each. The rest of page 1 was only compared by eye, without a full count, and later
  pages were not checked.
- Claude did the checking from enlarged images, not a musician. Bach and Joplin are well-known pieces, which could
  make a reader see what it expects.
- The three Mutopia PDFs come from the same notation program (LilyPond). Other programs draw music differently. The
  private piece comes from another one, which adds only one more example.
- They are famous free scores. We don't know whether homr was trained on them, which would make its result look better.
- Where one printed notehead belongs to two voices, we counted the longer length. homr sometimes gave such a note
  twice, once per voice (2 times). We did not count that as extra.
- Nothing on these pages has an octave sign (8va), so that is untested.

To repeat the numbers for the drawn pages: `python proof/typeset/read.py` (add `--no-brace` for the run without the brace).

## Do smaller batches save memory?

**Yes. On our test computer, batches of 4, 2 and 1 all save far more than 300 MB of graphics memory and cost almost no
time. The notes stay the same. By our rule, all three help. We have not measured this on a tablet yet.**

homr cuts a page into pieces of 320 x 320 pixels. One model, the segmentation, marks on each piece where the staves and
notes are. homr gives the graphics chip 8 pieces at once (a batch). We tried 8, 4, 2 and 1. Before measuring, we decided
that smaller batches "help" if they save at least 300 MB of graphics memory and cost at most 50% more time.

| Page | Batch | Graphics memory, peak | Saved | Time for the page | More time | Segmentation alone | Tab memory, peak |
|---|---|---|---|---|---|---|---|
| 'Taint So, page 2, scan | 8 | 1452 MB | | 17.4 s (17.2-17.5) | | 0.71 s | 1189-1192 MB |
| | 4 | 808 MB | 644 MB | 17.7 s (17.6-17.7) | 2% | 0.75 s | 1191-1196 MB |
| | 2 | 551 MB | 901 MB | 17.7 s (17.6-17.7) | 2% | 0.82 s | 1138-1192 MB |
| | 1 | 419 MB | 1033 MB | 17.9 s (17.7-18.1) | 3% | 0.91 s | 1147-1205 MB |
| Mister Gallagher, page 1, photo | 8 | 1372 MB | | 21.6 s (21.4-22.0) | | 0.63 s | 1184-1203 MB |
| | 4 | 776 MB | 596 MB | 21.7 s (21.6-21.9) | 0% | 0.69 s | 1130-1187 MB |
| | 2 | 551 MB | 821 MB | 21.7 s (21.6-21.8) | 0% | 0.76 s | 1186-1190 MB |
| | 1 | 419 MB | 953 MB | 22.2 s (21.9-22.6) | 3% | 0.84 s | 1185-1200 MB |

- **The verdict is not close.** The smallest saving is about twice the limit. The segmentation alone takes 6 to 10%
  longer with batches of 4, 15 to 21% with 2, and 28 to 34% with 1, so even a device where it takes most of the time would stay
  under 50%, if it slows down in the same way.
- **The memory of the tab does not shrink.** It stays at about 1.2 GB with every batch size. Smaller batches
  only help if graphics memory is what runs out.
- **Most of the saving comes early.** From 8 to 2 saves 821 to 901 MB, from 2 to 1 another 132 MB.
- With the page open and no scan, Chrome used 34 MB of graphics memory and 157 to 158 MB for the tab. The table includes
  these.
- The notes were the same in all 24 scans of the table, for each page. For 'Taint So they also equal what homr reads
  outside the browser.

**How we measured.** One scan at a time in headless Chrome on Linux with an AMD Radeon RX 7600 series card, 4 threads,
three times for each row, in a different order each time. All files were already stored and the check of the GPU was
already done. Times are averages with the lowest and highest in brackets, without the roughly 5 seconds for getting ready. The
memory was read about 12 times per second for Chrome's graphics process and for the tab; the peak of
graphics memory differed by at most 1 MB between the three runs.

**Limits of this check:**

- One fast desktop graphics card with its own memory. A tablet's graphics chip is slower and shares its memory with
  everything else, so both the saving and the extra time can differ there.
- Two pages, one page per visit.
- A shorter peak than about a tenth of a second could have been missed.

The rows above were measured on earlier pages, which were replaced, so they can't be repeated exactly. To
measure a new page in the same way, check out commit d605b7a, build the test page there and call `drive.run("pages=faehrmann-scan.png&batch=2", profile=folder)` from
`proof/drive.py` twice with a GPU, as the README of that commit explains. `folder` is the `Path` of a new, empty
folder, the same for both calls. Use the second report: the first visit also downloads everything and checks the GPU,
which can change the peak a little (560 instead of 551 MB in one of two tries). Check that `mode` is "gpu", and read
`vram_mb` and `renderer_mb`.

## The new sample pages

Four scans from SLUB Dresden took their place, named in the [README](../README.md#the-test-pages). We measured each once per
setting, on the same computer and in the same way as above.

| Page | Setting | Time for the page | Notes read | Graphics memory, peak (`vram_mb`) | Tab memory, peak (`renderer_mb`) |
|---|---|---|---|---|---|
| Fährmann | GPU, automatic (8) | 21.3 s | 259 | 1372 MB | 1147 MB |
| | GPU, batch 2 | 21.5 s | 259 | 550 MB | 1156 MB |
| | no GPU | 32.6 s | 259 | | 1224 MB |
| Mayer | GPU, automatic (8) | 22.4 s | 404 | 1372 MB | 1193 MB |
| | GPU, batch 2 | 22.0 s | 404 | 550 MB | 1205 MB |
| | no GPU | 31.1 s | 404 | | 1190 MB |
| Mendelssohn | GPU, automatic (8) | 25.6 s | 525 | 1372 MB | 1199 MB |
| | GPU, batch 2 | 25.3 s | 525 | 550 MB | 1159 MB |
| | no GPU | 34.4 s | 525 | | 1187 MB |
| Beyer | GPU, automatic (8) | 26.6 s | 495 | 1371 MB | 1136 MB |
| | GPU, batch 2 | 26.4 s | 495 | 550 MB | 1127 MB |
| | no GPU | 35.5 s | 495 | | 1187 MB |

- The two batch sizes gave the same notes on every page. With and without the GPU, three pages were the same. On the
  Mendelssohn page, one note (D5) was put in another voice; its pitch, start and length are the same.
- Outside the browser, homr reads the same as the browser without the GPU on three pages. On the Beyer page, one bar (the
  fourth) differs in two ways: homr puts one F sharp in the right hand, without its sharp, outside the browser, and in the
  left hand in the browser; and only outside the browser it adds a rest in a second voice of the left hand. We did not
  look for the cause.
- "Notes read" is what homr found, right or wrong. We did not check these pages against the print.
- In the GPU check, on a piece of the Fährmann page, 100% of the labels were the same with and without the GPU.

## The published page (2026-12-22)

The scan test page, then at https://renegrob.github.io/sheetcursor/, version 5950f9a08bb3, page `faehrmann-scan.png`, no GPU, 4 threads. One run each.

| Visit | Scan | Start to end | Notes |
|---|---|---|---|
| Headless Chrome, first visit, with the download | 32.1 s | 49 s | identical to the stored result, in a separate run |
| The same, offline, right after the first visit | 32.1 s | 39 s | same number |
| The same, second visit online | 32.3 s | 39 s | same number |
| Everyday Chrome 159 on Linux | 32 s | not measured | same number |

- GitHub built and published the page in 71 seconds. It arrives cross-origin isolated after one reload, as planned.
- Everyday Chrome on this Linux desktop computer offers no GPU to pages, so the automatic mode scans without it.
- A browser that refuses service workers still opens the page, but with 1 thread and without the offline mode. Seen in the
  browser built into the Claude app; no scan was made there.

## A phone photo of a printed page (2026-12-22)

A private page, so only numbers: piano, 10 measures, 470 notes, photographed by hand with a phone (3072 x 4080), slightly
tilted, with a shadow and handwritten note names on it. Scanned on the desktop computer without the GPU, reduced to 3200 pixels on
the long side: 31 seconds.

- All 470 notes have the same pitch, start and length as in the scan of the same page from its PDF.
- Checked by eye against the print, one note is wrong, in both scans: the lowest C of the bass clef, read as A2. This is the
  known weakness with very low notes. Its measure adds up, so the "check this measure" mark can't find it.
- The handwriting was not taken for notes.

## How good a photo has to be (2026-12-22)

The same phone photo (470 notes) and a second one (659 notes) were made worse step by step and read again. "Sharpness" is
the number of edges as steep as the page's own that fit across the page, with the grain taken off.

| Picture | Sharpness | Notes as in the sharp photo |
|---|---|---|
| As taken | 1048 | 470 of 470 |
| 1000 pixels wide | 651 | 470 of 470 |
| 700 pixels wide | 497 | 470 of 470 |
| Slight blur (radius 3) | 388 | 429 of 470 |
| Blur (radius 5) | 257 | 0 of 470 |
| Second photo as taken | 920 | 659 of 659 |
| Second photo, blurred (radius 2) | 296 | 73 of 659 |
| Lower third blurred | 1026, worst tenth 219 | 378 of 470 |
| Much darker (40 %) | 482 | 470 of 470 |
| Almost black (20 %) | 145 | 3 of 470 |
| Strong grain | 437, worst tenth 216 | 470 of 470 |

- Limits: below 330 "blurred", below 450 "a bit soft", worst tenth below 280 "blurred in places", paper darker than 80 of 255
  "too dark". Every picture that lost notes is caught. The darker and the grainy one are warned about without need.
- Blur does far more harm than few pixels. A blurred page still gives notes, only wrong ones, so the check must come first.
- The blur and the grain are artificial, from two photos. Real shaky or badly focused photos still have to be tried.
- The check takes 1 to 3 seconds per picture on the desktop computer.

## A guitar page with tab (2026-12-22)

A private page, so only numbers: a phone photo, three lines, each with one normal staff and three tab staves.

- The normal staff was right in all 16 measures (59 notes), compared by eye with the print.
- The scanner takes the tab staves for staves with a C clef and gives rests and a few invented notes. They can be recognised
  by that and left out.

## A guitar page with a tab staff that homr missed (2026-12-25)

A private page, so only numbers: a slightly blurred phone photo with a shadow, four lines, each with one normal and one tab staff.

- homr found 7 of the 8 staves. The lines then had different numbers of staves, and it strung all of them into one part: 16 bars
  instead of 9, seven of them from the tab. It also took the second and third line for one.
- The app now recognises such lines by their C clef with hardly a note, leaves them out and makes each other staff a line
  ([tab.ts](../app/src/scanner/tab.ts)). That gives the 9 printed bars on 4 lines, also for pages that were read before.
- Wrong notes stay wrong: in the first line most of the low notes on ledger lines are 2 to 4 semitones too high.

## A small screenshot (2026-12-22)

A private page, so only numbers: piano, six flats, 16 measures, a screenshot of only 503 x 731 pixels. All 220 notes and the
four ties are right, compared by eye with the enlarged picture. Its sharpness is 390, but only because it has few pixels: the
edges are as steep as they can be. So such a picture gets "small picture" instead of a warning about blur.

## A dense screenshot (2026-12-22)

A private page, so only numbers: piano, five flats, 16 measures, 820 x 1095 pixels, many four-note chords, ties and
syncopation. Compared by eye with the enlarged picture: 334 of 338 notes are right, and all lengths and ties.

- The four wrong ones are in three right-hand chords with two notes right next to each other: three are one step too low, one
  lost its flat because the natural sign beside the chord belongs to its neighbour.
- All three measures add up, so "check this measure" can't find them. Chords with neighbouring notes are a candidate for the
  "check this note" mark, like very low and very high notes.

### Without the graphics chip (2026-12-25)

The highest memory of the tab in Chrome on the test computer, with four runs side by side, so the times are rough. The notes were the same every time.

| Batch | Once ready | Fährmann | Mendelssohn |
|---|---|---|---|
| 8 | 1,125 MB | 1,383 MB, 37 s | 1,361 MB, 45 s |
| 2 | 1,127 MB | 1,265 MB, 46 s | 1,223 MB, 52 s |
| 1 | 1,132 MB | 1,207 MB, 40 s | 1,249 MB, 47 s |

So batches of 2 are now used here too.

## Safari on an iPhone (2026-12-25)

- On an iPhone 13 Pro, reading was cut off twice, the second time with Safari's own message that a problem occurred repeatedly.
- The likely cause, not confirmed on the phone: Safari 26 takes gigabytes to compile the build of ONNX Runtime Web for WebGPU
  ([WebKit 304810](https://bugs.webkit.org/show_bug.cgi?id=304810), [ONNX Runtime 26827](https://github.com/microsoft/onnxruntime/issues/26827)).
  People there report that the build without the GPU is stable. So the app doesn't use the GPU in Safari or any browser of an iPhone.
- Still open: whether the 1.2 GB that are left are little enough.

## Scans on a phone (2026-12-22)

An Android phone with Chrome 159, on the published page (version 5950f9a08bb3). The figures are from the page's own report.
GPU found, check passed (100.00% the same), 4 threads, automatic batch size (8). Four pages in one go:

| Page | Time | Notes | As on the desktop | Memory of the scanner |
|---|---|---|---|---|
| Fährmann | 55 s | 259 | 259 | 573 MB |
| Mayer | 53 s | 404 | 404 | 632 MB |
| Mendelssohn | 59 s | 525 | 525 | 632 MB |
| Beyer | 66 s | 495 | 495 | 632 MB |

- An earlier scan of the Fährmann page alone took 58 s, also with 259 notes. Getting ready took 22 s, and 8 s on the later run.
- Memory stopped growing after the second page, and nothing crashed with batch 8. So this phone doesn't need batch 2.
- A page takes about 2.3 to 2.6 times as long as on the desktop computer with its GPU.
- Only the number of notes was compared, not each note.
- An own photo, on the next version (cee50e114d19): the private piano page from above, 470 notes as on the desktop computer, in
  119 s with 688 MB. That is about twice the time of a sample page, and nothing crashed. The screen was kept on.
- A scan of one page in airplane mode worked too, on the user's word; no figures were noted.
- Not tried yet: other phones, a tablet, Safari.
- A plain picture field opened only the gallery on this phone, not the camera. Version b8be246b0900
  has a second button that opens the camera, and it works on this phone: a new photo of the private piano page, which didn't
  fill the picture, gave 470 notes again, in 117 s with 688 MB. Only the number was compared.
- Version 5950f9a08bb3 didn't keep the screen on, so a phone's screen lock could get in the way of a longer scan. The next one does.

## Notes far from the staff (2026-12-25)

A page drawn with Verovio: 48 treble notes from C6 to D8 and 48 bass notes from A0 to B2, rising, falling and mixed. Read on the desktop computer.

- homr places no head that has more than four ledger lines, so the first version of the marks would have seen none of them. Its
  model for the picture does find them. `scanner/bridge.py` now hands them over beside the others, as `far`: heads with a stem,
  of a usual size, and at most 9.5 staff spaces away from the staff.
- homr itself placed 44 of the 96 heads, and this gave 50 more. The four sample pages have none, so nothing else is mistaken for one there.
- Heights in half staff spaces above the lowest line: B6 at 18.0 to 18.5 and C7 at 19.0 to 19.4; D1 at -9.9 to -9.7 and C1 at
  -11.0 to -10.8. So a head above 18.7 or below -10.5 marks its note.
- homr read none of the marked heights right: C7 and higher became notes up to B6, and C1 and lower became higher
  notes. On this page with nothing but far notes it also misread some of the others, which get no mark.
- Not found: whole notes (they have no stem), and heads further away than that.
- Bars that don't add up on the sample pages: 1 on Beyer, 2 on Mendelssohn, none on Mayer.
- Pages read before this version have no such heads stored. They get marks for bars at once, and for far notes when they are read again.
