import {svelte} from "@sveltejs/vite-plugin-svelte";
import {playwright} from "@vitest/browser-playwright";
import {creditsPlugin} from "./scripts/credits.ts";
import {pdfjsFilesPlugin} from "./scripts/pdfjs-files.ts";
import {scannerFilesPlugin} from "./scripts/scanner-files.ts";
import {serviceWorkerPlugin} from "./scripts/service-worker.ts";
import {versionPlugin} from "./scripts/version.ts";
import {defineConfig} from "vitest/config";

export default defineConfig({
  base: "./",  // the site is in a subfolder, and works in any
  plugins: [svelte({configFile: false}), versionPlugin(), creditsPlugin(), pdfjsFilesPlugin(), scannerFilesPlugin(), serviceWorkerPlugin()],
  server: {fs: {allow: [".", "../LICENSE", "../proof/web/images"]}},  // the licence is shown in the app, the pictures are for tests
  build: {modulePreload: {polyfill: false}},  // Chrome needs none, and it would be code to credit
  test: {
    projects: [
      {extends: true, test: {name: "node", include: ["scripts/**/*.test.ts"]}},
      {extends: true, test: {name: "browser", include: ["src/**/*.test.ts"], browser: {
        enabled: true, headless: true,
        provider: playwright({launchOptions: {channel: "chrome"}}), instances: [{browser: "chromium"}],
      }}},
    ],
  },
});
