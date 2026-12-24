import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import type {AddressInfo} from "node:net";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {build, createServer, type Rolldown} from "vite";
import {afterAll, beforeAll, expect, test, vi} from "vitest";
import {serve} from "../tests/server.ts";
import {scannerFilesPlugin} from "./scanner-files.ts";

const LIST = {files: {"ort/ort.mjs": {path: "0123456789ab/ort/ort.mjs", size: 9}}, total: 9};
let folder: string, scanner: string;

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "scanner-files-"));
  scanner = join(folder, "dist");
  mkdirSync(join(scanner, "0123456789ab/ort"), {recursive: true});
  writeFileSync(join(scanner, "files.json"), JSON.stringify(LIST));
  writeFileSync(join(scanner, "0123456789ab/ort/ort.mjs"), "export {};");
  writeFileSync(join(scanner, "0123456789ab/ort/ort.wasm"), "wasm");
  writeFileSync(join(folder, "app.js"), `import files from "virtual:scanner-files"; console.log(files);`);
});
afterAll(() => rmSync(folder, {recursive: true}));

const develop = (dist: string) =>
  createServer({configFile: false, root: folder, logLevel: "silent", plugins: [scannerFilesPlugin(dist)], server: {host: "127.0.0.1", port: 0, ws: false}});

/** What `virtual:scanner-files` provides. */
async function listed(dist: string) {
  const server = await develop(dist);
  try {
    return (await server.ssrLoadModule("virtual:scanner-files")).default;
  } finally {
    await server.close();
  }
}

test("virtual:scanner-files lists the built files", async () => {
  expect(await listed(scanner)).toEqual({base: "scanner/", ...LIST});
});

test.each([
  ["https://models.example/", "https://models.example/"],
  ["https://models.example/scanner", "https://models.example/scanner/"],
  ["", "scanner/"],
])("the setting %j puts the files at %s", async (setting, base) => {
  vi.stubEnv("SCANNER_BASE", setting);
  try {
    expect(await listed(scanner)).toEqual({base, ...LIST});
  } finally {
    vi.unstubAllEnvs();
  }
});

test("without a built scanner the list is empty", async () => {
  expect(await listed(join(folder, "missing"))).toEqual({base: "scanner/", files: {}, total: 0});
});

test("a build has the list but none of the files", async () => {
  const {output} = await build({configFile: false, root: folder, logLevel: "silent", plugins: [scannerFilesPlugin(scanner)],
    build: {write: false, rolldownOptions: {input: join(folder, "app.js")}}}) as Rolldown.RolldownOutput;
  expect(output).toHaveLength(1);
  expect(output[0]).toMatchObject({type: "chunk", code: expect.stringContaining(LIST.files["ort/ort.mjs"].path)});
});

/** What the servers have to answer, so that a browser can load the scanner from them. */
async function expectScannerAt(url: string) {
  const [script, wasm, missing] = await Promise.all(["ort.mjs", "ort.wasm", "missing.wasm"].map(name => fetch(`${url}scanner/0123456789ab/ort/${name}`)));
  expect(await script.text()).toBe("export {};");
  expect(script.headers.get("Content-Type")).toBe("text/javascript");
  expect(wasm.headers.get("Content-Type")).toBe("application/wasm");
  expect(wasm.headers.get("Content-Length")).toBe("4");
  expect(missing.status).toBe(404);
}

test("the development server serves the files", async () => {
  const server = await develop(scanner);
  try {
    await server.listen();
    await expectScannerAt(`http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}/`);
  } finally {
    await server.close();
  }
});

test("the server of the browser tests serves the files beside the built app", async () => {
  const server = await serve(join(folder, "app"), {scanner});
  try {
    await expectScannerAt(server.url);
  } finally {
    server.stop();
  }
});
