import {readFile} from "node:fs/promises";
import {createServer} from "node:http";
import type {AddressInfo} from "node:net";
import {extname, join, normalize} from "node:path";

const PREFIX = "/sheetcursor/";
const TYPES: Record<string, string> = {".css": "text/css", ".html": "text/html", ".jpg": "image/jpeg", ".js": "text/javascript",
  ".json": "application/json"};

/** Serves a folder as GitHub Pages does: in a subfolder. `publish` replaces what is there with another folder. */
export async function serve(folder: string) {
  const server = createServer(async (request, response) => {
    const path = new URL(request.url!, "http://localhost").pathname;
    const name = path.slice(PREFIX.length) || "index.html";
    try {
      if (!path.startsWith(PREFIX)) throw new Error("outside the site");
      const body = await readFile(join(folder, normalize(`/${name}`)));
      response.writeHead(200, {"Content-Type": TYPES[extname(name)] ?? "application/octet-stream", "Cache-Control": "max-age=600"});
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>(listening => server.listen(0, "127.0.0.1", listening));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${PREFIX}`,
    publish: (next: string) => { folder = next; },
    stop: () => { server.closeAllConnections(); server.close(); },
  };
}
