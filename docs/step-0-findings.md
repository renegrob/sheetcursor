# Step 0 findings

## Can homr read typeset (computer-made) PDFs?

**So far: yes for clean, simple pages, with one weak spot. Real typeset PDFs have not been tested yet.**

### What we did

We took the 7 pages that have a human-checked score (voice and piano, two songs from the 1920s). We let notation
software (Verovio) draw each score again as a clean A4 PDF, gave that PDF to homr, and compared every note with the
score. "Fully right" means right pitch, right length and right place in the bar, the same measure we used for scans.

The score files do not say that the two piano staves belong together, although the printed pages show this with a
brace (the curly bracket at the left). We added the brace before drawing.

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

### The weak spot: without the brace, one page fails

Drawn without the brace, the total is **94.2%**, below 95%. Six pages are still 100%, but 'Taint So page 3 falls to
59.8% (0 wrong pitch, 1 wrong rhythm, 110 missing, 103 extra). The page ends with a single short bar on its own line.
There homr found only two of the three staves, and then put the whole page on one staff instead of three. The notes
were largely read, but they ended up in the wrong place. A scorer and a player both see that as badly wrong.

The brace is the only difference between the two runs, and normal piano music has one. Still, the lesson for the app is
that **one missed staff can scramble a whole page**, not just one bar.

### Why 100% is probably too optimistic

- The drawn pages are simpler than real ones: no lyrics, no chord diagrams, and fewer markings than the originals.
- They come from one program with one music font, at one size.
- Only two songs, both moderately easy.
- Only notes are compared. Ties, slurs, dynamics and repeat signs are not checked.

### Real typeset PDFs

**Not done yet.** Downloading some real PDFs and checking them by eye still has to be done.

To repeat the numbers: `python proof/typeset/read.py` (add `--no-brace` for the second run).
