import {readFile} from "node:fs/promises";
import {createServer} from "node:http";
import type {AddressInfo} from "node:net";
import {extname, join, normalize} from "node:path";
import {setTimeout} from "node:timers/promises";
import {SCANNER, sendScannerFile} from "../scripts/scanner-files.ts";

const PREFIX = "/sheetcursor/";
const TYPES: Record<string, string> = {".css": "text/css", ".html": "text/html", ".jpg": "image/jpeg", ".js": "text/javascript",
  ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json"};

/**
 * Serves a folder as GitHub Pages does: in a subfolder, with the scanner's files in `scanner/`. `publish` replaces what is
 * there with another folder. `asked` are the names of the files that were asked for, and the download of the one whose name
 * ends with `cut` breaks off.
 */
export async function serve(folder: string, {scanner = SCANNER} = {}) {
  const asked: string[] = [];
  let open = 0;
  const server = createServer(async (request, response) => {
    const path = new URL(request.url!, "http://localhost").pathname;
    const name = path.slice(PREFIX.length).replace(/(^|\/)$/, "$1index.html");
    asked.push(name);
    served.most = Math.max(served.most, ++open);
    response.on("close", () => { open--; });
    if (served.delay) await setTimeout(served.delay);
    if (served.cut && name.endsWith(served.cut)) {
      response.writeHead(200, {"Content-Length": 1000}).write("too short", () => response.destroy());
      return;
    }
    if (path.startsWith(`${PREFIX}scanner/`)) return sendScannerFile(response, scanner, name.slice("scanner/".length));
    try {
      if (!path.startsWith(PREFIX)) throw new Error("outside the site");
      const body = await readFile(join(folder, normalize(`/${name}`)));
      response.writeHead(200, {"Content-Type": TYPES[extname(name)] ?? "application/octet-stream", "Cache-Control": `max-age=${served.maxAge}`});
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>(listening => server.listen(0, "127.0.0.1", listening));
  const served = {
    asked,
    cut: null as string | null,
    delay: 0,  // milliseconds before each answer
    most: 0,  // requests that were open at the same time
    maxAge: 600,  // seconds; a browser with its cache off is like 0
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${PREFIX}`,
    publish: (next: string) => { folder = next; },
    stop: () => { server.closeAllConnections(); server.close(); },
  };
  return served;
}
