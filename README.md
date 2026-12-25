# SheetCursor

A free web app that helps people read sheet music and practise it. You add your own sheets as photos, pictures or PDFs. The app
reads their notes on your own device, shows which notes and keys to play, and marks your place on the sheet. Nothing is uploaded.

**Open it: https://renegrob.github.io/sheetcursor/**

It needs no account and comes in English, German, French and Italian.

## What it can do

It opens in the library. Its first piece is an example, the first part of Beethoven's "Für Elise", so all but the reading can be
tried at once.

- **Library:** keeps your pieces, with names and tags. Pages can be put in order, deleted, moved to another piece and marked
  as checked.
- **Adding sheets:** photos from the camera, pictures and PDFs. It says at once which pictures are blurred, too small or too dark,
  and you can turn the pages and put them in order before you add them. If the tab is closed before that, they wait for your next visit.
- **Reading the notes:** one page after the other in the background. You can practise the pages that are ready, and the others
  appear below them by themselves. A page can be read again, and the reading before that is kept. Some notes are misread, so
  compare each page with the paper.
- **Correcting notes:** the pencil above the sheet starts it. Choose a note and press the right key or place on the neck, or use the arrow
  keys. Length, time and hand can be changed too, notes tied, added and deleted, and repeats set with how often they are played. Each
  change can be undone, and a page can go back to how it was read. A "!" marks places where a mistake is likely; it finds only some of them.
- **Practising:** a band marks your place on the sheet, with the note names of each hand and the keys on a keyboard. Step from note to
  note, or tap the sheet to jump there. With one hand chosen, the band is only on its staff. Rests are steps too, where nothing shown sounds. Play it at a tempo you choose, with or without the notes' sound, with a metronome, both hands or
  one, a passage in a loop, and the sustain pedal as marked or set by a rule. Notes are written as C D E, German (H, B) or Do Re Mi.
- **Electric guitar:** a sheet with tablature opens with a guitar's neck instead of the keyboard. A dot shows where to press each note, and
  rings show its other places. It sounds an octave lower than written, as guitar music does, clean or crunch, and chords are strummed.
  The arrow beside the instrument's button changes instrument and sound for any piece. Without tablature, the places are worked out
  from the notes.
- **Fret numbers:** tablature with stems is read as a line of its own, with its rhythm, frets and strings. The buttons
  1, 2, 3 switch each line on and off, the band stands on all that are on, and one of them is on the neck. Numbers without stems only say where the notes above
  them are played. Triplets aren't recognised, bends, slides and
  other ways to play are left out, and some numbers are misread, so compare them too.
- **Backup:** one, some or all pieces go into one file, with pictures and notes, which can be imported on any device. The app reads
  each file back before you save it, and says which pieces are not backed up.
- **Playing along:** with a MIDI keyboard connected, the band waits until you have pressed the right keys. Right ones get a tick, wrong
  ones a cross and their name. With one hand chosen, the app plays the other. Works in Chrome, Edge and Firefox, not in Safari.
- **Downloads for other programs:** a piece as MusicXML for notation programs or as MIDI for sound programs, from its "⋯" menu, with
  the instrument, tempo and pedal you chose. The MIDI file also follows "as printed" or "with repeats". Neither has the pictures, so
  neither is a backup.
- **Help:** the "?" button has a tour that shows each function with the real controls, tips for good photos, and all keys.
- **Offline:** it works without internet after the first visit, and can be installed like an app. Reading does too, once its scanner
  is on the device.

**Keys:** left and right arrow or Page Up and Page Down step, the space bar plays and pauses, `L` loop, `H` hands, `K` piano or guitar,
`V` voice, `M` sound of the notes, `T` metronome, `P` sustain pedal, `A` play along, `E` correct notes. While correcting: up and down arrow for the pitch, `Delete`, `Ctrl+Z` and `Esc`.

Still to come: correcting first and second endings, clefs, keys and time signatures, playing along in tempo, and more
instruments.

## What it needs

Practising needs only a current browser. On phones the sheet keeps the current line at the top, a finger scrolls to any other, and
the keyboard shows the octaves it needs.

**Reading sheets** needs more:

- a browser with JSPI: Chrome or Edge from version 137. Firefox from 153 and Safari from 27 should have it too, but weren't tried
- about 330 MB of free storage. The scanner is downloaded once, and only after the app has told you the size and you agreed: about
  219 MB, or 233 MB on a device whose graphics chip can help (in Safari and on iPhones the app doesn't use it, as the tab would run out of memory)
- a device with 4 GB of memory or more

In our tests a printed page took 20 to 35 seconds on a fast desktop computer. On one Android phone it took about 1 minute, and a
photo 2 minutes. Where a device can't read sheets, the app says why, and all the rest works, also with pieces from a backup file.

## Your data

- Pictures and notes stay in your browser. They leave the device only when you export or share them.
- The app and its scanner come from GitHub's servers, which see that request as with any website, but no sheet music.
- Pictures lose the place and all else that the camera noted in them. JPEG, PNG and WebP keep every pixel, and the note how the
  camera was held. Other kinds, such as HEIC, are saved anew as JPEG, at most 3200 pixels long.
- Clearing the browser's data deletes your pieces, and some browsers do that by themselves. The app says how much is stored and whether
  the browser may delete it. So make backups.
- If the browser blocks site data, pieces last only for the visit, and the scanner is downloaded again each time.
- Most sheet music is protected by copyright. Please add only sheets you are allowed to use.

## Not tested yet

Automatic tests run in Chrome on Linux, and pages were read there for real. Nobody has tried these yet:

- the app on a real phone or tablet, neither reading nor practising, nor installed. Only the test page before it, with an earlier build of
  the scanner, read sheets on one Android phone
- an iPhone, also with the silent switch on, which may mute the app
- Safari
- Firefox beyond a brief try of the practice screen, headless on Linux, in which it showed the sheet, stepped and played
- Chrome and Edge on Windows and macOS
- an ordinary laptop, also one without a graphics card
- updates of an installed app
- the sound, by ear
- the German, French and Italian texts, by native speakers
- playing along with a real MIDI keyboard; so far only with a virtual one on Linux
- the downloads: the MusicXML files in notation programs such as MuseScore, and the MIDI files by ear

## For developers

Part 1, the [practice view](docs/superpowers/plans/2026-12-22-practice-view.md), and part 2, the
[scanner and the library](docs/superpowers/plans/2026-12-23-scanner-and-library.md), are built, and so is
the [electric guitar](docs/superpowers/plans/2026-12-25-electric-guitar.md). Part 3,
[correcting notes](docs/superpowers/plans/2026-12-25-correcting-notes.md), is built too.
The [design](docs/superpowers/specs/2026-12-22-sheet-music-reader-design.md) describes all of it.

| Folder | What is in it |
|---|---|
| `app/` | the app |
| `scanner/` | builds the files with which the app reads sheets, from pinned downloads |
| `examples/` | makes the built-in example |
| `proof/` | step 0: how well typeset pages are read, and sample pages for the tests |
| `docs/` | design, plans and the [findings of step 0](docs/step-0-findings.md) |

## Building the app

It is in `app/`, built with Svelte and Vite. It needs Node.js 26.15.1 and, for the tests, Google Chrome.

    cd app
    npm ci                  # the exact versions of package-lock.json; no browser is downloaded
    npm run dev             # a server that shows changes at once
    npm run build           # the site, into app/dist
    npm test                # type check and unit tests, then the browser tests
    npm run test:scan       # scans real pages, about 4 minutes; needs scanner/dist and a graphics chip, so not on GitHub

A build stops if a library that ends up in the app has no licence text; `virtual:credits` lists them for the app
([credits.ts](app/scripts/credits.ts)). What the scanner consists of is credited by hand in
[scanner-credits.ts](app/src/settings/scanner-credits.ts), and a test compares that with `scanner/pins.json`. Its licence texts are among
the scanner's files, at `scanner/<address>/licenses/`: the app gets them from there when someone opens one, and keeps all of them with the
scanner, so that they can be read offline too. Those named `*-files.txt` are notices that `scanner/build.py` finds inside the files of the
Python packages and of Python itself;
`test_build.py` fails if another package has some. "About and licences" with the credits is loaded only when it is opened.

**Instruments and sounds:** an instrument is a record in [instruments.ts](app/src/instruments/instruments.ts), and how its sounds are made
is in [voicings.ts](app/src/player/voicings.ts). Sounds in a folder of `sounds/` are downloaded only by those who choose them. The service
worker then keeps them in a cache of their own, `sheetcursor-sounds`, for all versions.

**Offline and threads:** a service worker, [sw.ts](app/src/sw.ts), keeps the files of the app on the device (about 7 MB, with PDF.js)
and adds the two headers that threads need, which GitHub Pages can't send. It starts once the app is shown and idle. A page has
threads only if it was loaded through the worker, so the first visit reloads once, when "Add sheet music" is opened
([isolate.ts](app/src/offline/isolate.ts)). Without the worker all works, but online and with one thread. The scanner keeps its own files.
On the first visit the page helps the worker: it fetches the files ahead, 32 at once, as Chrome gives a worker that is being
installed only 3 downloads at once. The worker then takes them from the browser's cache.

The build lists every file with its SHA-256 in `sw.js` and makes the version from that list
([service-worker.ts](app/scripts/service-worker.ts)). A new version is used only once all its files are there and match; only
what has changed is downloaded. It starts when no tab has the old one, or when the only tab starts again, which then reloads once
([newest.ts](app/src/offline/newest.ts)). The old version's files stay until a page of the new one has started. A page tells the
service worker the address of its code, so that it gets the files of its own version ([page.ts](app/src/offline/page.ts)). With the
browser's data saver on, the app is stored only when "Add sheet music" is opened. Whatever a reload would cut off, such as an
export, calls `busy()` ([busy.ts](app/src/busy.ts)). The development server has no service worker, and the browser tests block it,
except [offline.spec.ts](app/tests/offline.spec.ts), [retired.spec.ts](app/tests/retired.spec.ts) and the real scans.

[pdfjs-files.ts](app/scripts/pdfjs-files.ts) puts PDF.js's worker, fonts and decoders into the app, at `pdfjs/<version>/`. The app
loads PDF.js (about 2 MB, fonts and decoders only if a PDF needs them) with the first PDF. Work by others inside PDF.js is credited in
[pdfjs-credits.ts](app/src/settings/pdfjs-credits.ts). A build stops if a new version has something else packed into it. It is
the "legacy" build, as the other one needs browsers newer than Chrome 137.

**Export files** are zips: `sheetcursor.json` names the app, the format's version and the pieces, and each piece has a folder with
`piece.json`, its pictures and what the scanner found. [backup.ts](app/src/library/backup.ts) writes and reads them. Raise `FORMAT` there
with a change that older versions of the app can't read. An import checks the whole file first and adds all chosen pieces or none.

**Help:** the "?" button starts a tour that demonstrates each function with the real controls and then puts everything back
([topics.ts](app/src/help/topics.ts)). In the library it opens the example for that, and the first visit offers it. Below the tour,
questions fold open ([Answers.svelte](app/src/help/Answers.svelte)).

**Reading pages:** [queue.svelte.ts](app/src/scanner/queue.svelte.ts) gives one page after the other to the scan worker, in one tab
at a time (a lock named `sheetcursor-scan`), and stores each before the next. [device.ts](app/src/scanner/device.ts) decides whether
this device can read, with or without the graphics chip. [remembered.ts](app/src/scanner/remembered.ts) keeps in the browser's storage what the trial
of the chip gave, how long a page takes, and a note while a page is read. A note that is left over means that the tab was closed or
died: the app then asks before it goes on. Only if it died does that count, and after two in a row for the same page it does
without the chip, and then without reading, until someone chooses "Try anyway". Without the service worker, which adds the headers
that threads need, reading works on one thread.

**Reading fret numbers:** after a page is read, [tab.ts](app/src/library/tab.ts) gives its picture to a worker of its own
([app/src/frets](app/src/frets)), also for pages that were read before. [staves.ts](app/src/frets/staves.ts) finds and straightens the
staves with six strings, [numbers.ts](app/src/frets/numbers.ts) reads the numbers with a small network,
[rhythm.ts](app/src/frets/rhythm.ts) the stems and beams, and [score.ts](app/src/frets/score.ts) adds the lines to the MusicXML as
parts. Raise `VERSION` in [read.ts](app/src/frets/read.ts) when the reading changes: pages are then read again, except those with
corrected fret numbers. The network learned only from numbers that
[train.py](tools/frets/train.py) draws with free fonts. `python tools/frets/train.py 120` (NumPy, OpenCV and Pillow, about 5 minutes) makes its
weights anew.

**Languages:** English, German, French and Italian. The app follows the browser until one is chosen in the settings. The
code has the English texts, inside `t("…")`, or `english("…")` if they reach `t()` through a variable. `de.ts`, `fr.ts` and
`it.ts` in `app/src/text` translate them; a test finds missing and unused ones. Only the message for browsers that are
too old for the app is in `app/index.html`, in all four languages, because they may not be able to read the app's code.

## Building the scanner's files

    pip install -r scanner/requirements.txt   # Python 3.12
    python scanner/build.py                   # makes scanner/dist from the downloads pinned in scanner/pins.json
    python -m pytest scanner

The first build downloads about 225 MB into `scanner/cache/`. Every file in `scanner/dist` is at an address made from its
content, `<address>/<name>`, so after an update a browser downloads only what has changed. Pyodide with its packages, ONNX
Runtime and the licences are folders with one address each, because their files belong together. `files.json` lists all files,
with their size and SHA-256.

The app gets this list as `virtual:scanner-files` ([scanner-files.ts](app/scripts/scanner-files.ts)). `npm run dev` and the
browser tests serve the files at `scanner/`; start them again after building the scanner. `npm run build` does not copy
them: the workflow does. If they are on another host, name it when building the app:
`SCANNER_BASE=https://example.org/scanner/ npm run build`. The app builds and passes its tests without `scanner/dist` too;
the list is then empty.

## Publishing

Every push to `main` builds the scanner's files and the app on GitHub and runs `test_build.py` and `npm test`. If all succeed, it
publishes the app at https://renegrob.github.io/sheetcursor/, with the scanner's files in `scanner/`
([pages.yml](.github/workflows/pages.yml)). This needs, once, "GitHub Actions" as the source under Settings > Pages, and
the release `sources-step-0` with the source files that the credits of FFmpeg link to. GitHub's servers may show the old version for
about 10 minutes.

Before a push, run `npm run test:scan`, as GitHub can't. After it, try the published app: a first visit, adding a page, the one reload,
reading, and a visit offline.

**The scan test page** of step 0 was at `scan-test/` until part 2 was done. [app/public/scan-test](app/public/scan-test) leads its
visitors to the app: its service worker replaces the old one and deletes what that page has stored, about 230 MB. For those who
never go there again, the app's own service worker deletes these files too. Else it leaves this folder alone. Keep it for as long as
someone may still have the old page.

## Running the step 0 code

What we learned is in the [step 0 findings](docs/step-0-findings.md). They also say at which commit the scan test page can still be built.

The code needs a Python with [homr](https://github.com/liebharc/homr) (models already downloaded, see `homr --init`), `verovio`,
`pypdfium2`, `pytest` and `Pillow`, plus Google Chrome to make PDFs. It reads its test pages from a copy of
[sheet-music-photos](https://github.com/liebharc/sheet-music-photos), which you put in `vendor/photos/` inside a folder of your
choice; point `SPIKE_DIR` at that folder (default: `../spike`).

    python -m pytest proof/tests            # all tests
    python proof/typeset/read.py            # score homr on the engraved pages (a few minutes on a CPU)

`proof/web` has the sample pages that the app's tests read, and the service worker of the old scan test page, unchanged, with which they
check that it goes.

## The built-in example

`examples/fuer_elise.py` makes the piece the app starts with: the page picture, a MusicXML file of its notes that
says where they are on it, as a scan would, the places of its lines and bars, and title and tempo. It needs `verovio`, `Pillow` and Google Chrome; the test needs only `verovio` and `pytest`. The notes are from the
[Mutopia Project's edition](https://www.mutopiaproject.org/ftp/BeethovenLv/WoO59/fur_Elise_WoO59/fur_Elise_WoO59.ly),
typeset by Stelios Samelis and placed in the public domain.

    python -m pytest examples
    python examples/fuer_elise.py app/public/pieces/fuer-elise

## Licence and credits

© 2026 the SheetCursor contributors. SheetCursor is free software under [AGPL-3.0](LICENSE), without any
warranty. The app shows these credits and all licence texts under Settings > About and licences. There it also tells its version,
which is the time of the last commit in UTC, and whether the site has a newer one ([version.ts](app/scripts/version.ts)).

### The app's credits

- [SheetCursor](https://github.com/renegrob/sheetcursor): AGPL-3.0 ([text](LICENSE)).
- [svelte 5.63.0](https://svelte.dev): MIT ([text](https://github.com/sveltejs/svelte/blob/svelte%405.63.0/LICENSE.md)).
- [pdfjs-dist 6.5.438](https://mozilla.github.io/pdf.js/): Apache-2.0
  ([text](https://github.com/mozilla/pdf.js/blob/v6.5.438/LICENSE)). Opens PDFs. It contains the following parts, whose licence texts are
  in the app:
- [core-js](https://github.com/zloirock/core-js): MIT ([text](app/src/settings/licences/core-js.txt)). Adds what older browsers lack.
- [webpack](https://github.com/webpack/webpack): MIT ([text](app/src/settings/licences/webpack.txt)). A few lines that hold PDF.js's
  files together.
- [PDFium](https://pdfium.googlesource.com/pdfium/): BSD-3-Clause, Apache-2.0. Opens JBIG2 pictures in a PDF.
- [OpenJPEG](https://github.com/uclouvain/openjpeg): BSD-2-Clause. Opens JPEG 2000 pictures in a PDF.
- [qcms](https://github.com/FirefoxGraphics/qcms): MIT. Converts colours.
- [Brotli](https://github.com/google/brotli): MIT ([text](app/src/settings/licences/brotli.txt)). Unpacks compressed data.
- [Xpdf](https://github.com/mozilla/pdf.js/blob/v6.5.438/src/core/flate_stream.js): Apache-2.0, by Glyph & Cog. Unpacks compressed data.
- [MurmurHash3](https://github.com/aappleby/smhasher): Apache-2.0, as written by Opera Software. Recognises data seen before.
- [Emscripten, musl, libc++](https://github.com/emscripten-core/emscripten): MIT, Apache-2.0 WITH LLVM-exception
  (texts: [Emscripten](app/src/settings/licences/emscripten.txt), [musl](app/src/settings/licences/musl.txt),
  [libc++](app/src/settings/licences/libcxx.txt)). The runtime code of the picture decoders.
- [Rust, wasm-bindgen, dlmalloc](https://github.com/rust-lang/rust): Apache-2.0. The runtime code of the colour conversion.
- [Foxit fonts](https://pdfium.googlesource.com/pdfium/): BSD-3-Clause. For PDFs that don't contain their fonts.
- [Adobe CMap Resources](https://github.com/adobe-type-tools/cmap-resources): BSD-3-Clause. For Chinese, Japanese and Korean text.
- [Compact ICC Profiles](https://github.com/saucecontrol/Compact-ICC-Profiles): CC0 1.0. A colour profile for printed colours.
- [homr](https://github.com/liebharc/homr): AGPL-3.0 ([homr-LICENSE](https://github.com/liebharc/homr/blob/36cd065c3bbd67c05e8592c4b124f775b5bf9ae9/LICENSE), [homr-LICENSE_EXCEPTION.md](https://github.com/liebharc/homr/blob/36cd065c3bbd67c05e8592c4b124f775b5bf9ae9/LICENSE_EXCEPTION.md)). Reads the notes. Unmodified, at commit 36cd065.
  Uses homr (https://github.com/liebharc/homr), licensed under AGPL-3.0
  With the homr app permission, an additional permission under section 7 of the AGPL.
  Sources: [homr, commit 36cd065](https://github.com/liebharc/homr/tree/36cd065c3bbd67c05e8592c4b124f775b5bf9ae9).
- [homr model weights](https://github.com/liebharc/homr/releases/tag/onnx_checkpoints): CC BY-SA 4.0 ([homr-LICENSE_WEIGHTS.md](https://github.com/liebharc/homr/blob/36cd065c3bbd67c05e8592c4b124f775b5bf9ae9/LICENSE_WEIGHTS.md), [cc-by-sa-4.0.txt](scanner/licenses/cc-by-sa-4.0.txt), [homr-LICENSE_FAQ.md](https://github.com/liebharc/homr/blob/36cd065c3bbd67c05e8592c4b124f775b5bf9ae9/LICENSE_FAQ.md)). The models with which homr recognises the notes. We repackaged the decoder as a loop that also gives its second choice and how sure it is. Its weights are unchanged, and it has the same licence.
  homr model weights by the homr contributors, https://github.com/liebharc/homr, licensed under CC BY-SA 4.0
  Sources: [homr's notes on the training data and its licences](https://github.com/liebharc/homr/blob/36cd065c3bbd67c05e8592c4b124f775b5bf9ae9/LICENSE_FAQ.md#model-weights).
- [oemer](https://github.com/BreezeWhite/oemer): MIT ([text](https://raw.githubusercontent.com/BreezeWhite/oemer/dbe2a933d630d0f74805d717960eb259473f5978/LICENSE)). homr's segmentation model is adapted from it.
- [Polyphonic-TrOMR](https://github.com/NetEase/Polyphonic-TrOMR): Apache-2.0 ([text](https://raw.githubusercontent.com/NetEase/Polyphonic-TrOMR/d1aa83a34fb4a05f33ceb4f917917b88600a9bc6/LICENSE)). homr's symbol recognition is based on it.
- [relieur](https://github.com/papoteur-mga/relieur): Apache-2.0 ([text](https://raw.githubusercontent.com/papoteur-mga/relieur/ad2576ce307af8573428a804b99b49df09de9c94/LICENSE)). A part of homr is based on it.
- [Pyodide 314.0.8](https://github.com/pyodide/pyodide/tree/314.0.8): MPL-2.0 ([text](https://raw.githubusercontent.com/pyodide/pyodide/314.0.8/LICENSE)). Runs Python in the browser.
  - libffi: MIT ([text](https://raw.githubusercontent.com/libffi/libffi/f08493d249d2067c8b3207ba46693dd858f95db3/LICENSE))
  - hiwire: MPL-2.0 ([text](https://raw.githubusercontent.com/pyodide/hiwire/6a1e67280a15d929ebeceee54a6358c9c8d5f697/LICENSE))
  - zlib 1.3.1: Zlib ([text](https://raw.githubusercontent.com/madler/zlib/v1.3.1/LICENSE))
  - bzip2 1.0.6: bzip2 ([text](https://raw.githubusercontent.com/emscripten-ports/bzip2/1.0.6/LICENSE))
  - SQLite 3.39.0: Public domain ([text](https://raw.githubusercontent.com/sqlite/sqlite/version-3.39.0/LICENSE.md))
  - liblzma (XZ Utils 5.2.2): Public domain ([text](https://raw.githubusercontent.com/xz-mirror/xz/v5.2.2/COPYING))
  - Zstandard 1.5.7: BSD-3-Clause ([text](https://raw.githubusercontent.com/facebook/zstd/v1.5.7/LICENSE))
  - stackframe, error-stack-parser: MIT ([text](https://raw.githubusercontent.com/pyodide/pyodide/314.0.8/src/js/vendor/stackframe/LICENSE))
- [CPython 3.14](https://github.com/python/cpython/tree/v3.14.2): PSF-2.0 ([text](https://raw.githubusercontent.com/python/cpython/v3.14.2/LICENSE)). Python itself with its standard library, inside Pyodide.
  - Expat 2.7.3: MIT ([text](https://raw.githubusercontent.com/python/cpython/v3.14.2/Modules/expat/COPYING))
  - HACL*: MIT ([text](https://raw.githubusercontent.com/python/cpython/v3.14.2/Modules/_hacl/Hacl_Hash_SHA2.h))
  - libmpdec: BSD-2-Clause ([text](https://raw.githubusercontent.com/python/cpython/v3.14.2/Doc/license.rst))
  - Other code that CPython incorporates: [text](https://raw.githubusercontent.com/python/cpython/v3.14.2/Doc/license.rst), [notices in its files](https://github.com/python/cpython/tree/v3.14.2/Lib)
- [Emscripten 5.0.3](https://github.com/emscripten-core/emscripten/tree/5.0.3): MIT or NCSA ([text](https://raw.githubusercontent.com/emscripten-core/emscripten/5.0.3/LICENSE)). The runtime code of the scanner's WebAssembly programs.
  - musl: MIT ([text](https://raw.githubusercontent.com/emscripten-core/emscripten/5.0.3/system/lib/libc/musl/COPYRIGHT))
  - libc++: Apache-2.0 WITH LLVM-exception ([text](https://raw.githubusercontent.com/emscripten-core/emscripten/5.0.3/system/lib/libcxx/LICENSE.TXT))
  - libc++abi: Apache-2.0 WITH LLVM-exception ([text](https://raw.githubusercontent.com/emscripten-core/emscripten/5.0.3/system/lib/libcxxabi/LICENSE.TXT))
  - libunwind: Apache-2.0 WITH LLVM-exception ([text](https://raw.githubusercontent.com/emscripten-core/emscripten/5.0.3/system/lib/libunwind/LICENSE.TXT))
  - compiler-rt: Apache-2.0 WITH LLVM-exception ([text](https://raw.githubusercontent.com/emscripten-core/emscripten/5.0.3/system/lib/compiler-rt/LICENSE.TXT))
  - MiniLZ4: MIT ([text](https://raw.githubusercontent.com/emscripten-core/emscripten/5.0.3/third_party/mini-lz4.js))
  - dlmalloc: Public domain
- [NumPy 2.4.6](https://github.com/numpy/numpy/tree/v2.4.6): BSD-3-Clause, BSD-2-Clause, 0BSD, MIT, Zlib, CC0-1.0 ([text](https://github.com/numpy/numpy/blob/v2.4.6/LICENSE.txt), [_pep440.py](https://github.com/numpy/numpy/blob/v2.4.6/numpy/_utils/_pep440.py)). A Python package that homr needs.
- [OpenCV 4.11.0](https://github.com/opencv/opencv-python): Apache-2.0, MIT ([text](https://github.com/opencv/opencv-python/blob/86/LICENSE.txt)). A Python package that homr needs.
  This software is based in part on the work of the Independent JPEG Group.
  OpenCV is under Apache-2.0, its Python package under MIT. OpenCV's own third-party file also covers upstream's desktop wheels, so it names libraries that are not in this build.
  - Detectors of faces, eyes and people (cv2/data): BSD-3-Clause ([texts in the files](https://github.com/opencv/opencv/tree/4.11.0/data/haarcascades)). By Intel, Joseph Howse, Hannes Kruppa and Bernt Schiele, Modesto Castrillon-Santana and others.
  - libjpeg 9f: IJG (the text is in the app)
  - libpng 1.6.55: libpng ([text](https://raw.githubusercontent.com/pnggroup/libpng/v1.6.55/LICENSE))
  - libtiff 4.4.0: libtiff ([text](https://gitlab.com/libtiff/libtiff/-/raw/v4.4.0/COPYRIGHT))
  - libwebp 1.2.2: BSD-3-Clause ([text](https://raw.githubusercontent.com/webmproject/libwebp/v1.2.2/COPYING))
  - zlib 1.3.1: Zlib ([text](https://raw.githubusercontent.com/madler/zlib/v1.3.1/LICENSE))
  - Protocol Buffers: BSD-3-Clause ([text](https://raw.githubusercontent.com/opencv/opencv/4.11.0/3rdparty/protobuf/LICENSE))
  - FlatBuffers: Apache-2.0 ([text](https://raw.githubusercontent.com/opencv/opencv/4.11.0/3rdparty/flatbuffers/LICENSE.txt))
  - ADE 0.1.2e: Apache-2.0 ([text](https://raw.githubusercontent.com/opencv/ade/v0.1.2e/LICENSE))
  - SoftFloat 3c: BSD-3-Clause ([text](https://raw.githubusercontent.com/opencv/opencv/4.11.0/modules/core/3rdparty/SoftFloat/COPYING.txt))
- [FFmpeg 4.4.1](https://github.com/FFmpeg/FFmpeg/tree/n4.4.1): LGPL-2.1-or-later ([ffmpeg-LGPL.txt](https://raw.githubusercontent.com/FFmpeg/FFmpeg/n4.4.1/COPYING.LGPLv2.1), [ffmpeg-LICENSE.txt](https://raw.githubusercontent.com/FFmpeg/FFmpeg/n4.4.1/LICENSE.md)). Part of OpenCV.
  FFmpeg 4.4.1 is statically linked into OpenCV's cv2 module in the OpenCV package this app ships. Copyright (c) the FFmpeg developers. It is covered by the GNU Lesser General Public License, version 2.1 or later.
  You may modify FFmpeg and relink cv2 with your version. For that you need the files below, which you can download from us or from the original projects, and Emscripten 5.0.3.
  Sources: [FFmpeg-n4.4.1.tar.gz, the source code of FFmpeg](https://github.com/renegrob/sheetcursor/releases/download/sources-step-0/FFmpeg-n4.4.1.tar.gz); [opencv-python-4.11.0.86.tar.gz, the source code of the cv2 module, OpenCV included](https://github.com/renegrob/sheetcursor/releases/download/sources-step-0/opencv-python-4.11.0.86.tar.gz); [pyodide-recipes-314-20260911-cv2.tar.gz, the build instructions and patches from Pyodide for FFmpeg, cv2, libwebp and libtiff](https://github.com/renegrob/sheetcursor/releases/download/sources-step-0/pyodide-recipes-314-20260911-cv2.tar.gz); [SHA256SUMS, the checksums of these three files](https://github.com/renegrob/sheetcursor/releases/download/sources-step-0/SHA256SUMS); [Emscripten 5.0.3](https://github.com/emscripten-core/emscripten/tree/5.0.3); [Original: FFmpeg n4.4.1](https://github.com/FFmpeg/FFmpeg/tree/n4.4.1); [Original: opencv-python 4.11.0.86](https://files.pythonhosted.org/packages/17/06/68c27a523103dad5837dc5b87e71285280c4f098c60e4fe8a8db6486ab09/opencv-python-4.11.0.86.tar.gz); [Original: pyodide-recipes 314-20260911, libffmpeg](https://github.com/pyodide/pyodide-recipes/tree/314-20260911/packages/libffmpeg); [Original: pyodide-recipes 314-20260911, opencv-python](https://github.com/pyodide/pyodide-recipes/tree/314-20260911/packages/opencv-python); [Original: pyodide-recipes 314-20260911, libwebp](https://github.com/pyodide/pyodide-recipes/tree/314-20260911/packages/libwebp); [Original: pyodide-recipes 314-20260911, libtiff](https://github.com/pyodide/pyodide-recipes/tree/314-20260911/packages/libtiff).
- [Pillow 12.2.0](https://github.com/python-pillow/Pillow/tree/12.2.0): MIT-CMU, Apache-2.0 ([text](https://github.com/python-pillow/Pillow/blob/12.2.0/LICENSE), [IcoImagePlugin.py](https://github.com/python-pillow/Pillow/blob/12.2.0/src/PIL/IcoImagePlugin.py)). A Python package that homr needs.
  This software is based in part on the work of the Independent JPEG Group.
  Portions of this software are copyright © 2024 The FreeType Project (www.freetype.org). All rights reserved.
  Only the reader of icon files is under Apache-2.0.
  - libjpeg 9f: IJG (the text is in the app)
  - FreeType 2.13.3: FTL ([freetype-FTL.txt](https://raw.githubusercontent.com/freetype/freetype/VER-2-13-3/docs/FTL.TXT), [freetype.txt](https://raw.githubusercontent.com/freetype/freetype/VER-2-13-3/LICENSE.TXT))
  - libtiff 4.4.0: libtiff ([text](https://gitlab.com/libtiff/libtiff/-/raw/v4.4.0/COPYRIGHT))
  - libwebp 1.2.2: BSD-3-Clause ([text](https://raw.githubusercontent.com/webmproject/libwebp/v1.2.2/COPYING))
  - zlib 1.3.1: Zlib ([text](https://raw.githubusercontent.com/madler/zlib/v1.3.1/LICENSE))
- [typing_extensions 4.15.0](https://github.com/python/typing_extensions/tree/4.15.0): PSF-2.0 ([text](https://github.com/python/typing_extensions/blob/4.15.0/LICENSE)). A Python package that homr needs.
- [ONNX Runtime Web 1.31.1](https://github.com/microsoft/onnxruntime/tree/v1.31.1): MIT ([onnxruntime.txt](https://raw.githubusercontent.com/microsoft/onnxruntime/v1.31.1/LICENSE), [onnxruntime-third-party.txt](https://raw.githubusercontent.com/microsoft/onnxruntime/v1.31.1/ThirdPartyNotices.txt)). Runs the models.
  The second text covers the libraries built into it.
- [Upright Piano KW](https://freepats.zenvoid.org/Piano/acoustic-grand-piano.html): CC0 1.0
  ([text](app/src/settings/licences/cc0-1.0.txt)). The sound of the piano, from the FreePats project, trimmed for this app.
- [FSBS electric guitar](https://freepats.zenvoid.org/ElectricGuitar/clean-electric-guitar.html): CC0 1.0
  ([text](app/src/settings/licences/cc0-1.0.txt)). The sounds of the electric guitar, from the FreePats project, trimmed for this app.
- [Versilian Community Sample Library (VCSL)](https://github.com/sgossner/VCSL): CC0 1.0
  ([text](app/src/settings/licences/cc0-1.0.txt)). The woodblock of the metronome, trimmed for this app.
- [Für Elise](https://www.mutopiaproject.org/ftp/BeethovenLv/WoO59/fur_Elise_WoO59/fur_Elise_WoO59.ly): public domain
  ([as its source file says](https://www.mutopiaproject.org/ftp/BeethovenLv/WoO59/fur_Elise_WoO59/fur_Elise_WoO59.ly)).
  The example, from the Mutopia Project, typeset by Stelios Samelis. Its page was drawn anew with Verovio.
- [Leipzig](https://github.com/rism-digital/leipzig): SIL Open Font License 1.1
  ([text](app/src/settings/licences/ofl-1.1.txt)). The music font on the page of the example.

### The test pages

The tests read one page of each of these works, in `proof/web/images`. The app doesn't contain them. The scans are by SLUB Dresden
(Saxon State and University Library) and came through [sheet-music-photos](https://github.com/liebharc/sheet-music-photos), commit
e03314b. We rendered its PDFs as images at 200 dpi in 64 shades of grey.

- *An seinem Grabe*, no. 7 of *Zehn kleine Lieder*, by Hans Fährmann (1860–1940), words by Anna Ritter (1865–1921). Otto Junne, Leipzig, 1905. [Scan at SLUB Dresden](https://digital.slub-dresden.de/id1822847370), [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- *Immortelles*, op. 140, by Charles Mayer (1799–1862). Böhme, Hamburg, 1851. [Scan at SLUB Dresden](https://digital.slub-dresden.de/id42781670X), [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- *Lied ohne Worte*, op. 67 no. 4, by Felix Mendelssohn Bartholdy (1809–1847). Simrock, Bonn, 1860. [Scan at SLUB Dresden](https://digital.slub-dresden.de/id490934455), [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
- *Stenographen-Marsch*, op. 6, by Victor Beyer; Franz Xaver Gabelsberger (1789–1849) is listed by SLUB as a creator. Published by the composer, Mainz, 1866. [Scan at SLUB Dresden](https://digital.slub-dresden.de/id1895437806), [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/)
