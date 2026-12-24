import {readdirSync, readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {build, createServer, type Rolldown} from "vite";
import {describe, expect, test} from "vitest";
import {credits} from "../src/settings/credits.ts";
import {scannerParts} from "../src/settings/scanner-credits.ts";
import {creditsFor, creditsPlugin} from "./credits.ts";

test("a package is credited with its licence text", () => {
  const [credit] = creditsFor(["svelte"]);
  expect(credit).toMatchObject({name: "svelte", licence: "MIT", link: expect.stringMatching(/^https:\/\//)});
  expect(credit.version).toMatch(/^\d+\.\d+\.\d+/);
  expect(credit.text).toContain("Permission is hereby granted");
});

test("a package without a licence file is refused by name", () => {
  expect(() => creditsFor(["no-licence"])).toThrow("no-licence");
});

describe("in a build", () => {
  const bundle = async (entry: string) => {
    const output = await build({
      configFile: false, logLevel: "silent", plugins: [creditsPlugin()],
      resolve: {preserveSymlinks: true},  // npm links the fixture package into node_modules
      build: {write: false, rolldownOptions: {input: fileURLToPath(new URL(`fixtures/bundle/${entry}`, import.meta.url))}},
    }) as Rolldown.RolldownOutput;
    return output.output.flatMap(file => file.type === "chunk" ? [file.code] : []).join();
  };

  test.each(["uses-svelte.js", "uses-svelte-in-worker.js"])("virtual:credits names what is in the bundle, not the build tools: %s", async entry => {
    const code = await bundle(entry);
    expect(code).toContain("Permission is hereby granted");
    expect(code).toMatch(/name:\s*[`"']svelte[`"']/);
    expect(code).not.toMatch(/name:\s*[`"']vite[`"']/);
  });

  test.each(["uses-no-licence.js", "uses-no-licence-in-worker.js"])("a bundled package without a licence file stops it, even if no one reads the credits: %s", async entry => {
    await expect(bundle(entry)).rejects.toThrow("no-licence");
  });
});

test("the development server, which has no bundle, names what the app depends on", async () => {
  const server = await createServer({configFile: false, logLevel: "silent", plugins: [creditsPlugin()], server: {middlewareMode: true, ws: false}});
  try {
    const {default: credits} = await server.ssrLoadModule("virtual:credits");
    expect(credits).toEqual(creditsFor(["pdfjs-dist", "svelte"]));
  } finally {
    await server.close();
  }
});

describe("what the scanner consists of", () => {
  const read = (path: string) => readFileSync(new URL(`../../scanner/${path}`, import.meta.url), "utf8");
  const pins: Record<string, {url: string; to?: string; onnx_sha256?: string}> = JSON.parse(read("pins.json"));
  const names = Object.keys(pins), wheels = names.filter(name => name.endsWith(".whl"));

  test("each pinned program, package and model has an entry of its version", () => {
    const named = (start: string) => scannerParts.some(({name}) => name.toLowerCase().startsWith(start.toLowerCase()));
    const entryOf = (name: string) => {
      const {url, to, onnx_sha256} = pins[name], [, thing, version] = /^(\w+?)(?:_python)?-(\d+\.\d+\.\d+)/.exec(name) ?? [];
      if (to?.startsWith("licenses/")) return null;  // the next test
      if (onnx_sha256) return "homr model weights";
      if (url.includes("/pyodide/") && !version) return `Pyodide ${/\/v([\d.]+)\//.exec(url)![1]}`;
      if (name.startsWith("onnxruntime-web-")) return `ONNX Runtime Web ${/[\d.]+\d/.exec(name)![0]}`;
      return version ? `${thing} ${version}` : name.split("-")[0];
    };
    const wanted = [...new Set(names.map(entryOf).filter(entry => entry !== null))];
    expect(wanted).toEqual(expect.arrayContaining(["homr", "Pyodide 314.0.8", "opencv 4.11.0"]));
    expect(wanted.filter(entry => !named(entry))).toEqual([]);
    const commit = names.map(name => /^homr-(\w{7})\.tar/.exec(name)?.[1]).find(Boolean)!;
    expect(scannerParts.find(({name}) => name === "homr")!.about).toContain(commit);
  });

  test("each licence text that build.py puts beside it is shown, and no other", () => {
    const pinned = names.flatMap(name => /^licenses\/(.+)/.exec(pins[name].to ?? "")?.[1] ?? []);
    const ofHomr = [.../HOMR_LICENCES = \[(.+)\]/.exec(read("build.py"))![1].matchAll(/"(.+?)"/g)].map(([, name]) => `homr-${name}`);
    const ofFiles = [.../OWN_NOTICES = \[(.+)\]/.exec(read("build.py"))![1].matchAll(/"(.+?)"/g)].map(([, name]) => `${name}-files.txt`);
    const built = [...pinned, ...ofHomr, ...ofFiles, ...wheels.map(name => `${name.split("-")[0]}.txt`), ...readdirSync(new URL("../../scanner/licenses", import.meta.url))];
    const shown = scannerParts.flatMap(({files, contains = []}) => [files, ...contains.map(part => part.files)]).flatMap(files => files ?? []);
    expect([...new Set(shown)].sort()).toEqual(built.sort());
  });

  test("homr and its models are credited in the words they ask for", () => {
    const notes = scannerParts.flatMap(({notes}) => notes ?? []);
    expect(notes).toContain("Uses homr (https://github.com/liebharc/homr), licensed under AGPL-3.0");
    expect(notes).toContain("homr model weights by the homr contributors, https://github.com/liebharc/homr, licensed under CC BY-SA 4.0");
  });

  test("the notices that the other licences ask for are there, and the source code of FFmpeg from us", () => {
    const entry = (start: string) => scannerParts.find(({name}) => name.startsWith(start))!, notes = (start: string) => entry(start).notes!.join(" ");
    for (const part of ["OpenCV", "Pillow"]) expect(notes(part)).toContain("This software is based in part on the work of the Independent JPEG Group.");
    expect(notes("Pillow")).toContain("Portions of this software are copyright © 2024 The FreeType Project (www.freetype.org). All rights reserved.");
    for (const part of ["FFmpeg 4.4.1 is statically linked", "Copyright (c) the FFmpeg developers", "GNU Lesser General Public License, version 2.1 or later", "relink"])
      expect(notes("FFmpeg")).toContain(part);
    const release = "https://github.com/renegrob/sheetcursor/releases/download/sources-step-0/";
    const ours = entry("FFmpeg").sources!.flatMap(source => "link" in source && source.link.startsWith(release) ? source.link.slice(release.length) : []);
    expect(ours).toEqual(["FFmpeg-n4.4.1.tar.gz", "opencv-python-4.11.0.86.tar.gz", "pyodide-recipes-314-20260911-cv2.tar.gz", "SHA256SUMS"]);
  });
});

test("the README credits what the app credits, with all it contains", () => {
  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const section = readme.split(/^### The app's credits$/m)[1]?.split(/^##/m)[0] ?? "";
  const named: string[] = [];
  for (const [, inner, link, name] of section.matchAll(/^( *)- (?:\[([^\]]+)\]|([^:\n]+))/gm)) named.push(inner ? `${named.findLast(name => !name.includes(" > "))} > ${name}` : link);
  expect(named.sort()).toEqual(credits.flatMap(({name, contains = []}) => [name, ...contains.map(part => `${name} > ${part.name}`)]).sort());
});
