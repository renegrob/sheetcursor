"""Open the test site in a headless Chrome of its own and return the report the page makes."""
import json
import mimetypes
import os
import select
import shlex
import signal
import subprocess
import tempfile
import threading
import time
from collections.abc import Sequence
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import psutil

SITE = Path(__file__).parent / "site"
PREFIX = "/sheetcursor/scan-test/"
# Chrome finds no server at all, also not through a proxy. The DevTools command for this,
# Network.emulateNetworkConditions, doesn't stop the requests of a service worker.
OFFLINE = ["--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND"]


def built_version() -> str:
    return (SITE / "version.js").read_text().split('"')[1]


class Handler(BaseHTTPRequestHandler):
    def body(self, path: str) -> tuple[str, bytes | None]:
        """The name and the content for a path; no content if the file is missing."""
        server, name, folder = self.server, path.removeprefix(PREFIX) or "index.html", SITE
        if name.startswith(f"{server.version}/"):
            name, folder = name.partition("/")[2], SITE / server.built
        elif not path.startswith(PREFIX) or name.startswith(f"{server.built}/"):
            return name, None
        if name not in server.replaced and not (folder / name).is_file():
            return name, None
        server.requested.add(name)
        if "X-Direct" in self.headers:
            server.direct.add(name)
        if name in server.replaced:
            return name, server.replaced[name]
        content = (folder / name).read_bytes()
        if folder == SITE:
            content = content.replace(server.built.encode(), server.version.encode())
        return name, content

    def do_GET(self):
        name, body = self.body(self.path.partition("?")[0])
        if body is None:
            return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "max-age=600")  # as GitHub Pages does
        if self.server.isolate:
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.end_headers()
        self.wfile.write(body[:len(body) // 2] if name in self.server.cut else body)

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    """Serves proof/site like GitHub Pages: in a subfolder and, unless `headers`, without COOP and COEP.

    File names are given and recorded without the folder of the version.
    """

    def __init__(self, port: int = 0, headers: bool = False):
        super().__init__(("127.0.0.1", port), Handler)
        self.built = self.version = built_version()
        self.isolate, self.replaced, self.cut = headers, {}, set()
        self.kill_at = None
        self.requested, self.direct = set(), set()  # files; direct: asked for by the scan worker itself
        self.url = f"http://127.0.0.1:{self.server_port}{PREFIX}"
        threading.Thread(target=self.serve_forever, daemon=True).start()

    def handle_error(self, request, client_address):
        pass  # Chrome closing a connection early

    def stop(self) -> None:
        self.shutdown()
        self.server_close()

    def replace(self, name: str, body: bytes | None) -> None:
        """Serve this as the file, which need not exist in the site; None makes it missing."""
        self.replaced[name] = body

    def set_version(self, version: str) -> None:
        """Publish the same files as another version, in place of the one that was built."""
        self.version = version

    def truncate(self, name: str) -> None:
        """Break off the download of this file halfway."""
        self.cut.add(name)

    def kill_tab_after(self, status: str) -> None:
        """Kill the tab, as a tablet short of memory does, once the page's status line contains this text."""
        self.kill_at = status


class Chrome:
    """A headless Chrome, driven with the DevTools protocol over a pipe."""

    def __init__(self, profile: Path, extra_flags: Sequence[str] = ()):
        chrome_in, self.to_chrome = os.pipe()
        self.from_chrome, chrome_out = os.pipe()
        flags = ["--headless=new", "--remote-debugging-pipe", "--no-first-run", f"--user-data-dir={profile}",
                 *shlex.split(os.environ.get("CHROME_FLAGS", "")), *extra_flags]
        # Chrome expects its end of the pipe as files 3 and 4
        self.process = subprocess.Popen(
            ["bash", "-c", f'exec "$@" 3<&{chrome_in} 4>&{chrome_out}', "bash", "google-chrome", *flags],
            pass_fds=(chrome_in, chrome_out), start_new_session=True,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        os.close(chrome_in)
        os.close(chrome_out)
        self.received, self.count, self.session = b"", 0, {}

    def open_tab(self) -> None:
        target = self.call("Target.createTarget", url="about:blank")["targetId"]
        self.session = {"sessionId": self.call("Target.attachToTarget", targetId=target, flatten=True)["sessionId"]}

    def call(self, method: str, timeout: float = 30, **params) -> dict:
        """The result of a DevTools command."""
        self.count += 1
        message = {"id": self.count, "method": method, "params": params, **self.session}
        os.write(self.to_chrome, json.dumps(message).encode() + b"\0")
        end = time.monotonic() + timeout
        while True:
            while b"\0" not in self.received:
                if not select.select([self.from_chrome], [], [], max(0, end - time.monotonic()))[0]:
                    raise TimeoutError(f"Chrome did not answer {method}")
                data = os.read(self.from_chrome, 1 << 20)
                if not data:
                    raise ConnectionError("Chrome has ended")
                self.received += data
            answer, _, self.received = self.received.partition(b"\0")
            answer = json.loads(answer)
            if answer.get("id") == self.count:
                if "error" in answer:
                    raise RuntimeError(f"{method}: {answer['error']['message']}")
                return answer["result"]

    def evaluate(self, expression: str):
        """The value of a JavaScript expression, awaited; None if there is none, as during a reload."""
        try:
            answer = self.call("Runtime.evaluate", expression=expression, returnByValue=True, awaitPromise=True)
        except RuntimeError:
            return None
        return answer["result"].get("value")

    def kill_tab(self) -> None:
        """Crash the page's process. A killed page can't answer, so this doesn't wait."""
        os.write(self.to_chrome, json.dumps({"id": 0, "method": "Page.crash", **self.session}).encode() + b"\0")

    def close(self) -> None:
        """End Chrome the normal way, so that it saves the profile."""
        try:
            self.session = {}
            self.call("Browser.close")
            self.process.wait(20)
        except (OSError, TimeoutError, subprocess.TimeoutExpired):
            os.killpg(self.process.pid, signal.SIGKILL)
            self.process.wait()
        os.close(self.to_chrome)
        os.close(self.from_chrome)


def memory_mb(pid: int) -> dict[str, int]:
    """What Chrome uses now: `renderer_mb`, the RAM of its largest tab process, and `vram_mb`, the graphics memory.

    Only amdgpu is known to report graphics memory this way; without such a report it is 0.
    """
    used = {"renderer_mb": 0, "vram_mb": 0}
    for process in psutil.Process(pid).children(recursive=True):
        try:
            kind = next((a[7:] for a in process.cmdline() if a.startswith("--type=")), "")
            if kind == "renderer":
                used["renderer_mb"] = max(used["renderer_mb"], process.memory_info().rss // 2**20)
            elif kind == "gpu-process":
                used["vram_mb"] = sum(vram_kb(process.pid).values()) // 1024
        except (psutil.Error, OSError):
            pass  # the process has just ended
    return used


def vram_kb(pid: int) -> dict[str, int]:
    """Graphics memory per client of the graphics driver. Several open files can belong to one client."""
    clients = {}
    for file in Path(f"/proc/{pid}/fdinfo").iterdir():
        try:
            info = dict(line.split(":", 1) for line in file.read_text().splitlines() if ":" in line)
        except FileNotFoundError:
            continue  # closed since the folder was listed
        if "drm-client-id" in info:
            clients[info["drm-client-id"].strip()] = int(info.get("drm-memory-vram", "0").split()[0])
    return clients


class PeakMemory(threading.Thread):
    """Notes the highest `memory_mb` of a Chrome until it is stopped. An error while measuring is raised by `stop`."""

    def __init__(self, pid: int):
        super().__init__(daemon=True)
        self.pid, self.peak, self.error, self.ended = pid, {}, None, threading.Event()
        self.start()

    def run(self):
        while not self.ended.wait(0.05):
            try:
                now = memory_mb(self.pid)
            except Exception as error:
                self.error = error
                return
            self.peak = {name: max(mb, self.peak.get(name, 0)) for name, mb in now.items()}

    def stop(self) -> dict[str, int]:
        self.ended.set()
        self.join()
        if self.error:
            raise self.error
        return self.peak


def wait_for_report(chrome: Chrome, limit: int, kill_at: str | None) -> dict:
    end = time.monotonic() + limit
    while (report := chrome.evaluate("self.report")) is None:
        if kill_at and kill_at in (chrome.evaluate("document.getElementById('status')?.textContent") or "").lower():
            chrome.kill_tab()
            return {}
        if time.monotonic() > end:
            raise TimeoutError(f"No report after {limit} s. The page shows:\n"
                               f"{chrome.evaluate('document.body?.innerText')}")
        time.sleep(0.25)
    return report


def run(query: str, *, headers: bool = False, profile: Path | None = None, before=None, limit: int = 180,
        base_url: str | None = None, offline: bool = False, quota: int | None = None, act: str | None = None,
        inspect: str | None = None) -> dict:
    """Open the page with this query and wait for its report.

    `before(server)` can change or stop the server first. `base_url` opens a published site instead of a local
    server; it ends with a slash. `offline` cuts Chrome off from every server, which also works with a published site.
    `quota` limits the storage of the site, in bytes. The JavaScript `act` does what a person would do once
    the page is ready; it has to start a scan, whose report is then the one returned. The value of the JavaScript
    expression `inspect` is added to the report as "inspected". Runs with the same `profile` are visits to the same
    address by the same browser. The report also gets the peaks of `memory_mb` during the visit. It is
    empty if `kill_tab_after` ended the page.
    """
    if profile is None:
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
            return run(query, headers=headers, profile=Path(folder), before=before, limit=limit, base_url=base_url,
                       offline=offline, quota=quota, act=act, inspect=inspect)
    server = None
    if base_url is None:
        port = profile / "port"  # what a browser stores belongs to one address, port included
        server = Server(int(port.read_text()) if port.exists() else 0, headers)
        port.write_text(str(server.server_port))
        base_url = server.url
    chrome = memory = None
    try:
        if before:
            before(server)
        chrome = Chrome(profile, OFFLINE if offline else [])
        memory = PeakMemory(chrome.process.pid)
        chrome.open_tab()
        if quota is not None:
            chrome.call("Storage.overrideQuotaForOrigin", origin=base_url.removesuffix(PREFIX), quotaSize=quota)
        chrome.call("Page.navigate", url=f"{base_url}?{query}")
        report = wait_for_report(chrome, limit, server and server.kill_at)
        if act and report:
            chrome.evaluate(act)
            report = wait_for_report(chrome, limit, server and server.kill_at)
        if inspect:
            report["inspected"] = chrome.evaluate(inspect)
        peaks = memory.stop()
        return report and {**report, **peaks}
    finally:
        if memory:
            memory.ended.set()  # not stop(), which can raise and so leave Chrome open
        if chrome:
            chrome.close()
        if server:
            server.stop()
