import {svelte} from "@sveltejs/vite-plugin-svelte";
import {playwright} from "@vitest/browser-playwright";
import {creditsPlugin} from "./scripts/credits.ts";
import {defineConfig} from "vitest/config";

export default defineConfig({
  base: "./",  // the site is in a subfolder, and works in any
  plugins: [svelte({configFile: false}), creditsPlugin()],
  server: {fs: {allow: [".", "../LICENSE"]}},  // the licence is shown in the app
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
