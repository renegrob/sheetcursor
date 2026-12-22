const now = () => performance.now(), log = m => postMessage({log: m});
const buf = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.arrayBuffer(); };
onmessage = async ({data: q}) => {
  try { postMessage({done: await main(q)}); } catch (e) { postMessage({done: {error: String(e?.stack || e)}}); }
};
async function main({ep = "webgpu", threads = 4, pages, dispose}) {
  const out = {ep, threads: +threads, isolated: crossOriginIsolated, dispose: !!dispose, pages: []}, t0 = now();
  const [ort, {loadPyodide}] = await Promise.all([import(ep === "webgpu" ? "./ort/ort.webgpu.min.mjs" : "./ort/ort.wasm.min.mjs"), import("./vendor/pyodide.mjs")]);
  ort.env.wasm.numThreads = +threads; ort.env.logLevel = "error";
  const py = await loadPyodide({indexURL: "./vendor/"}); out.pyodide_ms = Math.round(now() - t0);
  py.setStdout({batched: () => {}}); py.setStderr({batched: () => {}});
  let t = now(); await py.loadPackage(["numpy", "opencv-python", "pillow", "typing-extensions"], {messageCallback() {}}); out.packages_ms = Math.round(now() - t);
  py.unpackArchive(await buf("vendor/homr_src.zip"), "zip"); py.FS.writeFile("bridge.py", await (await fetch("bridge.py")).text());
  log(`pyodide ${out.pyodide_ms} ms, packages ${out.packages_ms} ms`);

  const sessions = {}; let model = {};
  const add = (k, ms) => { const m = model[k] ??= {ms: 0, calls: 0}; m.ms += ms; m.calls++; };
  const session = async (file, p) => sessions[file] ??= await ort.InferenceSession.create(new Uint8Array(await buf(`models/${file}`)), {executionProviders: [p]});
  const big = f => /segnet|encoder/.test(f);
  self.runModel = async (file, args) => {
    const s = await session(file, big(file) ? ep : "wasm"), t = now(), feed = {};
    for (const [k, type, data, dims] of args) feed[k] = new ort.Tensor(type, data, dims);
    const o = await s.run(feed), r = [];
    for (const n of s.outputNames) r.push({data: dispose ? (await o[n].getData()).slice() : await o[n].getData(), dims: o[n].dims});
    if (dispose) { Object.values(feed).forEach(x => x.dispose()); Object.values(o).forEach(x => x.dispose()); }
    add(file.split(/[-.]/)[0].replace(/_(308|pytorch.*|pdmx2|h1|v1)$/, ''), now() - t); return r;
  };
  self.decodeStaff = async ctx => {
    const s = await session("decoder_loop.onnx", "wasm"), t = now(), o = await s.run({context0: new ort.Tensor("float32", ctx, [1, 1280, 512])});
    const names = ["rhythms", "pitchs", "lifts", "articulations", "slurs", "positions"], n = o.rhythms.data.length, all = new Int32Array(6 * n);
    names.forEach((k, i) => o[k].data.forEach((v, j) => all[i * n + j] = Number(v)));
    add("decoder", now() - t); return [all, o.attention.data];
  };
  t = now(); await py.runPythonAsync("import bridge, homr.main; bridge.install_decoder()"); out.import_ms = Math.round(now() - t);
  for (const f of [["segnet_308-3296ccd40960f90ca6ab9c035cca945675d30a0f_argmax.onnx", ep], ["encoder_pytorch_model_617-b37c78a93962ecd3b4d64c17c1e4e9452e695497.onnx", ep], ["decoder_loop.onnx", "wasm"]]) await session(...f);
  out.ready_ms = Math.round(now() - t0); log(`homr imported in ${out.import_ms} ms; ready after ${out.ready_ms} ms`);

  for (const page of pages.split(",")) {
    model = {}; py.FS.writeFile(page, new Uint8Array(await buf(`images/${page}`))); const r = {page}; out.pages.push(r); t = now();
    try { r.xml = await py.runPythonAsync(`bridge.recognise(${JSON.stringify(page)})`); } catch (e) { r.error = String(e); }
    r.total_ms = Math.round(now() - t); r.models = model; r.python_ms = Math.round(r.total_ms - Object.values(model).reduce((a, m) => a + m.ms, 0));
    log(`${page} total ${r.total_ms} ms, python ${r.python_ms} ms, ` + Object.entries(model).map(([k, m]) => `${k} ${Math.round(m.ms)}/${m.calls}`).join(", ") + (r.error ? "\n" + r.error.slice(-900) : ""));
  }
  return out;
}
