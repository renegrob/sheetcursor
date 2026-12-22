// What the page shows: texts, buttons and the report in plain words.
export const element = id => document.getElementById(id);
export const log = text => { element("log").textContent += text + "\n"; };
export const setText = (id, text) => { element(id).textContent = text; };
export const enable = (ids, on) => ids.forEach(id => { element(id).disabled = !on; });

/** The number of notes in a score; rests don't count. */
export function countNotes(xml) {
  const notes = new DOMParser().parseFromString(xml, "text/xml").querySelectorAll("note");
  return [...notes].filter(note => !note.querySelector("rest")).length;
}

// without the name of the Python class in front
const lastLine = error => error.trim().split("\n").at(-1).replace(/^[\w.]+: /, "").slice(0, 300);
const GPU_CHECK = {none: "not checked", passed: "passed", failed: "failed, so the GPU is not used"};

function pageText({page, notes, total_ms, wasm_mb, largest_batch, error}) {
  if (error) return `${page}: could not be read\n${lastLine(error)}`;
  return `${page}: ${notes} notes${notes ? "" : " (nothing was found)"}, ${Math.round(total_ms / 1000)} seconds, ${wasm_mb} MB memory${largest_batch ? `, batch ${largest_batch}` : ""}`;
}

/** How a scan runs or ran. The batch size is the one asked for; without one, homr uses its own. */
const setup = (mode, batch) => [mode === "gpu" ? "GPU" : "no GPU", batch ? `batch ${batch}` : "automatic batch size"];

export function reportText(r) {
  const {adapter, trial, agree, error} = r.gpu, [gpu, batch] = setup(r.mode, r.batch);
  return [
    ...r.pages.map(pageText), ...(r.pages.length ? [""] : ["No page scanned yet.", ""]),
    `Scans with: ${gpu}, ${r.threads} thread${r.threads === 1 ? "" : "s"}, ${batch}`,
    `GPU: ${adapter ? `found, check ${GPU_CHECK[trial]}` : "not found"}${agree ? ` (${(agree * 100).toFixed(2)}% the same)` : ""}`,
    ...(error ? [`GPU problem: ${lastLine(error)}`] : []),
    ...(r.ready_ms ? [`Getting ready took ${Math.round(r.ready_ms / 1000)} seconds`] : []),
    ...(r.crash ? [`Stopped last time at: ${r.crash.page} (${setup(r.crash.mode, r.crash.batch).join(", ")})`] : []),
    ...(r.screen_on === null ? [] : [`Screen: ${r.screen_on ? "kept on" : "can switch off"} while scanning`]),
    `JSPI: ${r.jspi ? "yes" : "no"}`, `Browser: ${r.browser}`, `Version: ${r.version}`,
    ...(r.warning ? [r.warning] : []),
  ].join("\n");
}

/** Copies the report, or marks it so that the person can copy it if the browser doesn't allow it. */
export async function copyReport() {
  try {
    await navigator.clipboard.writeText(element("result").textContent);
    setText("copy", "Copied");
    setTimeout(setText, 2000, "copy", "Copy report");
  } catch {
    getSelection().selectAllChildren(element("result"));
    setText("copy", "Marked above. Please copy it by hand");
  }
}
