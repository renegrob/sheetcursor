import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {expect, onTestFinished, test} from "vitest";
import {writeServiceWorker} from "./service-worker.ts";

async function site() {
  const folder = await mkdtemp(join(tmpdir(), "site-"));
  onTestFinished(() => rm(folder, {recursive: true}));
  await cp(fileURLToPath(new URL("fixtures/bundle", import.meta.url)), join(folder, "assets"), {recursive: true});
  await writeFile(join(folder, "index.html"), "one");
  return folder;
}
const versionIn = async (folder: string) => /\b[0-9a-f]{12}\b/.exec(await readFile(join(folder, "sw.js"), "utf8"))?.[0];

test("the version changes with any file, and only then", async () => {
  const folder = await site();
  await writeServiceWorker(folder);
  const first = await versionIn(folder);
  expect(first).toMatch(/^[0-9a-f]{12}$/);
  await writeServiceWorker(folder);
  expect(await versionIn(folder)).toBe(first);
  await writeFile(join(folder, "index.html"), "two");
  await writeServiceWorker(folder);
  expect(await versionIn(folder)).not.toBe(first);
});

test("the service worker lists every file of the site but itself and what replaced the scan test page", async () => {
  const folder = await site();
  await mkdir(join(folder, "scan-test"));
  await writeFile(join(folder, "scan-test/leave.html"), "");
  await writeFile(join(folder, "version.json"), "");
  await writeServiceWorker(folder);
  await writeServiceWorker(folder);
  const code = await readFile(join(folder, "sw.js"), "utf8");
  expect(code).toContain("index.html");
  expect(code).toContain("assets/uses-svelte.js");
  expect(code).not.toContain("sw.js");
  expect(code).not.toContain("leave.html");
});

test("a package in the service worker stops the build, because the credits would lack it", async () => {
  await expect(writeServiceWorker(await site(), fileURLToPath(new URL("fixtures/bundle/uses-svelte.js", import.meta.url)))).rejects.toThrow("svelte");
});
