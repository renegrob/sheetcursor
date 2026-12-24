import {defineConfig} from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  globalSetup: "./tests/build.ts",
  fullyParallel: true,
  use: {channel: "chrome", serviceWorkers: "block"},  // it would answer before a test can; offline.spec.ts allows it
  projects: [
    {name: "app", testIgnore: "scan/**"},
    {name: "scan", testMatch: "scan/**/*.spec.ts", timeout: 300_000,  // reads real pages; by hand, with npm run test:scan
      use: {serviceWorkers: "allow"}},
  ],
});
