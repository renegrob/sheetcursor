const now = () => performance.now(), log = m => postMessage({log: m});
const buf = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.arrayBuffer(); };
// Large files: Chrome stops a service worker that needs over 5 minutes to answer, which breaks slow downloads. So this worker downloads
// and stores them itself, in the service worker's cache. X-Direct tells the service worker to stay out of it.
const cacheOf = async version => {
  // only the service worker creates and deletes caches; there is none if another tab has replaced this version
  try { return await caches.has("scan-test-" + version) ? await caches.open("scan-test-" + version) : null; } catch { return null; }
};
const large = async (url, version) => {
  const cache = await cacheOf(version), kept = await cache?.match(url);
  if (kept) return kept.arrayBuffer();
  const r = await fetch(url, {cache: "no-cache", headers: {"X-Direct": "1"}}); if (r.status !== 200) throw new Error(`${r.status} ${url}`);
  const bytes = await r.arrayBuffer(), length = r.headers.get("Content-Length");
  // a compressed response gives its compressed length, so that one can't be compared
  if (length && !r.headers.has("Content-Encoding") && +length !== bytes.byteLength) throw new Error(`${url} is incomplete`);
  await cache?.put(url, new Response(bytes)).catch(e => console.warn(`Not kept for offline use: ${url}`, e));
  return bytes;
};
const SEGNET = "segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f_argmax.onnx", MODELS = [SEGNET,
  "encoder_pytorch_model_617-b37c78a93962ecd3b4d64c17c1e4e9452e695497.onnx", "decoder_loop.onnx", "numbers_v1.onnx",
  "staff_pieces_h1-165e413e0edb2d8d2486e2bface8f345e6641ec9.onnx", "staff_relations_pdmx2-cc40992a36690003f7ed2bebe197016f19242fa6.onnx"];

// ONNX Runtime doesn't show its memory, so remember every memory that is made in this worker
const memories = [];
WebAssembly.Memory = class extends WebAssembly.Memory { constructor(size) { super(size); memories.push(this); } };

let scanPage;
const answers = {trial, scan: q => scanPage(q), start: async q => { let info; [scanPage, info] = await start(q); return info; }};
onmessage = async ({data: q}) => {
  try { postMessage({done: await answers[q.kind](q)}); } catch (e) { postMessage({done: {error: String(e?.stack || e)}}); }
};

async function loadOrt(ep, threads, version) {
  const ort = await import(ep === "webgpu" ? "./ort/ort.webgpu.min.mjs" : "./ort/ort.wasm.min.mjs");
  ort.env.wasm.numThreads = threads; ort.env.logLevel = "error";
  ort.env.wasm.wasmBinary = await large(ep === "webgpu" ? "ort/ort-wasm-simd-threaded.asyncify.wasm" : "ort/ort-wasm-simd-threaded.wasm", version);
  return ort;
}

/** A piece of a sample page in the form the segmentation model takes. */
async function trialPiece(ort) {
  const picture = await createImageBitmap(new Blob([await buf("images/faehrmann-scan.png")]), 1200, 640, 320, 320);
  const canvas = new OffscreenCanvas(320, 320).getContext("2d"); canvas.drawImage(picture, 0, 0);
  const rgba = canvas.getImageData(0, 0, 320, 320).data, n = 320 * 320;
  return new ort.Tensor("float32", Float32Array.from({length: 3 * n}, (_, i) => rgba[4 * (i % n) + Math.floor(i / n)]), [1, 3, 320, 320]);
}

/** Runs the segmentation model with and without the GPU. Returns the share of labels that agree, 0 to 1. */
async function trial({threads, version, fake}) {
  const ort = await loadOrt("webgpu", threads, version), model = await large(`models/${SEGNET}`, version), input = await trialPiece(ort);
  const labels = async ep => {
    const s = await ort.InferenceSession.create(new Uint8Array(model), {executionProviders: [ep]});
    try { return (await (await s.run({input})).output.getData()).slice(); } finally { await s.release(); }
  };
  const expected = await labels("wasm");
  try {
    const timeout = new Promise((_, fail) => setTimeout(fail, 60_000, "The GPU did not answer within a minute"));
    const found = fake ? expected.map(label => label + 1) : await Promise.race([labels("webgpu"), timeout]);
    const agree = expected.filter((label, i) => label === found[i]).length / expected.length;
    log(`GPU check: ${agree * 100}% the same, ${new Set(expected).size} kinds of labels`);
    return {agree};
  } catch (e) { return {agree: 0, gpu_error: String(e?.message || e)}; }
}

/** Loads everything. `batch` is the batch size of the segmentation, or null for homr's own. Returns the function that scans a page, and how long loading took. */
async function start({ep, threads, version, batch}) {
  const out = {}, t0 = now();
  const [ort, {loadPyodide}] = await Promise.all([loadOrt(ep, threads, version), import("./vendor/pyodide.mjs")]);
  const py = await loadPyodide({indexURL: "./vendor/"}); out.pyodide_ms = Math.round(now() - t0);
  py.setStdout({batched: () => {}}); py.setStderr({batched: () => {}});
  let t = now(); await py.loadPackage(["numpy", "opencv-python", "pillow", "typing-extensions"], {messageCallback() {}}); out.packages_ms = Math.round(now() - t);
  py.unpackArchive(await buf("vendor/homr_src.zip"), "zip"); py.FS.writeFile("bridge.py", new Uint8Array(await buf("bridge.py")));
  log(`pyodide ${out.pyodide_ms} ms, packages ${out.packages_ms} ms`);

  const sessions = {}; let model = {}, largestBatch = 0;
  const add = (k, ms) => { const m = model[k] ??= {ms: 0, calls: 0}; m.ms += ms; m.calls++; };
  const provider = file => /segnet|encoder/.test(file) ? ep : "wasm";
  const session = async file => sessions[file] ??= await ort.InferenceSession.create(new Uint8Array(await large(`models/${file}`, version)), {executionProviders: [provider(file)]});
  self.runModel = async (file, args) => {
    const s = await session(file), t = now(), feed = {};
    for (const [k, type, data, dims] of args) feed[k] = new ort.Tensor(type, data, dims);
    if (file === SEGNET) largestBatch = Math.max(largestBatch, args[0][3][0]);
    const o = await s.run(feed), r = [];
    for (const n of s.outputNames) r.push({data: await o[n].getData(), dims: o[n].dims});
    add(file.split(/[-.]/)[0].replace(/_(308|pytorch.*|pdmx2|h1|v1)$/, ''), now() - t); return r;
  };
  self.decodeStaff = async ctx => {
    const s = await session("decoder_loop.onnx"), t = now(), o = await s.run({context0: new ort.Tensor("float32", ctx, [1, 1280, 512])});
    const names = ["rhythms", "pitchs", "lifts", "articulations", "slurs", "positions"], n = o.rhythms.data.length, all = new Int32Array(6 * n);
    names.forEach((k, i) => o[k].data.forEach((v, j) => all[i * n + j] = Number(v)));
    add("decoder", now() - t); return [all, o.attention.data];
  };
  t = now(); await py.runPythonAsync("import bridge, homr.main; bridge.install_decoder()" + (batch ? `; bridge.set_batch(${batch})` : "")); out.import_ms = Math.round(now() - t);
  // all models, also those this page may not need: the next page may, and by then the browser can be offline
  for (const file of MODELS) await session(file);
  // a lost GPU leaves its last request without an answer
  if (ep === "webgpu") Promise.resolve(ort.env.webgpu.device).then(d => d.lost).then(e => postMessage({done: {error: `The GPU stopped: ${e.message}`}}));
  out.ready_ms = Math.round(now() - t0); log(`homr imported in ${out.import_ms} ms; ready after ${out.ready_ms} ms`);

  return [async ({page, file}) => {
    model = {}; largestBatch = 0; const r = {xml: null, error: null}; t = now();
    try {
      py.FS.writeFile(page, new Uint8Array(file ? await file.arrayBuffer() : await buf(`images/${page}`)));
      r.xml = await py.runPythonAsync(`bridge.recognise(${JSON.stringify(page)})`);
    } catch (e) { r.error = String(e); }
    r.total_ms = Math.round(now() - t); r.models = model; r.largest_batch = largestBatch; r.python_ms = Math.round(r.total_ms - Object.values(model).reduce((a, m) => a + m.ms, 0));
    const bytes = [py._module.HEAPU8.buffer, ...memories.map(m => m.buffer)].reduce((sum, b) => sum + b.byteLength, 0);
    r.wasm_mb = Math.round(bytes / 1e6);
    log(`${page} total ${r.total_ms} ms, python ${r.python_ms} ms, ` + Object.entries(model).map(([k, m]) => `${k} ${Math.round(m.ms)}/${m.calls}`).join(", ") + (r.error ? "\n" + r.error.slice(-900) : ""));
    return r;
  }, out];
}
