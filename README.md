# SheetCursor

A free web app that helps people read sheet music. It reads PDFs and photos on your own device and shows which notes
and keys to play. Nothing is uploaded.

Status: the app is being built. The [practice view](docs/superpowers/plans/2026-12-22-practice-view.md) comes first: it
opens a built-in example, steps through it and plays it, in four languages, but can't scan or open other sheets yet.
[Step 0](docs/superpowers/plans/2026-12-22-step-0-proof.md), a short test of the risky parts in `proof/`, is done:
[the approach works](docs/step-0-findings.md). Its test page stays online until the app can scan. The full design is in
[docs](docs/superpowers/specs/2026-12-22-sheet-music-reader-design.md).

## The app

It is in `app/`, built with Svelte and Vite. It needs Node.js 26.15.1 and, for the tests, Google Chrome.

    cd app
    npm ci                  # the exact versions of package-lock.json; no browser is downloaded
    npm run dev             # a server that shows changes at once
    npm run build           # the site, into app/dist
    npm test                # type check, unit tests and browser tests, all at the same time

A build stops if a library that ends up in the app has no licence text; `virtual:credits` lists them for the app
([credits.ts](app/scripts/credits.ts)). The app registers no service worker. `app/public/sw.js` only removes the one of
the scan test page, which used to be at the app's address.

**Help:** the "?" button lists all keys and starts a tour that demonstrates each function with the real controls and then puts
everything back; the first visit offers it too.

**Languages:** English, German, French and Italian. The app follows the browser until one is chosen in the settings. The
code has the English texts, inside `t("…")`, or `english("…")` if they reach `t()` through a variable. `de.ts`, `fr.ts` and
`it.ts` in `app/src/text` translate them; a test finds missing and unused ones.

**Keys:** left and right arrow or Page Up and Page Down step, the space bar plays and pauses, `L` loop, `H` hands, `K` piano,
`V` voice, `M` sound of the notes, `T` metronome, `P` sustain pedal.

## Building the test site

    pip install -r proof/requirements.txt   # Python 3.12
    python proof/build_site.py              # assembles proof/site from the downloads pinned in proof/pins.json
    python -m pytest proof/tests/test_build.py

The first build downloads about 200 MB into `proof/cache/`. The credits and licences of everything the site ships are
in [credits.html](proof/web/credits.html).

## Running the test page

The page needs `proof/site`, built as above. Build it again after every change in `proof/web`.

    python -c "import sys; sys.path.insert(0, 'proof'); import drive; print(drive.Server(8000).url); input('Enter stops')"

Open the printed address and press one of the scan buttons; nothing large is downloaded before that. "Choose a photo
and scan it" and, on phones and tablets, "Take a photo and scan it" read a picture on the device; it is not sent or
stored, and the report calls it "own photo". To start a scan with the
address, add `?pages=faehrmann-scan.png`. `pages` takes one or more files from the site's `images` folder, separated by
commas. With `&nosw=1` the page does not start its service worker and scans on one thread, but only in a
browser that has not installed it on an earlier visit: use a private window, or clear the site data first.

GitHub Pages can't send the headers that threads need, so a service worker (`proof/web/sw.js`) adds them. It also keeps
the files a scan needs, so the next scan works offline. The first visit reloads the page once.
With "automatic", the page first tries the GPU on a small piece of a page and uses it only if at least 99.5% of the
result equals the one without GPU. It remembers the answer until the next version. While it scans, the page keeps a note
in the browser. If the tab gets killed, the next visit finds the note, says so and waits, even with `pages`.
Use one tab only: a second one opened during a scan finds the note too and wrongly reports a crash.
It also keeps the screen on during a scan, where the browser allows it; the report says whether that worked.

homr cuts a page into pieces and gives the GPU 8 of them at once (a batch). Fewer at once need less graphics memory. The
choices "GPU, batch 8" and "GPU, batch 2" set this number and need a GPU that passed the same check. In the address,
`&batch=4` or any other positive whole number does the same, also without a GPU. Anything else is ignored.

Two parameters are only for the tests: `fakegpu=wrong` pretends there is a GPU that gives wrong results, and `nojspi=1`
pretends the browser lacks JSPI, which the scan needs. The tests run without a GPU. To give headless Chrome a real one on
Linux, set `CHROME_FLAGS="--use-angle=vulkan --enable-features=Vulkan"`. `drive.run` also reports the most memory the tab
(`renderer_mb`) and the graphics chip (`vram_mb`, only with an AMD GPU) needed.

Everything the page runs or loads is in a folder named after the version, so files of two versions never mix.

    python -m pytest proof/tests/test_page.py       # needs google-chrome and psutil; about 15 minutes
    printf '%s\n' "first_visit or missing" "on_one_thread or once_if or headers or failed_memory" "published or new_version or an_old_file or comes_back" cut_off "full_storage or gone or blocked or secure" "wrong_results or killed or crash_note or large_download" "large_photo or four_pages or stays_on" own_photo batch |
        xargs -P9 -d '\n' -I{} python -m pytest -q proof/tests/test_page.py -k {}      # the same in parallel, about 4 minutes

## Publishing

Every push to `main` builds both sites on GitHub and runs `test_build.py` and `npm test`. If all succeed, it publishes the
app at https://renegrob.github.io/sheetcursor/ and the scan test page at https://renegrob.github.io/sheetcursor/scan-test/
([pages.yml](.github/workflows/pages.yml)). This needs, once, "GitHub Actions"
as the source under Settings > Pages, and the release `sources-step-0` with the source files that
[credits.html](proof/web/credits.html) links to. GitHub's servers may show the old version for about 10 minutes.

This checks the published test page on a first, a second and an offline visit. Each line should show `True 4`, then 1 reload
on the first visit and 0 on the others, and no error:

    python - <<'END'
    import sys, tempfile
    from pathlib import Path
    sys.path.insert(0, "proof")
    import drive
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        for offline in (False, False, True):
            r = drive.run("pages=faehrmann-scan.png", base_url="https://renegrob.github.io/sheetcursor/scan-test/",
                          profile=Path(profile), offline=offline, limit=600)
            print(r.get("isolated"), r.get("threads"), r.get("reloads"), [page["error"] for page in r["pages"]])
    END

## Running the step 0 code

What we have learned so far is in [step 0 findings](docs/step-0-findings.md).

The other step 0 code needs a Python with [homr](https://github.com/liebharc/homr) (models already downloaded, see
`homr --init`), `verovio`, `pypdfium2`, `pytest`, `psutil` and `Pillow`, plus Google Chrome to make PDFs. It reads its
test pages from a copy of [sheet-music-photos](https://github.com/liebharc/sheet-music-photos), which you put in `vendor/photos/`
inside a folder of your choice; point `SPIKE_DIR` at that folder (default: `../spike`).

    python -m pytest proof/tests            # all tests
    python proof/typeset/read.py            # score homr on the engraved pages (a few minutes on a CPU)

## The built-in example

`examples/fuer_elise.py` makes the piece the app will start with: the page picture, a MusicXML file of its notes that
says where they are on it, as a scan would, the places of its lines and bars, and title and tempo. It needs `verovio`, `Pillow` and Google Chrome; the test needs only `verovio` and `pytest`. The notes are from the
[Mutopia Project's edition](https://www.mutopiaproject.org/ftp/BeethovenLv/WoO59/fur_Elise_WoO59/fur_Elise_WoO59.ly),
typeset by Stelios Samelis and placed in the public domain.

    python -m pytest examples
    python examples/fuer_elise.py app/public/pieces/fuer-elise

## Licence

[AGPL-3.0](LICENSE), without any warranty. The app shows everything it uses, with the licence texts, under Settings >
About and licences. What isn't a JavaScript library is listed in [credits.ts](app/src/settings/credits.ts): the recordings
Upright Piano KW (FreePats) and VCSL, both CC0 1.0, "Für Elise" from the Mutopia Project, typeset by Stelios Samelis, public
domain, and the music font Leipzig, SIL Open Font License 1.1.
