import {mkdir, mkdtemp, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {build, type Rolldown} from "vite";
import {expect, onTestFinished, test} from "vitest";
import {pdfjsFilesPlugin} from "./pdfjs-files.ts";

const bundle = async (...from: Parameters<typeof pdfjsFilesPlugin>) => (await build({
  configFile: false, logLevel: "silent", plugins: [pdfjsFilesPlugin(...from)],
  build: {write: false, rolldownOptions: {input: fileURLToPath(new URL("fixtures/bundle/worker-svelte.js", import.meta.url))}},
}) as Rolldown.RolldownOutput).output.map(file => file.fileName);

test("a build has PDF.js's worker, fonts and decoders with their licences, and not what the app never uses", async () => {
  const files = (await bundle()).filter(name => name.startsWith("pdfjs/")).map(name => name.replace(/^pdfjs\/\d+\.\d+\.\d+\//, ""));
  expect(files).toEqual(expect.arrayContaining(["pdf.worker.js", "cmaps/H.bcmap", "cmaps/LICENSE", "standard_fonts/FoxitSerif.pfb",
    "standard_fonts/LICENSE_FOXIT", "iccs/LICENSE", "wasm/jbig2.wasm", "wasm/LICENSE_JBIG2",
    "wasm/openjpeg.wasm", "wasm/LICENSE_OPENJPEG", "wasm/qcms_bg.wasm", "wasm/LICENSE_QCMS", "LICENSE"]));
  expect(files.filter(name => /quickjs|fallback|sandbox|liberation|\.map$/i.test(name))).toEqual([]);
});

test("a version with something new packed into it stops the build until that is credited", async () => {
  const folder = await mkdtemp(join(tmpdir(), "pdfjs-"));
  onTestFinished(() => rm(folder, {recursive: true}));
  await mkdir(join(folder, "legacy/build"), {recursive: true});
  await writeFile(join(folder, "package.json"), `{"version": "7.0.0"}`);
  const pack = (file: string, ...sources: string[]) => writeFile(join(folder, `legacy/build/${file}.map`),
    JSON.stringify({sources: ["src/core/jpg.js", ...sources].map(source => `webpack://pdf.js/./${source}`)}));
  await pack("pdf.mjs", "node_modules/core-js/internals/a-set.js", "node_modules/@new/helper/index.js");
  await pack("pdf.worker.mjs", "external/brotli/decode.js", "external/newcomer/newcomer.js");
  await expect(bundle(folder)).rejects.toThrow("contains @new/helper, newcomer:");
});
