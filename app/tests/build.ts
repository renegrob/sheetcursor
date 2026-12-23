import {build} from "vite";

/** The tests are about the built app, so build it first. */
export default async function () {
  await build({logLevel: "warn"});
}
