# Step 0 findings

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
  could mark such notes as "too low to read reliably".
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
