# Sheet music reader

A free web app that helps people read sheet music. It reads PDFs and photos on your own device and shows which notes
and keys to play. Nothing is uploaded.

Status: the app is not built yet. The current work is [step 0](docs/superpowers/plans/2026-12-22-step-0-proof.md), a
short test of the risky parts, in `proof/`. The full design is in
[docs](docs/superpowers/specs/2026-12-22-sheet-music-reader-design.md).

## Running the step 0 code

What we have learned so far is in [step 0 findings](docs/step-0-findings.md).

The code needs a Python with [homr](https://github.com/liebharc/homr) (models already downloaded, see `homr --init`),
`verovio`, `pypdfium2`, `pytest` and `Pillow`, plus Google Chrome to make PDFs. The test pages come from
[sheet-music-photos](https://github.com/liebharc/sheet-music-photos) and are not part of this repository. Put a copy in
`vendor/photos/` inside a folder of your choice and point `SPIKE_DIR` at that folder (default: `../spike`).

    python -m pytest proof/tests            # tests
    python proof/typeset/read.py            # score homr on the engraved pages (a few minutes on a CPU)
