import hashlib
import json
import re
import zipfile

import pytest

from build_site import ORT_FILES, build, fetch
from conftest import PROOF


@pytest.fixture
def local_file_url(tmp_path_factory):
    def make(content):
        path = tmp_path_factory.mktemp("served") / "file"
        path.write_bytes(content)
        return path.as_uri()
    return make


@pytest.fixture(scope="session")
def site(tmp_path_factory):
    out = tmp_path_factory.mktemp("site") / "site"
    build(out, PROOF / "cache")
    return out


def test_changed_download_is_refused(tmp_path, local_file_url):
    with pytest.raises(ValueError, match="numbers_v1"):
        fetch("numbers_v1", local_file_url(b"changed"), "0" * 64, tmp_path)
    assert not list(tmp_path.iterdir())


def test_site_is_complete_and_publishable(site):
    files = [f for f in site.rglob("*") if f.is_file()]
    assert max(f.stat().st_size for f in files) < 100_000_000
    assert (site / "models/decoder_loop.onnx").exists()
    assert not list(site.rglob("decoder_pytorch*"))


def test_site_has_what_the_worker_loads(site):
    worker = (site / "worker.js").read_text()
    named = set(re.findall(r'"(?:\./)?((?:ort|vendor|models)/[\w.-]+\.\w+|[\w.-]+\.onnx|bridge\.py)"', worker))
    named = {f"models/{n}" if n.endswith(".onnx") and "/" not in n else n for n in named}
    assert len(named) > 6 and not [n for n in named if not (site / n).exists()]
    for name in ("ort/ort-wasm-simd-threaded.wasm", "ort/ort-wasm-simd-threaded.asyncify.wasm",
                 "vendor/pyodide.asm.wasm", "vendor/python_stdlib.zip", "vendor/pyodide-lock.json"):
        assert (site / name).exists(), name
    assert len(list((site / "models").glob("*.onnx"))) == 6
    assert sorted(f.name for f in (site / "images").iterdir()) == [
        "gallagher-p1-photo.jpg", *(f"taint-p{n}-scan.png" for n in range(1, 5))]


def test_site_has_every_pinned_file(site):
    pins = json.loads((PROOF / "pins.json").read_text())
    wanted = [pin["to"] for pin in pins.values() if "to" in pin]
    wheels = [f"vendor/{name}" for name in pins if name.endswith(".whl")]
    assert len(wheels) == 4
    assert not [n for n in [*wanted, *wheels, *(f"ort/{n}" for n in ORT_FILES)] if not (site / n).is_file()]


def test_homr_source_has_the_files_homr_reads(site):
    names = zipfile.ZipFile(site / "vendor/homr_src.zip").namelist()
    assert "homr/main.py" in names and "homr/transformer/tokenizer_rhythm.json" in names
    assert all(n.startswith("homr/") and n.endswith((".py", ".json")) for n in names)


def test_version_names_the_content(site):
    listing = "".join(f"{f.relative_to(site).as_posix()} {hashlib.sha256(f.read_bytes()).hexdigest()}\n"
                      for f in sorted(site.rglob("*")) if f.is_file() and f.name != "version.js")
    expected = hashlib.sha256(listing.encode()).hexdigest()[:12]
    assert (site / "version.js").read_text() == f'self.VERSION = "{expected}";\n'


def test_credits_name_every_shipped_part(site):
    text = (site / "credits.html").read_text()
    for part in ("Uses homr (https://github.com/liebharc/homr), licensed under AGPL-3.0",
                 "homr model weights by the homr contributors, https://github.com/liebharc/homr, "
                 "licensed under CC BY-SA 4.0",
                 "oemer", "Polyphonic-TrOMR", "relieur", "Pyodide", "CPython", "Emscripten",
                 "NumPy", "OpenCV", "Pillow", "typing_extensions", "ONNX Runtime", "sheet-music-photos",
                 "https://github.com/renegrob/sheetcursor"):
        assert part in text


# compiled into another file, so no package list shows them: licence file of each
BUILT_IN = {
    # Pyodide's core
    "libffi": "libffi.txt", "hiwire": "hiwire.txt", "zlib": "zlib.txt", "bzip2": "bzip2.txt", "SQLite": "sqlite.txt",
    "liblzma": "xz.txt", "Zstandard": "zstd.txt", "stackframe": "stackframe.txt",
    # CPython
    "Expat": "expat.txt", "libmpdec": "cpython-incorporated.txt", "HACL*": "hacl.txt",
    # Emscripten
    "musl": "musl.txt", "libc++": "libcxx.txt", "libc++abi": "libcxxabi.txt", "libunwind": "libunwind.txt",
    "compiler-rt": "compiler-rt.txt", "MiniLZ4": "mini-lz4.txt",
    # OpenCV and Pillow
    "FFmpeg": "ffmpeg-LGPL.txt", "libjpeg": "libjpeg.txt", "libpng": "libpng.txt", "libtiff": "libtiff.txt",
    "libwebp": "libwebp.txt", "FreeType": "freetype-FTL.txt", "Protocol Buffers": "protobuf.txt",
    "FlatBuffers": "flatbuffers.txt", "ADE": "ade.txt", "SoftFloat": "softfloat.txt",
}


@pytest.mark.parametrize("library", BUILT_IN)
def test_credits_name_every_built_in_library(site, library):
    text = (site / "credits.html").read_text()
    assert f">{library}" in text and f'href="licenses/{BUILT_IN[library]}"' in text


def test_credits_carry_the_required_acknowledgements(site):
    text = (site / "credits.html").read_text()
    assert "This software is based in part on the work of the Independent JPEG Group." in text
    assert ("Portions of this software are copyright \u00a9 2024 The FreeType Project (www.freetype.org). "
            "All rights reserved.") in text


def test_credits_say_that_ffmpeg_is_statically_linked(site):
    # LGPL 2.1 section 6 asks for a prominent notice: a paragraph of its own, not a list item
    text = (site / "credits.html").read_text()
    notice = next((p for p in re.findall(r"<p[ >].*?</p>", text, re.S) if "statically linked" in p), "")
    for part in ("FFmpeg 4.4.1", "cv2", "GNU Lesser General Public License, version 2.1 or later", "relink",
                 "Copyright (c) the FFmpeg developers", 'href="licenses/ffmpeg-LGPL.txt"',
                 "FFmpeg/tree/n4.4.1", "opencv-python-4.11.0.86.tar.gz", "314-20260911/packages/libffmpeg",
                 "314-20260911/packages/opencv-python", "emscripten/tree/5.0.3"):
        assert part in notice, part


def test_licence_links_stay_on_the_site(site):
    links = re.findall(r'href="(https?://[^"]+)"', (site / "credits.html").read_text())
    assert not [link for link in links if re.search(r"(?i)legalcode|publicdomain|copying|copyright|/licen[cs]es?($|/|\.)", link)]


def test_credits_links_to_licences_work(site):
    links = re.findall(r'href="([^"]+)"', (site / "credits.html").read_text())
    local = [link for link in links if not link.startswith("https://")]
    assert local and not [link for link in local if link.startswith("/") or not (site / link).is_file()]
    assert all(f.stat().st_size for f in (site / "licenses").iterdir())
