"""The test page in a real browser. Needs google-chrome and a built proof/site."""
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

import drive
from conftest import PROOF

# what homr reads outside the browser
STORED = {f.stem: f.read_text() for f in (PROOF / "tests/stored").glob("*.musicxml")}
SEGNET = "models/segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f_argmax.onnx"
TAGS = ("step", "alter", "octave", "duration", "fifths", "mode", "beats", "beat-type", "sign", "line",
        "clef-octave-change", "divisions", "staff")


def notes(xml):
    """Everything in the score that decides which keys to play and when."""
    found = []
    for measure in ET.fromstring(xml).iterfind("part/measure"):
        found.append(("measure", measure.get("number")))
        for el in measure:
            if el.tag in ("note", "attributes", "backup", "forward"):
                marks = [tag for tag in ("chord", "rest") if el.find(tag) is not None]
                found.append((el.tag, *marks, *((e.tag, e.text) for e in el.iter() if e.tag in TAGS)))
    assert len(found) > 50
    return found


def fake_worker(result):
    return f'onmessage = () => postMessage({{done: {{pages: [{{xml: "{result}"}}]}}}});'.encode()


@pytest.fixture
def profile():
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:  # tmp_path would keep the 250 MB
        yield Path(folder)


def test_first_visit_gets_threads_after_one_reload():
    servers = []
    r = drive.run("pages=taint-p2-scan.png", before=servers.append)
    assert (r["isolated"], r["threads"], r["reloads"]) == (True, 4, 1)
    assert notes(r["pages"][0]["xml"]) == notes(STORED["taint-p2-scan"])
    # Chrome stops a service worker that needs over 5 minutes to answer, so large files must not go through it
    large = {name for name in servers[0].requested if (drive.SITE / name).stat().st_size > 12_000_000}
    assert len(large) == 5 and large <= servers[0].direct


def test_without_service_worker_scans_on_one_thread():
    r = drive.run("pages=taint-p2-scan.png&nosw=1")
    assert (r["isolated"], r["threads"], r["reloads"]) == (False, 1, 0)
    assert r["pages"][0]["error"] is None


def test_works_offline_after_one_scan(profile):
    drive.run("pages=taint-p2-scan.png", profile=profile)
    r = drive.run("pages=taint-p2-scan.png", profile=profile, before=lambda s: s.stop())
    assert r["pages"][0]["error"] is None
    assert (r["isolated"], r["threads"], r["reloads"]) == (True, 4, 0)


def test_only_a_cut_off_download_is_repeated(profile):
    servers, cut = [], "models/numbers_v1.onnx"

    def cut_off(server):
        servers.append(server)
        server.truncate(cut)
    first = drive.run("pages=taint-p2-scan.png", profile=profile, before=cut_off)
    assert first["pages"][0]["error"]
    assert drive.run("pages=taint-p2-scan.png", profile=profile, before=servers.append)["pages"][0]["error"] is None
    again = servers[0].requested & servers[1].requested
    assert again == {"index.html", "version.js", "sw.js", cut}  # the first three are always checked for a new version


def test_new_version_replaces_all_cached_files(profile):
    drive.run("pages=x", profile=profile, before=lambda s: s.replace("worker.js", fake_worker("old")))

    def update(server):
        server.set_version("new")
        server.replace("worker.js", fake_worker("new"))
    r = drive.run("pages=x", profile=profile, before=update)
    assert r["version"] == "new" and r["caches"] == ["proof-new"]
    assert r["pages"][0]["xml"] == "new"
    offline = drive.run("pages=x", profile=profile, before=lambda s: s.stop())
    assert offline["version"] == "new" and offline["pages"][0]["xml"] == "new"


def test_full_storage_does_not_stop_the_scan():
    r = drive.run("pages=taint-p2-scan.png", quota=20_000_000)
    assert (r["isolated"], r["pages"][0]["error"]) == (True, None)


def test_reloads_only_once_if_the_service_worker_does_not_help():
    r = drive.run("pages=", before=lambda s: s.replace("sw.js", b""))
    assert (r["isolated"], r["threads"], r["reloads"]) == (False, 1, 1)


def test_missing_service_worker_costs_only_the_threads():
    r = drive.run("pages=", before=lambda s: s.replace("sw.js", None))
    assert (r["isolated"], r["threads"], r["reloads"]) == (False, 1, 0)


@pytest.mark.parametrize("name", ["worker.js", SEGNET])
def test_missing_file_is_reported(name):
    r = drive.run("pages=taint-p2-scan.png", before=lambda s: s.replace(name, None))
    assert r["pages"][0]["error"]


def test_no_reload_if_the_server_sends_the_headers():
    r = drive.run("pages=", headers=True)
    assert (r["isolated"], r["threads"], r["reloads"]) == (True, 4, 0)


def test_opens_a_site_that_is_already_served():
    server = drive.Server()
    try:
        assert drive.run("pages=", base_url=server.url)["reloads"] == 1
    finally:
        server.stop()
