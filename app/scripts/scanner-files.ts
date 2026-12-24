import {existsSync, readFileSync} from "node:fs";
import {readFile} from "node:fs/promises";
import type {ServerResponse} from "node:http";
import {extname, join, normalize} from "node:path";
import {fileURLToPath} from "node:url";
import type {Plugin} from "vite";

/** `path` is the address below `base`; `size` and `total` are in bytes, `sha256` is of the content. */
export interface ScannerFiles { base: string; files: Record<string, {path: string; size: number; sha256: string}>; total: number }

/** Where scanner/build.py puts the files. */
export const SCANNER = fileURLToPath(new URL("../../scanner/dist", import.meta.url));
const VIRTUAL = "\0virtual:scanner-files";
const TYPES: Record<string, string> = {".mjs": "text/javascript", ".wasm": "application/wasm"};  // browsers insist on these two

/** Answers with a file of the scanner, or 404. */
export async function sendScannerFile(response: ServerResponse, scanner: string, name: string) {
  try {
    const body = await readFile(join(scanner, normalize(`/${name}`)));
    response.writeHead(200, {"Content-Type": TYPES[extname(name)] ?? "application/octet-stream", "Content-Length": body.length});
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
}

/**
 * Provides `virtual:scanner-files`, the list of the scanner's files, and serves them during development. They are about
 * 250 MB, so a build has only the list; the workflow puts the files beside the app. SCANNER_BASE is their address if
 * they are elsewhere. Without a built scanner the list is empty, so the app builds and runs without it.
 */
export function scannerFilesPlugin(scanner = SCANNER): Plugin {
  return {
    name: "scanner-files",
    resolveId: id => id === "virtual:scanner-files" ? VIRTUAL : null,
    load(id) {
      if (id !== VIRTUAL) return null;
      const base = (process.env.SCANNER_BASE || "scanner/").replace(/\/?$/, "/");
      const list = join(scanner, "files.json");
      const built = existsSync(list) ? JSON.parse(readFileSync(list, "utf8")) : {files: {}, total: 0};
      return `export default ${JSON.stringify({base, ...built} satisfies ScannerFiles)};`;
    },
    configureServer(server) {
      server.middlewares.use("/scanner", (request, response) => sendScannerFile(response, scanner, request.url!.split("?")[0]));
    },
  };
}
