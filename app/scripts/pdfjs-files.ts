import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import type {Plugin} from "vite";

const PDFJS = fileURLToPath(new URL("../node_modules/pdfjs-dist", import.meta.url));

const BUILD = "legacy/build";  // the one that brings along what older browsers lack; src/add/pdf.ts loads the other part of it

/** Other people's work inside PDF.js. Each has an entry in src/settings/pdfjs-credits.ts. */
const CREDITED = ["brotli", "core-js", "jbig2", "openjpeg", "qcms"];

/** The files that PDF.js fetches while it runs, by their names in the app. Reading a PDF needs no scripts,
 * and every browser that runs the app has WebAssembly. Liberation Sans is left out: a PDF without its fonts gets a font of the
 * device instead. */
function filesOf(folder: string): Map<string, string> {
  const files = new Map([["LICENSE", join(folder, "LICENSE")],
    ["pdf.worker.js", join(folder, BUILD, "pdf.worker.min.mjs")]]);  // .js, as not every server knows that .mjs is a script
  for (const part of ["cmaps", "iccs", "standard_fonts", "wasm"]) {
    for (const name of readdirSync(join(folder, part))) {
      if (!/quickjs|fallback|liberation/i.test(name)) files.set(`${part}/${name}`, join(folder, part, name));
    }
  }
  return files;
}

/** Stops if PDF.js has something packed in that nobody has credited yet. Only its source maps tell. */
function checkPacked(folder: string) {
  const packed = new Set(["pdf", "pdf.worker"].flatMap(name => {
    const {sources}: {sources: string[]} = JSON.parse(readFileSync(join(folder, BUILD, `${name}.mjs.map`), "utf8"));
    return sources.flatMap(source => /\/(?:external|node_modules)\/((?:@[^/]+\/)?[^/]+)/.exec(source)?.[1] ?? []);
  }));
  const unknown = [...packed].filter(name => !CREDITED.includes(name));
  if (unknown.length) throw new Error(`PDF.js contains ${unknown.join(", ")}: add credits in src/settings/pdfjs-credits.ts`);
}

/**
 * Puts PDF.js's worker, fonts and decoders into the app, at `pdfjs/<version>/`. The app loads them with the first PDF. The
 * other part of PDF.js is an ordinary import.
 */
export function pdfjsFilesPlugin(folder = PDFJS): Plugin {
  const {version} = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
  return {
    name: "pdfjs-files",
    generateBundle() {
      checkPacked(folder);
      for (const [name, file] of filesOf(folder)) this.emitFile({type: "asset", fileName: `pdfjs/${version}/${name}`, source: readFileSync(file)});
    },
    configureServer(server) {
      const files = filesOf(folder);
      server.middlewares.use(`/pdfjs/${version}`, (request, response) => {
        const name = request.url!.split("?")[0].slice(1), file = files.get(name);
        if (!file) return void response.writeHead(404).end();
        response.writeHead(200, {"Content-Type": name.endsWith(".js") ? "text/javascript" : "application/octet-stream"});
        response.end(readFileSync(file));
      });
    },
  };
}
