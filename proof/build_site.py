"""Assemble the test site in proof/site from the pinned downloads in pins.json."""
import hashlib
import json
import shutil
import tarfile
import urllib.request
import zipfile
from pathlib import Path

from make_loop import make_loop

PROOF = Path(__file__).parent
# what the two entry points, ort.wasm.min.mjs and ort.webgpu.min.mjs, load
ORT_FILES = ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm",
             "ort.webgpu.min.mjs", "ort-wasm-simd-threaded.asyncify.mjs", "ort-wasm-simd-threaded.asyncify.wasm"]
FIXED_ADDRESS = ["index.html", "sw.js", "credits.html", "licenses"]
TIMEOUT = 60  # seconds without an answer before a download fails
HOMR_LICENCES = ["LICENSE", "LICENSE_EXCEPTION.md", "LICENSE_WEIGHTS.md", "LICENSE_FAQ.md"]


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
    with tarfile.open(archive) as tar, zipfile.ZipFile(out / "vendor/homr_src.zip", "w") as source:
        for member in sorted(tar.getmembers(), key=lambda m: m.name):
            name = member.name.partition("/")[2]
            if name.startswith("homr/") and name.endswith((".py", ".json")):
                # a fixed date, so the same source always gives the same zip
                source.writestr(zipfile.ZipInfo(name), tar.extractfile(member).read(), zipfile.ZIP_DEFLATED)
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
        make_loop(decoder, out / "models/decoder_loop.onnx")
        decoder.unlink()
    else:
        (out / "models" / name).write_bytes(data)


def extract_member(archive: Path, member: str, to: Path) -> None:
    with tarfile.open(archive) as tar:
        to.write_bytes(tar.extractfile(member).read())


def copy_wheel_licences(wheel: Path, out: Path) -> None:
    """Put the licence files a wheel carries into one text per package."""
    with zipfile.ZipFile(wheel) as z:
        texts = [f"===== {n} =====\n\n{z.read(n).decode()}" for n in sorted(z.namelist())
                 if ".dist-info/" in n and ("/licenses/" in n or "/LICENSE" in n)]
    (out / "licenses" / f"{wheel.name.split('-')[0]}.txt").write_text("\n".join(texts))


def publish(out: Path) -> None:
    """Move the files into a folder named after their content.

    Browsers and GitHub's servers can answer with an old file for a while. A new address per version keeps the files
    of two versions apart.
    """
    listing = "".join(f"{f.relative_to(out).as_posix()} {sha256_of(f.read_bytes())}\n"
                      for f in sorted(out.rglob("*")) if f.is_file())
    version = sha256_of(listing.encode())[:12]
    moved = [f for f in out.iterdir() if f.name not in FIXED_ADDRESS]
    (out / version).mkdir()
    for f in moved:
        f.rename(out / version / f.name)
    for page in ("index.html", "credits.html"):
        (out / page).write_text((out / page).read_text().replace("__VERSION__", version))
    (out / "version.js").write_text(f'self.VERSION = "{version}";\n')


def build(out: Path, cache: Path) -> None:
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(PROOF / "web", out)
    for folder in ("images", "licenses", "models", "ort", "vendor"):
        (out / folder).mkdir(exist_ok=True)
    for name, pin in json.loads((PROOF / "pins.json").read_text()).items():
        path = fetch(name, pin["url"], pin["sha256"], cache)
        if "member" in pin:
            extract_member(path, pin["member"], out / pin["to"])
        elif "to" in pin:
            shutil.copyfile(path, out / pin["to"])
        if name.startswith("homr-"):
            pack_homr(path, out)
        elif name.startswith("onnxruntime-web-"):
            unpack_ort(path, out)
        elif "onnx_sha256" in pin:
            unpack_model(path, pin["onnx_sha256"], out)
        elif name.endswith(".whl"):
            copy_wheel_licences(path, out)
    publish(out)


if __name__ == "__main__":
    build(PROOF / "site", PROOF / "cache")
