// The built app, served as on the web, for tests that use it. `page.goto("./")` opens it.
import {test as base} from "@playwright/test";
import {fileURLToPath} from "node:url";
import {serve} from "./server.ts";

export {expect} from "@playwright/test";

export const APP = fileURLToPath(new URL("../dist", import.meta.url));

export const test = base.extend<{}, {address: string}>({
  address: [async ({}, use) => {
    const server = await serve(APP);
    await use(server.url);
    server.stop();
  }, {scope: "worker"}],
  baseURL: ({address}, use) => use(address),
});
