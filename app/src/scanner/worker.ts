// Runs unmodified homr (Python) in Pyodide, and its models with ONNX Runtime Web. scanner/bridge.py is the Python side.
import type {ScannerFiles} from "../../scripts/scanner-files.ts";
import {kindOf} from "./failure.ts";
import {Files, keepLicences, neededBy, RUNTIME} from "./files.ts";
import type {Answer, Mode, RawScan, Request} from "./protocol.ts";
import {trial} from "./trial.ts";

const LARGEST = 3200;  // pixels of a picture's longer side
const GPU_BATCH = 2;  // pieces of a page at once; homr's 8 need 0.8 GB more graphics memory and are hardly faster
const TRIAL_PIECE = {x: 800, y: 900, size: 320};  // of the example's page; it has every kind of thing that the model tells apart
const PACKAGES = ["numpy", "opencv-python", "pillow", "typing-extensions"];
const DECODED = ["rhythms", "pitchs", "lifts", "articulations", "slurs", "positions"];  // in the order bridge.py expects

// What is used of ONNX Runtime and Pyodide. They are among the scanner's files, not packages of the app.
type Numbers = ArrayLike<number | bigint>;
interface Tensor { data: Numbers; dims: readonly number[]; getData(): Promise<Numbers> }
interface Session { outputNames: string[]; run(feed: Record<string, Tensor>): Promise<Record<string, Tensor>>; release(): Promise<void> }
interface Ort {
  env: {
    logLevel: string;
    wasm: {numThreads: number; wasmBinary: ArrayBuffer; wasmPaths: {mjs: string}};
    webgpu: {device: Promise<{lost: Promise<{message: string}>}>};
  };
  Tensor: new (type: string, data: Numbers, dims: readonly number[]) => Tensor;
  InferenceSession: {create(model: Uint8Array, options: {executionProviders: string[]}): Promise<Session>};
}
interface Pyodide {
  loadPackage(names: string[], options: {messageCallback(): void}): Promise<unknown>;
  runPythonAsync(code: string): Promise<string>;
  setStdout(options: {batched(): void}): void;
  setStderr(options: {batched(): void}): void;
  unpackArchive(archive: ArrayBuffer, format: string): void;
  FS: {writeFile(name: string, bytes: Uint8Array): void};
}

const answer = (message: Answer) => postMessage(message);
let files: Files;
let scan: (picture: Blob) => Promise<RawScan>;

onmessage = async ({data}: MessageEvent<Request>) => {
  try {
    answer({kind: "done", result: await handle(data)});
  } catch (error) {
    answer({kind: "failed", error: files?.failed ?? kindOf(error), detail: String((error as Error)?.stack ?? error)});
  }
};

async function handle(request: Request): Promise<RawScan | boolean | undefined> {
  if (request.kind === "scan") return scan(request.picture);
  if (request.kind === "trial") return tryGpu(request.files, request.example);
  try {
    scan = await start(request.mode, request.files);
  } catch (error) {
    if (!files.failed) await files.distrust();  // a copy that was damaged later could be the reason
    throw error;
  }
}

function useFiles(list: ScannerFiles, wanted: string[]) {
  files = new Files(list, wanted, (done, total, loaded) => answer({kind: "progress", done, total, loaded, fetching: files.fetching}));
}

const importScript = async (name: string) => import(/* @vite-ignore */ await files.script(name));

async function loadOrt(mode: Mode): Promise<Ort> {
  const {entry, glue, binary} = RUNTIME[mode], ort: Ort = await importScript(entry);
  ort.env.logLevel = "error";
  // without the headers for threads there is no shared memory
  Object.assign(ort.env.wasm, {numThreads: crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency) : 1,
    wasmPaths: {mjs: await files.script(glue)}, wasmBinary: await files.bytes(binary)});
  return ort;
}

/** Only the models that read pictures gain from the GPU. */
function openModel(ort: Ort, name: string, model: ArrayBuffer, mode: Mode): Promise<Session> {
  const provider = mode === "gpu" && /segnet|encoder/.test(name) ? "webgpu" : "wasm";
  return ort.InferenceSession.create(new Uint8Array(model), {executionProviders: [provider]});
}

const modelsOf = (list: ScannerFiles) => Object.keys(list.files).filter(name => name.endsWith(".onnx"));

/** Compares the GPU with the slower, reliable way on a piece of a page. */
async function tryGpu(list: ScannerFiles, example: string): Promise<boolean> {
  const segnet = modelsOf(list).find(name => name.startsWith("segnet"))!;
  useFiles(list, [...Object.values(RUNTIME.gpu), segnet]);
  const response = await fetch(example).catch(() => null);
  if (!response?.ok) {
    files.failed = "download";  // no fault of the GPU
    throw new Error(`${response?.status ?? "no answer"} for the example`);
  }
  const {x, y, size} = TRIAL_PIECE, canvas = new OffscreenCanvas(size, size).getContext("2d")!;
  canvas.drawImage(await createImageBitmap(await response.blob(), x, y, size, size), 0, 0);
  const {data} = canvas.getImageData(0, 0, size, size), pixels = size * size;
  const colours = Float32Array.from({length: 3 * pixels}, (_, i) => data[4 * (i % pixels) + Math.floor(i / pixels)]);  // one after the other

  // a slow or failed download must not count against the GPU
  const ort = await loadOrt("gpu"), model = await files.bytes(segnet), input = new ort.Tensor("float32", colours, [1, 3, size, size]);
  return trial(async mode => {
    const session = await openModel(ort, segnet, model, mode);
    const labels = Uint8Array.from(await (await session.run({input})).output.getData() as ArrayLike<number>);
    await session.release();
    return labels;
  });
}

/** Loads everything, also what the first page may not need: by the next one the browser can be offline. */
async function start(mode: Mode, list: ScannerFiles): Promise<(picture: Blob) => Promise<RawScan>> {
  useFiles(list, neededBy(mode, list));
  await files.tidy();
  void keepLicences(list);
  const [ort, python] = await Promise.race([Promise.all([loadOrt(mode), loadPython()]), files.failure]);
  const sessions: Record<string, Session> = {};
  for (const name of modelsOf(list)) sessions[name] = await openModel(ort, name, await files.bytes(name), mode);
  // a lost GPU leaves its last request without an answer
  if (mode === "gpu") {
    const device = await ort.env.webgpu.device;
    void device.lost.then(({message}) => answer({kind: "failed", error: "gpu", detail: message}));
  }

  // bridge.py calls these two
  const runModel = async (name: string, inputs: [string, string, Numbers, number[]][]) => {
    const feed = Object.fromEntries(inputs.map(([input, type, data, dims]) => [input, new ort.Tensor(type, data, dims)]));
    const session = sessions[name], outputs = await session.run(feed);
    return Promise.all(session.outputNames.map(async output => ({data: await outputs[output].getData(), dims: outputs[output].dims})));
  };
  const decodeStaff = async (context: Float32Array) => {
    const {attention, ...tokens} = await sessions["decoder_loop.onnx"].run({context0: new ort.Tensor("float32", context, [1, 1280, 512])});
    const all = (kind: string) => DECODED.flatMap(name => Array.from(tokens[name + kind].data, Number));
    const has = (kind: string) => DECODED.every(name => tokens[name + kind]);  // a page can be read without the last two
    return [Int32Array.from(all("")), attention.data, has("_best") ? Int32Array.from(all("_best")) : null, has("_sure") ? Float32Array.from(all("_sure")) : null];
  };
  Object.assign(self, {runModel, decodeStaff});
  await python.runPythonAsync(`import bridge, homr.main; bridge.install_decoder()${mode === "gpu" ? `; bridge.set_batch(${GPU_BATCH})` : ""}`);

  return async picture => {
    const {png, width, height} = await prepare(picture);
    python.FS.writeFile("page.png", png);
    return {...JSON.parse(await python.runPythonAsync(`bridge.recognise("page.png")`)), width, height};
  };
}

/** Rejects if Python's program doesn't start, for example for lack of memory. Pyodide only logs that, and then never answers. */
function programFailure(): Promise<never> {
  const instantiate = WebAssembly.instantiateStreaming;
  return new Promise((_, reject) => {
    WebAssembly.instantiateStreaming = (...program) => {
      const started = instantiate(...program);
      started.catch(reject);
      return started;
    };
  });
}

async function loadPython(): Promise<Pyodide> {
  // Pyodide asks for its files by their address
  const fetchOther = self.fetch.bind(self);
  self.fetch = async (input, init) => {
    const name = files.nameAt(input instanceof globalThis.Request ? input.url : String(input));
    return name ? files.response(name) : fetchOther(input, init);
  };
  const {loadPyodide} = await importScript("pyodide/pyodide.mjs"), {default: createPyodideModule} = await importScript("pyodide/pyodide.asm.mjs");
  const python: Pyodide = await Promise.race([programFailure(), loadPyodide({indexURL: files.folder("pyodide/pyodide.mjs"), createPyodideModule})]);
  const quiet = {batched() {}};
  python.setStdout(quiet);
  python.setStderr(quiet);
  await python.loadPackage(PACKAGES, {messageCallback() {}});
  python.unpackArchive(await files.bytes("homr_src.zip"), "zip");
  python.FS.writeFile("bridge.py", new Uint8Array(await files.bytes("bridge.py")));
  return python;
}

/** Any picture the browser can show, upright, not too large, and as a PNG, which homr can read. */
async function prepare(picture: Blob) {
  const image = await createImageBitmap(picture), scale = Math.min(1, LARGEST / Math.max(image.width, image.height));
  const canvas = new OffscreenCanvas(Math.round(image.width * scale), Math.round(image.height * scale)), {width, height} = canvas;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";  // where the picture is transparent
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  image.close();
  const png = new Uint8Array(await (await canvas.convertToBlob({type: "image/png"})).arrayBuffer());
  return {png, width, height};
}
