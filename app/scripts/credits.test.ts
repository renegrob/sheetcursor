import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {build, createServer, type Rolldown} from "vite";
import {describe, expect, test} from "vitest";
import {credits} from "../src/settings/credits.ts";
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

  test("virtual:credits names what is in the bundle, not the build tools", async () => {
    const code = await bundle("uses-svelte.js");
    expect(code).toContain("Permission is hereby granted");
    expect(code).toMatch(/name:\s*[`"']svelte[`"']/);
    expect(code).not.toMatch(/name:\s*[`"']vite[`"']/);
  });

  test("a bundled package without a licence file stops it, even if no one reads the credits", async () => {
    await expect(bundle("uses-no-licence.js")).rejects.toThrow("no-licence");
  });
});

test("the development server, which has no bundle, names what the app depends on", async () => {
  const server = await createServer({configFile: false, logLevel: "silent", plugins: [creditsPlugin()], server: {middlewareMode: true, ws: false}});
  try {
    const {default: credits} = await server.ssrLoadModule("virtual:credits");
    expect(credits).toEqual(creditsFor(["svelte"]));
  } finally {
    await server.close();
  }
});

test("the README credits what the app credits", () => {
  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const section = readme.split(/^### The app's credits$/m)[1]?.split(/^##/m)[0] ?? "";
  const named = [...section.matchAll(/^- \[([^\]]+)\]/gm)].map(match => match[1]);
  expect(named.sort()).toEqual(credits.map(credit => credit.name).sort());
});
