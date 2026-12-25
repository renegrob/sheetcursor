import {createHash} from "node:crypto";
import {readdirSync, readFileSync} from "node:fs";
import {join, relative, resolve, sep} from "node:path";
import {fileURLToPath} from "node:url";
import {build, type Plugin} from "vite";
import {VERSION_FILE} from "./version.ts";

const SOURCE = fileURLToPath(new URL("../src/sw.ts", import.meta.url));
const RETIRED = "scan-test/";  // leads from the old scan test page to the app; nobody needs it offline
const NAME = "sw.js", VIRTUAL = "\0virtual:app-files";

const sha256 = (content: string | Buffer) => createHash("sha256").update(content).digest("hex");

/** The SHA-256 of each file of a built site, by its path, and a version made from them. The sounds in folders are only for those who choose them. */
function contentOf(folder: string) {
  const paths = readdirSync(folder, {recursive: true, withFileTypes: true}).filter(entry => entry.isFile())
    .map(entry => relative(folder, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .filter(path => path !== NAME && path !== VERSION_FILE && !path.startsWith(RETIRED)).sort();
  const files = Object.fromEntries(paths.map(path => [path, sha256(readFileSync(join(folder, path)))]));
  const all = Object.entries(files), chosen = ([path]: [string, string]) => /^sounds\/[^/]+\//.test(path);
  return {version: sha256(JSON.stringify(files)).slice(0, 12), files: Object.fromEntries(all.filter(file => !chosen(file))), sounds: Object.fromEntries(all.filter(chosen))};
}

/** Puts the service worker into a built site. It is bundled apart, after everything it lists is written. */
export async function writeServiceWorker(folder: string, source = SOURCE) {
  const content = `export default ${JSON.stringify(contentOf(folder))};`;
  const plugin: Plugin = {
    name: "app-files",
    resolveId: id => id === "virtual:app-files" ? VIRTUAL : null,
    load: id => id === VIRTUAL ? content : null,
    generateBundle(_options, bundle) {
      const modules = Object.values(bundle).flatMap(file => file.type === "chunk" ? file.moduleIds : []);
      const foreign = modules.find(id => id.includes("/node_modules/"));
      if (foreign) throw new Error(`The service worker contains ${foreign}, which the app's credits would lack`);
    },
  };
  await build({
    configFile: false, publicDir: false, logLevel: "warn", plugins: [plugin],
    build: {outDir: folder, emptyOutDir: false, modulePreload: {polyfill: false},
      rolldownOptions: {input: source, output: {entryFileNames: NAME, format: "iife"}}},
  });
}

/** Adds the service worker to a build. The development server has none. */
export function serviceWorkerPlugin(): Plugin {
  let folder: string;
  return {
    name: "service-worker",
    apply: "build",
    configResolved(config) { folder = resolve(config.root, config.build.outDir); },
    closeBundle: {order: "post", sequential: true, handler: () => writeServiceWorker(folder)},
  };
}
