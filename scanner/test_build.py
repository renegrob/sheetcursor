import hashlib
import json
import zipfile
from pathlib import Path

import pytest

import build as builder
from build import ORT_FILES, OWN_NOTICES, build, fetch, notices_in, publish

SCANNER = Path(__file__).parent
PINS = json.loads((SCANNER / "pins.json").read_text())


@pytest.fixture(scope="session")
def dist(tmp_path_factory):
    out = tmp_path_factory.mktemp("scanner") / "dist"
    build(out, SCANNER / "cache")
    return out


@pytest.fixture(scope="session")
def files(dist):
    return json.loads((dist / "files.json").read_text())["files"]


def published(folder, parts):
    """The address of each of these made-up files."""
    for name, content in parts.items():
        (folder / "parts" / name).parent.mkdir(parents=True, exist_ok=True)
        (folder / "parts" / name).write_text(content)
    publish(folder / "parts", folder / "dist")
    listed = json.loads((folder / "dist/files.json").read_text())["files"]
    return {name: file["path"].removesuffix(f"/{name}") for name, file in listed.items()}


def test_changed_download_is_refused(tmp_path):
    served, cache = tmp_path / "served", tmp_path / "cache"
    served.write_bytes(b"changed")
    with pytest.raises(ValueError, match="numbers_v1"):
        fetch("numbers_v1", served.as_uri(), "0" * 64, cache)
    assert not cache.exists()


def test_damaged_copy_of_a_download_is_replaced(tmp_path):
    (tmp_path / "served").write_bytes(b"right")
    (tmp_path / "numbers_v1").write_bytes(b"damaged")
    sha256 = hashlib.sha256(b"right").hexdigest()
    assert fetch("numbers_v1", (tmp_path / "served").as_uri(), sha256, tmp_path).read_bytes() == b"right"


def test_the_list_names_every_file_with_its_size_and_content(dist, files):
    found = {f.relative_to(dist).as_posix(): f.stat().st_size for f in dist.rglob("*") if f.is_file()}
    del found["files.json"]
    assert {file["path"]: file["size"] for file in files.values()} == found
    assert all(file["sha256"] == hashlib.sha256((dist / file["path"]).read_bytes()).hexdigest() for file in files.values())
    assert json.loads((dist / "files.json").read_text())["total"] == sum(found.values())
    assert max(found.values()) < 100_000_000  # GitHub's limit


def test_every_file_is_at_the_address_of_its_content(dist, files):
    folders = {}
    for name, file in files.items():
        address = file["path"].removesuffix(f"/{name}")
        if "/" in name:
            folders.setdefault(name.partition("/")[0], set()).add(address)
        else:
            assert address == hashlib.sha256((dist / file["path"]).read_bytes()).hexdigest()[:12], name
    assert folders.keys() == {"pyodide", "ort", "licenses"}
    assert all(len(addresses) == 1 for addresses in folders.values())


def test_building_twice_gives_the_same_addresses(dist, tmp_path):
    build(tmp_path / "dist", SCANNER / "cache")
    assert (tmp_path / "dist/files.json").read_text() == (dist / "files.json").read_text()


def test_a_failed_build_leaves_the_last_one(tmp_path, monkeypatch):
    def fail(parts, cache):
        raise OSError("no network")
    (tmp_path / "dist").mkdir()
    (tmp_path / "dist/files.json").write_text("the last one")
    monkeypatch.setattr(builder, "collect", fail)
    with pytest.raises(OSError, match="no network"):
        build(tmp_path / "dist", tmp_path / "cache")
    assert (tmp_path / "dist/files.json").read_text() == "the last one"


def test_a_change_moves_only_what_belongs_together(tmp_path):
    parts = {"bridge.py": "a", "homr_src.zip": "b", "pyodide/pyodide.mjs": "c", "pyodide/numpy.whl": "d", "ort/ort.mjs": "e"}
    before = published(tmp_path / "before", parts)

    def moved(changed):
        after = published(tmp_path / changed.replace("/", "-"), {**parts, changed: "changed"})
        return {name for name in parts if after[name] != before[name]}
    assert moved("bridge.py") == {"bridge.py"}
    assert moved("pyodide/numpy.whl") == {"pyodide/pyodide.mjs", "pyodide/numpy.whl"}


def test_everything_a_scan_needs_is_there(files):
    models = [name for name in files if name.endswith(".onnx")]
    assert len(models) == 6 and "decoder_loop.onnx" in models
    assert not [name for name in models if name.startswith("decoder_pytorch")]
    pinned = [pin["to"] for pin in PINS.values() if "to" in pin]
    assert len([name for name in pinned if name.endswith(".whl")]) == 4
    assert not {"bridge.py", "homr_src.zip", *pinned, *(f"ort/{name}" for name in ORT_FILES)} - files.keys()


def test_homr_source_has_the_files_homr_reads(dist, files):
    source = zipfile.ZipFile(dist / files["homr_src.zip"]["path"])
    # compressed, its bytes and so its address would depend on the version of zlib
    assert all(member.compress_type == zipfile.ZIP_STORED for member in source.infolist())
    names = source.namelist()
    assert "homr/main.py" in names and "homr/transformer/tokenizer_rhythm.json" in names
    assert all(n.startswith("homr/") and n.endswith((".py", ".json")) for n in names)


def test_the_licences_are_there(files):
    packages = [name.split("-")[0] for name in PINS if name.endswith(".whl")]
    wanted = ["homr-LICENSE", "homr-LICENSE_EXCEPTION.md", "homr-LICENSE_WEIGHTS.md", "cc-by-sa-4.0.txt", "pyodide.txt",
              "onnxruntime.txt", "onnxruntime-third-party.txt", *(f"{package}.txt" for package in packages)]
    assert not [name for name in wanted if not files.get(f"licenses/{name}", {}).get("size")]


def test_files_with_a_licence_of_their_own_are_found(dist, files):
    archives = {Path(name).stem.split("-")[0]: SCANNER / "cache" / name for name in PINS if name.endswith(".whl") or name == "python_stdlib.zip"}
    assert {package for package, archive in archives.items() if notices_in(archive)} == set(OWN_NOTICES)
    texts = {package: (dist / files[f"licenses/{package}-files.txt"]["path"]).read_text() for package in OWN_NOTICES}
    for holder in ("Intel Corporation", "Joseph Howse", "Hannes Kruppa and Bernt Schiele", "Modesto Castrillon-Santana"):
        assert holder in texts["opencv_python"]
    assert texts["opencv_python"].count("cv2/data/haarcascade_") == 15  # two others say nothing
    assert "Donald Stufft" in texts["numpy"] and "Released for unlimited redistribution" in texts["numpy"]
    assert "Bryan Davis" in texts["pillow"] and "Marc-Andre Lemburg" in texts["python_stdlib"]
