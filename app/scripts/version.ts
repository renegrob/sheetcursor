// The app's version: when its last commit was made, in UTC. The app has it built in, and the site has it in a file of its own,
// so that an app that is kept on a device can tell whether a newer one is online.
import {execFileSync} from "node:child_process";
import type {Plugin} from "vite";

export const VERSION_FILE = "version.json";

function lastCommit() {
  const seconds = Number(execFileSync("git", ["log", "-1", "--format=%ct"], {encoding: "utf8"}));
  return new Date(seconds * 1000).toISOString().slice(0, 16).replace("T", " ");
}

export function versionPlugin(): Plugin {
  const version = lastCommit();
  return {
    name: "version",
    config: () => ({define: {"import.meta.env.VERSION": JSON.stringify(version)}}),
    generateBundle() { this.emitFile({type: "asset", fileName: VERSION_FILE, source: JSON.stringify({version})}); },
  };
}
