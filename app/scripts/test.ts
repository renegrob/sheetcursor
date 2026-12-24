// Type check and unit tests at the same time, then the browser tests: beside those, the tests of the audio clock would measure
// how busy the computer is. Each one's output is printed as a whole when it ends.
import {exec} from "node:child_process";

const run = (script: string) => new Promise<boolean>(done => {
  exec(`npm run ${script}`, {maxBuffer: 1 << 26}, (error, stdout, stderr) => {
    console.log(`${stdout}${stderr}\n== ${script}: ${error ? "FAILED" : "passed"} ==`);
    done(!error);
  });
});

const results = await Promise.all([run("check"), run("test:unit")]);
results.push(await run("test:e2e"));
process.exitCode = results.every(Boolean) ? 0 : 1;
