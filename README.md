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

## Running the test page

The page needs `proof/site`, built as above. Build it again after every change in `proof/web`.

    python -c "import sys; sys.path.insert(0, 'proof'); import drive; print(drive.Server(8000).url); input('Enter stops')"

Open the printed address with `?pages=taint-p2-scan.png` added. `pages` takes one or more files from `proof/web/images`,
separated by commas. With `&nosw=1` the page does not start its service worker and scans on one thread, but only in a
browser that has not installed it on an earlier visit: use a private window, or clear the site data first.

GitHub Pages can't send the headers that threads need, so a service worker (`proof/web/sw.js`) adds them. It also keeps
the files a scan needs, so the next scan works offline. The first visit reloads the page once.
Everything the page runs or loads is in a folder named after the version, so files of two versions never mix.

    python -m pytest proof/tests/test_page.py       # needs google-chrome; about 9 minutes
    printf '%s\n' "first_visit or missing" "on_one_thread or once_if or headers or already" "works_offline or new_version or an_old_file" cut_off "full_storage or gone or blocked or secure" |
        xargs -P5 -d '\n' -I{} python -m pytest -q proof/tests/test_page.py -k {}      # the same in parallel, about 2 minutes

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
