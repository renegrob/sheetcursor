import {expect, test} from "vitest";
import {kindOf} from "./failure.ts";

const python = (last: string) => Object.assign(new Error(`Traceback (most recent call last):\n  File "homr/memory.py", line 1, in allocate_gpudevice\n${last}\n`), {name: "PythonError"});
const inMemoryFile = new Error("no such note");
inMemoryFile.stack = "Error: no such note\n    at webgpu/memory.js:1:1";

test.each([
  ["memory", new RangeError("Array buffer allocation failed")],
  ["memory", new WebAssembly.RuntimeError("Out of memory")],
  ["memory", new Error("failed to call OrtRun(). ERROR_CODE: 6, std::bad_alloc")],
  ["memory", python("MemoryError")],
  ["gpu", new Error("Failed to get GPU adapter: WebGPU is not available")],
  ["failed", python("ValueError: not a picture")],
  ["failed", inMemoryFile],
  ["failed", "a text"],
])("the kind is %s: %s", (kind, error) => {
  expect(kindOf(error)).toBe(kind);
});
