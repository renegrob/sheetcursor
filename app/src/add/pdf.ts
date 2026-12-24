// Turns the pages of a PDF into pictures on this device. PDF.js, which does it, is loaded with the first PDF.
import type {PDFPageProxy} from "pdfjs-dist";

/** locked: it needs a password. damaged: also when it has no page. The message never names the file. */
export class PdfError extends Error {
  override name = "PdfError";
  constructor(readonly kind: "locked" | "damaged", detail = "") { super(detail ? `${kind}: ${detail}` : kind); }
}

/** PDF.js itself could not be downloaded. */
export class LoadingError extends Error { override name = "LoadingError"; }

const DPI = 200, POINTS = 72;  // per inch, of the pictures and in a PDF
const LONGEST = 4000;  // pixels

export const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

async function load() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");  // the other build needs browsers newer than Chrome 137
  const folder = new URL(`${import.meta.env.BASE_URL}pdfjs/${pdfjs.version}/`, document.baseURI).href;
  // Started here, since PDF.js would go on without its worker if that can't be loaded, also later when it could.
  const port = new Worker(`${folder}pdf.worker.js`, {type: "module"});
  await new Promise((ready, failed) => {
    port.onmessage = ready;
    port.onerror = () => failed(new Error("PDF.js's worker could not be loaded"));
  });
  const worker = pdfjs.PDFWorker.create({port});
  const end = () => {
    worker.destroy();
    port.terminate();
  };
  return {pdfjs, folder, worker, end};
}

/**
 * The pages one after the other, each made when it is asked for. The picture is null if just this page can't be opened.
 * Throws a PdfError if the whole file is to blame, or a LoadingError.
 */
export async function* pdfPages(file: File): AsyncGenerator<{name: string; picture: Blob | null; number: number; of: number}> {
  const {pdfjs, folder, worker, end} = await load().catch(error => { throw new LoadingError(String(error)); });
  const title = file.name.replace(/\.pdf$/i, "");
  let task: ReturnType<typeof pdfjs.getDocument> | undefined;
  try {
    task = pdfjs.getDocument({
      data: await file.arrayBuffer(), worker, cMapUrl: `${folder}cmaps/`, standardFontDataUrl: `${folder}standard_fonts/`,
      wasmUrl: `${folder}wasm/`, iccUrl: `${folder}iccs/`,
    });
    const pdf = await task.promise, of = pdf.numPages;
    if (!of) throw new PdfError("damaged", "no pages");
    for (let number = 1; number <= of; number++) {
      const picture = await pdf.getPage(number).then(drawn).catch(error => {
        console.warn(`page ${number}: ${(error as Error).name}`);
        return null;
      });
      yield {name: of === 1 ? title : `${title}, ${number}`, picture, number, of};
    }
  } catch (error) {
    if (error instanceof PdfError) throw error;
    const {name} = error as Error;
    throw new PdfError(name === "PasswordException" ? "locked" : "damaged", name);
  } finally {
    await task?.destroy();
    end();
  }
}

async function drawn(page: PDFPageProxy): Promise<Blob | null> {
  const {width, height} = page.getViewport({scale: 1});
  const viewport = page.getViewport({scale: Math.min(DPI / POINTS, LONGEST / Math.max(width, height))});
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  try {
    // as for a printer: without buttons, and it goes on while another tab is in front
    await page.render({canvas, viewport, background: "#fff", intent: "print"}).promise;
    return await new Promise(done => canvas.toBlob(done, "image/jpeg", 0.92));
  } finally {
    canvas.width = canvas.height = 0;  // frees its memory at once
    page.cleanup();
  }
}
