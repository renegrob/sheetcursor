import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import type {Plugin} from "vite";

export interface Credit { name: string; version: string; link: string; licence: string; text: string }

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MODULES = join(ROOT, "node_modules/");
const PACKAGE = /^(.*node_modules\/)?(@[^/]+\/)?[^/]+/;  // the folder of a package, also of a nested one
const LICENCE_FILE = /^(licen[cs]e|copying|notice)/i;
const VIRTUAL = "\0virtual:credits", PLACEHOLDER = "__CREDITS__";

const packageJson = (folder: string) => JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));

/** The licences of packages, given as folders in node_modules. Throws if one has no licence or no text of it. */
export function creditsFor(packages: string[]): Credit[] {
  return packages.map(folder => {
    const path = join(MODULES, folder);
    const {name, version, license, homepage} = packageJson(path);
    const files = readdirSync(path).filter(file => LICENCE_FILE.test(file)).sort();
    if (!license || !files.some(file => !/^notice/i.test(file))) throw new Error(`${name}: no licence, or no file with its text`);
    const text = files.map(file => readFileSync(join(path, file), "utf8")).join("\n\n");
    return {name, version, link: homepage ?? `https://www.npmjs.com/package/${name}`, licence: license, text};
  });
}

/** The folders of the packages that these modules belong to. */
const packagesOf = (ids: string[]) =>
  [...new Set(ids.filter(id => id.startsWith(MODULES)).map(id => id.slice(MODULES.length).match(PACKAGE)![0]))].sort();

/** Provides `virtual:credits`, the licences of what the app is built from, and stops a build if one is missing. */
export function creditsPlugin(): Plugin {
  let dev = false;
  const inWorkers: string[] = [];  // Vite bundles each web worker apart, before the bundle that starts it is written
  const workerModules: Plugin = {
    name: "credits-of-workers",
    generateBundle(_options, bundle) {
      inWorkers.push(...Object.values(bundle).flatMap(file => file.type === "chunk" ? file.moduleIds : []));
    },
  };
  return {
    name: "credits",
    config: () => ({worker: {plugins: () => [workerModules]}}),
    configResolved(config) { dev = config.command === "serve"; },
    resolveId: id => id === "virtual:credits" ? VIRTUAL : null,
    load(id) {
      if (id !== VIRTUAL) return null;
      // Only a build knows its bundle; the development server names what package.json says the app uses.
      const credits = dev ? JSON.stringify(creditsFor(Object.keys(packageJson(ROOT).dependencies))) : PLACEHOLDER;
      return `export default ${credits};`;
    },
    renderChunk(code, _chunk, _options, meta) {
      const credits = creditsFor(packagesOf([...inWorkers, ...Object.values(meta.chunks).flatMap(chunk => chunk.moduleIds)]));
      return code.includes(PLACEHOLDER) ? code.replace(PLACEHOLDER, () => JSON.stringify(credits)) : null;
    },
  };
}
