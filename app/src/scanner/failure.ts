// Tells from an error what the person can do about it.

/** For all that a worker can fail with but downloads, which look like any other error by the time Python or ONNX Runtime report them. */
export function kindOf(error: unknown): "memory" | "failed" | "gpu" {
  const {name, message} = error instanceof Error ? error : {name: "", message: String(error)};
  // the message of a PythonError is the whole traceback, with the error itself in the last line
  const text = `${name}: ${name === "PythonError" ? message.trim().split("\n").at(-1) : message}`;
  if (/memory|bad_alloc|allocat/i.test(text)) return "memory";
  return /webgpu|gpudevice/i.test(text) ? "gpu" : "failed";
}
