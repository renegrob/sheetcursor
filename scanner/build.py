"""Put the scanner's files in scanner/dist, from the pinned downloads in pins.json.

Every file is at an address made from its content, dist/<address>/<name>, so a new version of the app downloads only what
has changed. Files that load each other by name share a folder and its address. dist/files.json lists them all.
"""
import hashlib
import io
import json
import re
import shutil
import tarfile
import tempfile
import tokenize
import urllib.request
import zipfile
from pathlib import Path

from make_loop import make_loop

SCANNER = Path(__file__).parent
# what the two entry points, ort.wasm.min.mjs and ort.webgpu.min.mjs, load
ORT_FILES = ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm",
             "ort.webgpu.min.mjs", "ort-wasm-simd-threaded.asyncify.mjs", "ort-wasm-simd-threaded.asyncify.wasm"]
TIMEOUT = 60  # seconds without an answer before a download fails
HOMR_LICENCES = ["LICENSE", "LICENSE_EXCEPTION.md", "LICENSE_WEIGHTS.md", "LICENSE_FAQ.md"]
OWN_NOTICES = ["numpy", "opencv_python", "pillow", "python_stdlib"]  # some of their files have a licence of their own
COMMENT = re.compile(r"<!--.*?-->|/\*.*?\*/|(?:^[ \t]*//[^\n]*\n)+", re.DOTALL | re.MULTILINE)  # in XML and C
COPYRIGHT = re.compile(r"copyright|\(c\) \d{4}", re.IGNORECASE)
GRANT = re.compile(r"permission to use|permission is|redistribution and use|licen[sc]ed under|under the terms|SPDX-License-Id|released for", re.IGNORECASE)


def sha256_of(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def check(name: str, data: bytes, sha256: str) -> bytes:
    if sha256_of(data) != sha256:
        raise ValueError(f"{name}: SHA-256 is {sha256_of(data)}, pinned is {sha256}")
    return data


def fetch(name: str, url: str, sha256: str, cache: Path) -> Path:
    """The pinned file, downloaded unless the cache already has it."""
    path = cache / name
    if not (path.exists() and sha256_of(path.read_bytes()) == sha256):
        with urllib.request.urlopen(url, timeout=TIMEOUT) as response:
            data = check(name, response.read(), sha256)
        cache.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return path


def pack_homr(archive: Path, out: Path) -> None:
    """Zip homr's Python files, with the tokenizer files it reads, and copy its licences."""
    with tarfile.open(archive) as tar, zipfile.ZipFile(out / "homr_src.zip", "w") as source:
        for member in sorted(tar.getmembers(), key=lambda m: m.name):
            name = member.name.partition("/")[2]
            if name.startswith("homr/") and name.endswith((".py", ".json")):
                # a fixed date and no compression, so the same source always gives the same zip
                source.writestr(zipfile.ZipInfo(name), tar.extractfile(member).read(), zipfile.ZIP_STORED)
            elif name in HOMR_LICENCES:
                (out / "licenses" / f"homr-{name}").write_bytes(tar.extractfile(member).read())


def unpack_ort(archive: Path, out: Path) -> None:
    with tarfile.open(archive) as tar:
        for name in ORT_FILES:
            (out / "ort" / name).write_bytes(tar.extractfile(f"package/dist/{name}").read())


def unpack_model(archive: Path, sha256: str, out: Path) -> None:
    name = archive.stem + ".onnx"
    with zipfile.ZipFile(archive) as z:
        data = check(name, z.read(name), sha256)
    if name.startswith("decoder"):
        decoder = archive.with_name(name)
        decoder.write_bytes(data)
        make_loop(decoder, out / "decoder_loop.onnx")
        decoder.unlink()
    else:
        (out / name).write_bytes(data)


def extract_member(archive: Path, member: str, to: Path) -> None:
    with tarfile.open(archive) as tar:
        to.write_bytes(tar.extractfile(member).read())


def copy_wheel_licences(wheel: Path, out: Path) -> None:
    """Put the licence files a wheel carries into one text per package."""
    with zipfile.ZipFile(wheel) as z:
        texts = [f"===== {n} =====\n\n{z.read(n).decode()}" for n in sorted(z.namelist())
                 if ".dist-info/" in n and ("/licenses/" in n or "/LICENSE" in n)]
    (out / "licenses" / f"{wheel.name.split('-')[0]}.txt").write_text("\n".join(texts))


def comments_in(name: str, data: bytes) -> list[str]:
    if not name.endswith(".py"):
        return COMMENT.findall(data.decode(errors="replace"))
    comments, last = [], None
    for token in tokenize.tokenize(io.BytesIO(data).readline):
        if token.type == tokenize.COMMENT and last == tokenize.COMMENT:
            comments[-1] += f"\n{token.string}"  # also after an empty line
        elif token.type in (tokenize.COMMENT, tokenize.STRING):
            comments.append(token.string)
        if token.type != tokenize.NL:
            last = token.type
    return comments


def notices_in(archive: Path) -> str:
    """The comments in an archive's files that name a copyright and a licence, each once. Licence files are not looked at."""
    found = {}
    with zipfile.ZipFile(archive) as z:
        for name in z.namelist():
            if name.endswith((".py", ".h", ".c", ".xml")):
                for comment in comments_in(name, z.read(name)):
                    words = " ".join(re.sub(r"^[ \t]*[#|/*]+", "", comment, flags=re.MULTILINE).split())  # they wrap anywhere
                    if COPYRIGHT.search(words) and GRANT.search(words):
                        found.setdefault(words, f"===== {name} =====\n\n{comment}\n")
    return "\n".join(found.values())


def address_of(part: Path) -> str:
    """Made from the content of a file, or from the names and contents of all files in a folder."""
    if part.is_file():
        return sha256_of(part.read_bytes())[:12]
    listing = "".join(f"{f.relative_to(part).as_posix()} {sha256_of(f.read_bytes())}\n"
                      for f in sorted(part.rglob("*")) if f.is_file())
    return sha256_of(listing.encode())[:12]


def publish(parts: Path, out: Path) -> None:
    """Move every file and folder in `parts` to its address, and list the files."""
    files = {}
    for part in sorted(parts.iterdir()):
        address = address_of(part)
        for file in sorted(part.rglob("*")) if part.is_dir() else [part]:
            name = file.relative_to(parts).as_posix()
            files[name] = {"path": f"{address}/{name}", "size": file.stat().st_size, "sha256": sha256_of(file.read_bytes())}
        (out / address).mkdir(parents=True, exist_ok=True)
        part.rename(out / address / part.name)
    total = sum(file["size"] for file in files.values())
    (out / "files.json").write_text(json.dumps({"files": files, "total": total}, indent=1) + "\n")


def collect(parts: Path, cache: Path) -> None:
    """Download and unpack everything. What is in a folder here stays together."""
    shutil.copytree(SCANNER / "licenses", parts / "licenses")
    shutil.copyfile(SCANNER / "bridge.py", parts / "bridge.py")
    for folder in ("ort", "pyodide"):
        (parts / folder).mkdir()
    for name, pin in json.loads((SCANNER / "pins.json").read_text()).items():
        path = fetch(name, pin["url"], pin["sha256"], cache)
        if "member" in pin:
            extract_member(path, pin["member"], parts / pin["to"])
        elif "to" in pin:
            shutil.copyfile(path, parts / pin["to"])
        if name.startswith("homr-"):
            pack_homr(path, parts)
        elif name.startswith("onnxruntime-web-"):
            unpack_ort(path, parts)
        elif "onnx_sha256" in pin:
            unpack_model(path, pin["onnx_sha256"], parts)
        elif name.endswith(".whl"):
            copy_wheel_licences(path, parts)
        package = path.stem.split("-")[0]
        if package in OWN_NOTICES:
            (parts / "licenses" / f"{package}-files.txt").write_text(notices_in(path))


def build(out: Path, cache: Path) -> None:
    """Replaces `out` only when everything is there."""
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as folder:  # beside `out`, so files can be moved there
        parts, built = Path(folder, "parts"), Path(folder, "dist")
        parts.mkdir()
        collect(parts, cache)
        publish(parts, built)
        if out.exists():
            shutil.rmtree(out)
        built.rename(out)


if __name__ == "__main__":
    build(SCANNER / "dist", SCANNER / "cache")
