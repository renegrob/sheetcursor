# SheetCursor

A free web app that helps people read sheet music. It reads PDFs and photos on your own device and shows which notes
and keys to play. Nothing is uploaded.

Status: the app is not built yet. The current work is [step 0](docs/superpowers/plans/2026-12-22-step-0-proof.md), a
short test of the risky parts, in `proof/`. The full design is in
[docs](docs/superpowers/specs/2026-12-22-sheet-music-reader-design.md).

## Building the test site

    pip install -r proof/requirements.txt   # Python 3.12
    python proof/build_site.py              # assembles proof/site from the downloads pinned in proof/pins.json
    python -m pytest proof/tests/test_build.py

The first build downloads about 200 MB into `proof/cache/`. The credits and licences of everything the site ships are
in [credits.html](proof/web/credits.html).

## Running the step 0 code

What we have learned so far is in [step 0 findings](docs/step-0-findings.md).

The other step 0 code needs a Python with [homr](https://github.com/liebharc/homr) (models already downloaded, see
`homr --init`), `verovio`, `pypdfium2`, `pytest` and `Pillow`, plus Google Chrome to make PDFs. It reads its test pages
from a copy of [sheet-music-photos](https://github.com/liebharc/sheet-music-photos), which you put in `vendor/photos/`
inside a folder of your choice; point `SPIKE_DIR` at that folder (default: `../spike`).

    python -m pytest proof/tests            # all tests
    python proof/typeset/read.py            # score homr on the engraved pages (a few minutes on a CPU)

## Licence

[AGPL-3.0](LICENSE).
