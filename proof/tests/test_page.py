"""The test page in a real browser. Needs google-chrome and a built proof/site."""
import io
import json
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

import psutil
import pytest
from PIL import Image

import drive
from conftest import PROOF

# what homr reads outside the browser
STORED = {f.stem: f.read_text() for f in (PROOF / "tests/stored").glob("*.musicxml")}
WHEEL = "vendor/opencv_python-4.11.0.86-cp314-cp314-pyemscripten_2026_0_wasm32.whl"
SEGNET = "models/segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f_argmax.onnx"
KEPT_FILES = """(async () => {
    const urls = [];
    for (const name of await caches.keys())
        for (const request of await (await caches.open(name)).keys()) urls.push(request.url);
    return urls;
})()"""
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


def size(name):
    file = drive.SITE / drive.built_version() / name
    return file.stat().st_size if file.is_file() else 0


def fake_worker(result):
    return f'onmessage = () => postMessage({{done: {{xml: "{result}"}}}});'.encode()


def choose_photo(source):
    """What a person does to scan a photo of their own: here, a file made from an address or a text."""
    return f"""(async () => {{
        const files = new DataTransfer(), input = document.getElementById("photo");
        files.items.add(new File([{source}], "private name.png", {{type: "image/png"}}));
        input.files = files.files;
        input.dispatchEvent(new Event("change"));
    }})()"""


def choose_and_scan(choice):
    """What a person does to scan one page with this entry of the GPU choice."""
    return f"""(() => {{
        const list = document.querySelector("select");
        list.value = [...list.options].find(option => option.text === "{choice}").value;
        document.getElementById("scan-1").click();
    }})()"""


SAMPLE_AS_BLOB = f'await (await fetch("{drive.built_version()}/images/faehrmann-scan.png")).blob()'


@pytest.fixture
def profile():
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:  # tmp_path would keep the 250 MB
        yield Path(folder)


def test_first_visit_gets_threads_after_one_reload():
    servers = []
    r = drive.run("pages=faehrmann-scan.png", before=servers.append)
    assert (r["isolated"], r["threads"], r["reloads"]) == (True, 4, 1)
    page = r["pages"][0]
    assert notes(page["xml"]) == notes(STORED["faehrmann-scan"])
    assert page["wasm_mb"] > 100 and r["renderer_mb"] > 100
    # Chrome stops a service worker that needs over 5 minutes to answer, so large files must not go through it
    large = {name for name in servers[0].requested if size(name) > 12_000_000}
    assert len(large) == 5 and large <= servers[0].direct


def test_without_service_worker_scans_on_one_thread():
    r = drive.run("pages=faehrmann-scan.png&nosw=1")
    assert (r["isolated"], r["threads"], r["reloads"]) == (False, 1, 0)
    assert r["pages"][0]["error"] is None
    assert r["caches"] == []  # without a service worker nothing would ever delete them


# one file that the scan worker stores and one that the service worker stores
@pytest.mark.parametrize("cut", ["models/numbers_v1.onnx", WHEEL])
def test_only_a_cut_off_download_is_repeated(profile, cut):
    servers = []

    def cut_off(server):
        servers.append(server)
        server.truncate(cut)
    first = drive.run("pages=faehrmann-scan.png", profile=profile, before=cut_off)
    assert first["pages"][0]["error"]
    assert drive.run("pages=faehrmann-scan.png", profile=profile, before=servers.append)["pages"][0]["error"] is None
    again = servers[0].requested & servers[1].requested
    assert again == {"index.html", "version.js", "sw.js", cut}  # the first three are always checked for a new version


def test_new_version_replaces_all_cached_files(profile):
    drive.run("pages=x", profile=profile, before=lambda s: s.replace("worker.js", fake_worker("old")))

    def update(server):
        server.set_version("new")
        server.replace("worker.js", fake_worker("new"))
    r = drive.run("pages=x", profile=profile, before=update)
    assert r["version"] == "new" and r["caches"] == ["scan-test-new"]
    assert r["pages"][0]["xml"] == "new"
    offline = drive.run("pages=x", profile=profile, before=lambda s: s.stop())
    assert offline["version"] == "new" and offline["pages"][0]["xml"] == "new"


# GitHub's servers can still answer with an old file for minutes after a new version is published
@pytest.mark.parametrize("old", ["index.html", "version.js"])
def test_an_old_file_never_mixes_versions(profile, old):
    built = drive.built_version()

    def publish(server):
        server.set_version("new")
        server.replace(old, (drive.SITE / old).read_bytes())
        server.replace("worker.js", fake_worker("new"))
    drive.run("pages=x", profile=profile, before=lambda s: s.replace("worker.js", fake_worker("old")))
    r = drive.run("pages=x", profile=profile, before=publish)
    assert r["service_worker"] == built
    if old == "index.html":  # all of the old version, from the cache
        assert (r["version"], r["pages"][0]["xml"], r["warning"]) == (built, "old", None)
    else:  # all of the new version; only its service worker is late
        assert (r["version"], r["pages"][0]["xml"]) == ("new", "new")
        assert "new" in r["warning"] and built in r["warning"]
    offline = drive.run("pages=x", profile=profile, before=lambda s: s.stop())
    assert (offline["version"], offline["pages"][0]["xml"]) == (built, "old")


def test_old_start_page_whose_files_are_gone_says_so():
    def publish(server):
        server.set_version("new")
        server.replace("index.html", (drive.SITE / "index.html").read_bytes())
    r = drive.run("pages=x", before=publish, inspect="document.body.innerText")
    assert r["error"] and r["error"] in r["inspected"]


def test_blocked_site_data_still_gives_a_report(profile):
    (profile / "Default").mkdir()
    (profile / "Default/Preferences").write_text('{"profile": {"default_content_setting_values": {"cookies": 2}}}')
    r = drive.run("pages=faehrmann-scan.png&fakegpu=wrong", profile=profile,
                  inspect="(() => { try { return typeof sessionStorage; } catch (e) { return e.name; } })()")
    assert r["inspected"] == "SecurityError"
    assert (r["threads"], r["reloads"], r["caches"], r["pages"][0]["error"]) == (1, 0, [], None)
    assert r["gpu"]["trial"] == "none"  # a crash of the trial could not be remembered, so there is none


def test_page_without_secure_context_still_gives_a_report(monkeypatch):
    monkeypatch.setenv("CHROME_FLAGS", "'--host-resolver-rules=MAP insecure.test 127.0.0.1'")
    server = drive.Server()
    server.replace("worker.js", fake_worker("result"))
    try:
        r = drive.run("pages=x", base_url=server.url.replace("127.0.0.1", "insecure.test"), inspect="isSecureContext")
    finally:
        server.stop()
    assert r["inspected"] is False
    assert (r["threads"], r["reloads"], r["caches"], r["pages"][0]["xml"]) == (1, 0, [], "result")


@pytest.mark.parametrize("batch", [4, 2])  # not 8, which homr uses anyway
def test_batch_size_reaches_the_model_and_keeps_the_notes(batch):
    r = drive.run(f"pages=faehrmann-scan.png&batch={batch}")
    assert r["pages"][0]["largest_batch"] == batch
    assert notes(r["pages"][0]["xml"]) == notes(STORED["faehrmann-scan"])


# this stand-in lets a pretended GPU pass the check, and gives back the batch size it was started with
BATCH_WORKER = b"""let batch;
    onmessage = ({data}) => {
        if (data.kind === "start") batch = data.batch;
        postMessage({done: {agree: 1, xml: `${batch}`}});
    };"""


@pytest.mark.parametrize("query, mode", [("fakegpu=1", "gpu"), ("", "wasm")])
@pytest.mark.parametrize("batch", [8, 2])
def test_choice_of_a_batch_size_uses_the_gpu_or_says_why_not(query, mode, batch):
    r = drive.run(query, before=lambda s: s.replace("worker.js", BATCH_WORKER),
                  act=choose_and_scan(f"GPU, batch {batch}"), inspect="document.body.innerText")
    assert (r["mode"], r["pages"][0]["xml"]) == (mode, str(batch))
    assert ("without the GPU" in r["message"]) == (mode == "wasm")
    assert f"Scans with: {'GPU' if mode == 'gpu' else 'no GPU'}, 4 threads, batch {batch}\n" in r["inspected"]


@pytest.mark.parametrize("batch", ["-2", "1.5"])
def test_impossible_batch_size_is_ignored(batch):
    r = drive.run(f"pages=x&batch={batch}", before=lambda s: s.replace("worker.js", BATCH_WORKER))
    assert (r["batch"], r["pages"][0]["xml"]) == (None, "null")


def test_failed_memory_measurement_is_an_error_and_closes_chrome(monkeypatch):
    def fail(pid):
        raise RuntimeError("cannot measure")
    monkeypatch.setattr(drive, "memory_mb", fail)
    with pytest.raises(RuntimeError, match="cannot measure"):
        drive.run("pages=")
    assert psutil.Process().children() == []


def test_missing_image_does_not_discard_other_pages():
    r = drive.run("pages=faehrmann-scan.png,missing.png")
    assert r["pages"][0]["xml"] and "404" in r["pages"][1]["error"]


def test_full_storage_does_not_stop_the_scan():
    r = drive.run("pages=faehrmann-scan.png", quota=20_000_000, inspect=KEPT_FILES)
    assert (r["isolated"], r["pages"][0]["error"]) == (True, None)
    kept = " ".join(r["inspected"])
    assert "worker.js" in kept and SEGNET not in kept


def test_reloads_only_once_if_the_service_worker_does_not_help():
    r = drive.run("pages=", before=lambda s: s.replace("sw.js", b""))
    assert (r["isolated"], r["threads"], r["reloads"]) == (False, 1, 1)


def test_missing_service_worker_costs_only_the_threads():
    r = drive.run("pages=", before=lambda s: s.replace("sw.js", None))
    assert (r["isolated"], r["threads"], r["reloads"]) == (False, 1, 0)


@pytest.mark.parametrize("name", ["worker.js", SEGNET])
def test_missing_file_is_reported(name):
    r = drive.run("pages=faehrmann-scan.png", before=lambda s: s.replace(name, None))
    assert r["pages"][0]["error"]


def test_no_reload_if_the_server_sends_the_headers():
    r = drive.run("pages=", headers=True)
    assert (r["isolated"], r["threads"], r["reloads"]) == (True, 4, 0)


def test_published_site_works_on_first_second_and_offline_visit(profile):
    server = drive.Server()  # stands in for GitHub: drive.run gets only the address

    def visit(**how):
        server.requested.clear()
        r = drive.run("pages=faehrmann-scan.png", base_url=server.url, profile=profile, **how)
        assert (r["isolated"], r["threads"]) == (True, 4)
        assert notes(r["pages"][0]["xml"]) == notes(STORED["faehrmann-scan"])
        return r["reloads"], set(server.requested)
    try:
        assert visit()[0] == 1
        assert visit(offline=True) == (0, set())  # the server still runs, so this shows that Chrome is offline
        assert visit() == (0, {"index.html", "version.js", "sw.js"})
        assert visit(offline=True) == (0, set())
    finally:
        server.stop()


def test_gpu_that_gives_wrong_results_is_not_used():
    r = drive.run("pages=faehrmann-scan.png&fakegpu=wrong")
    assert r["gpu"]["adapter"] and r["gpu"]["trial"] == "failed" and r["gpu"]["agree"] < 0.995
    assert r["mode"] == "wasm" and r["pages"][0]["error"] is None


def test_reopening_after_a_killed_tab_waits(profile):
    drive.run("pages=faehrmann-scan.png&batch=2", profile=profile, before=lambda s: s.kill_tab_after("scanning"))
    r = drive.run("pages=faehrmann-scan.png", profile=profile, inspect="document.body.innerText")
    assert r["crash"] == {"page": "faehrmann-scan.png", "mode": "wasm", "batch": 2} and r["pages"] == []
    assert "Stopped last time at: faehrmann-scan.png (no GPU, batch 2)" in r["inspected"]
    assert r["message"] in r["inspected"] and "faehrmann-scan.png" in r["message"]
    assert drive.run("", profile=profile)["crash"] is None


# The reload for threads moves the page to another "browsing context group" of Chrome, and what the page had noted for the
# tab before it stays behind in the first one. Leaving for a page without COOP and COEP, as the app is, brings that back.
def test_a_tab_that_comes_back_from_the_app_still_reloads_for_threads(profile):
    server = drive.Server()
    chrome = drive.Chrome(profile)

    def visit():
        chrome.call("Page.navigate", url=server.url)
        report = drive.wait_for_report(chrome, 30, None)
        return report["reloads"], report["isolated"]
    try:
        chrome.open_tab()
        assert visit() == (1, True)
        chrome.call("Page.navigate", url=server.url.removesuffix("scan-test/"))  # no page of the test server, no headers
        chrome.evaluate("navigator.serviceWorker.getRegistrations().then(all => Promise.all(all.map(r => r.unregister())))")
        assert visit() == (1, True)
    finally:
        chrome.close()
        server.stop()


def test_crash_note_survives_the_reload_for_threads(profile):
    server = drive.Server()
    chrome = drive.Chrome(profile)
    try:
        chrome.open_tab()
        chrome.call("Page.navigate", url=server.url + "?nosw=1")
        drive.wait_for_report(chrome, 30, None)
        chrome.evaluate("""localStorage.setItem("proof-running", '{"page": "mayer-scan.png", "mode": "wasm", "batch": null}')""")
        chrome.kill_tab()
        chrome.open_tab()
        chrome.call("Page.navigate", url=server.url + "?pages=faehrmann-scan.png")
        report = drive.wait_for_report(chrome, 30, None)
        assert report["reloads"] == 1 and report["crash"]["page"] == "mayer-scan.png" and report["pages"] == []
    finally:
        chrome.close()
        server.stop()


def test_gpu_trial_that_killed_the_tab_is_not_repeated(profile):
    drive.run("pages=x&fakegpu=wrong", profile=profile, before=lambda s: s.kill_tab_after("checking"))
    for crash in ({"page": "GPU check", "mode": "gpu", "batch": None}, None):
        r = drive.run("fakegpu=wrong", profile=profile)
        assert (r["crash"], r["gpu"]["trial"], r["mode"]) == (crash, "failed", "wasm")


def test_large_photo_leaves_page_usable():
    big = io.BytesIO()
    page = Image.open(drive.SITE / drive.built_version() / "images/mayer-scan.png")
    page.resize((4000, 5600)).save(big, "JPEG")
    r = drive.run("pages=big-photo.jpg,faehrmann-scan.png",
                  before=lambda s: s.replace("images/big-photo.jpg", big.getvalue()), limit=300)  # two scans in one visit
    assert r["pages"][0]["xml"] or r["pages"][0]["error"]
    assert r["pages"][1]["error"] is None


def test_four_pages_button_scans_every_sample():
    r = drive.run("", before=lambda s: s.replace("worker.js", fake_worker("result")),
                  act='document.getElementById("scan-4").click()')
    images = drive.SITE / drive.built_version() / "images"
    assert sorted(page["page"] for page in r["pages"]) == sorted(f.name for f in images.iterdir())


# While it scans, the page asks for a lit screen, again when the person comes back to it, and lets go at the end.
@pytest.mark.parametrize("answer, calls, line", [
    ("({release: async () => calls.push('off')})", ["on", "on", "off"], "Screen: kept on while scanning"),
    ("({released: true, release: async () => calls.push('off')})", ["on", "on", "off"], "Screen: can switch off while scanning"),
    ("Promise.reject(new Error('low battery'))", ["on", "on"], "Screen: can switch off while scanning"),
])
def test_screen_stays_on_while_scanning(answer, calls, line):
    slow_worker = b'onmessage = () => setTimeout(postMessage, 500, {done: {xml: "result"}});'
    come_back = 'document.dispatchEvent(new Event("visibilitychange"))'
    r = drive.run("", before=lambda s: s.replace("worker.js", slow_worker), act=f"""(() => {{
        const calls = self.calls = [];
        navigator.wakeLock.request = async () => {{ calls.push("on"); return {answer}; }};
        document.getElementById("scan-1").click();
        setTimeout(() => {come_back}, 200);
    }})()""", inspect=f"{come_back}, [self.calls, document.body.innerText]")
    assert r["inspected"][0] == calls and line in r["inspected"][1]


def test_missing_jspi_is_explained():
    r = drive.run("pages=faehrmann-scan.png&nojspi=1", inspect="document.body.innerText")
    assert r["jspi"] is False and r["pages"] == []
    assert "JSPI" in r["message"] and r["message"] in r["inspected"]


def test_own_photo_is_scanned_without_its_name_in_the_report(profile):
    r = drive.run("", profile=profile, act=choose_photo(SAMPLE_AS_BLOB), inspect="document.body.innerText")
    page = r["pages"][0]
    assert page["page"] == "own photo" and notes(page["xml"]) == notes(STORED["faehrmann-scan"])
    assert f"own photo: {page['notes']} notes" in r["inspected"]
    assert "private name" not in json.dumps(r)


def test_unreadable_own_photo_is_reported():
    r = drive.run("", act=choose_photo('"not a picture"'), inspect="document.body.innerText")
    assert r["pages"][0]["error"] and "own photo: could not be read" in r["inspected"]


def test_opening_the_page_does_not_start_the_large_download():
    servers = []
    r = drive.run("", before=servers.append)
    assert r["pages"] == [] and not [name for name in servers[0].requested if size(name) > 1_000_000]


def test_own_photo_from_gallery_or_camera_can_be_scanned_again(profile):
    photo = profile / "photo.png"
    photo.write_bytes(b"the stand-in worker doesn't read it")
    server = drive.Server()
    server.replace("worker.js", fake_worker("result"))
    chrome = drive.Chrome(profile)
    try:
        chrome.open_tab()
        chrome.call("Page.navigate", url=server.url)
        drive.wait_for_report(chrome, 30, None)
        for button, field in (("scan-own", "photo"), ("scan-own", "photo"), ("scan-camera", "camera"), ("scan-camera", "camera")):
            opened = chrome.evaluate(f"""(() => {{
                let opened;
                const note = event => {{ if (event.target.type === "file") {{ opened = [event.target.id, event.target.getAttribute("capture")]; event.preventDefault(); }} }};
                addEventListener("click", note);
                document.getElementById("{button}").click();
                removeEventListener("click", note);
                return opened;
            }})()""")
            assert opened == [field, "environment" if field == "camera" else None]  # only "environment" goes straight to the camera
            chrome.evaluate("self.report = null")  # only a scan sets it again
            # unlike choose_photo, this leaves it to Chrome whether there is a change event
            chosen = chrome.call("Runtime.evaluate", expression=f"document.getElementById('{field}')")["result"]
            chrome.call("DOM.setFileInputFiles", files=[str(photo)], objectId=chosen["objectId"])
            assert drive.wait_for_report(chrome, 20, None)["pages"][0]["xml"] == "result"
    finally:
        chrome.close()
        server.stop()
