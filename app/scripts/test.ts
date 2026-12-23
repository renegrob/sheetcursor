// Type check, unit tests and browser tests at the same time. Each one's output is printed as a whole when it ends.
import {exec} from "node:child_process";

const results = await Promise.all(["check", "test:unit", "test:e2e"].map(script => new Promise<boolean>(done => {
  exec(`npm run ${script}`, {maxBuffer: 1 << 26}, (error, stdout, stderr) => {
    console.log(`${stdout}${stderr}\n== ${script}: ${error ? "FAILED" : "passed"} ==`);
    done(!error);
  });
})));
process.exitCode = results.every(Boolean) ? 0 : 1;
