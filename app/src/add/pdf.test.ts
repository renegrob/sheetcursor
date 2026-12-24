import {afterEach, expect, test, vi} from "vitest";
import {makePdf} from "../../tests/pdf.ts";
import {isPdf, PdfError, pdfPages} from "./pdf.ts";

afterEach(() => { vi.unstubAllGlobals(); });

const file = (content: string, name = "My waltz.pdf") => new File([content], name, {type: "application/pdf"});

async function pagesOf(pdf: File) {
  const pages = [];
  for await (const page of pdfPages(pdf)) pages.push(page);
  return pages;
}

async function pixels(picture: Blob) {
  const bitmap = await createImageBitmap(picture), {width, height} = bitmap;
  const context = new OffscreenCanvas(width, height).getContext("2d")!;
  context.drawImage(bitmap, 0, 0);
  const dark = (x: number, y: number, w: number, h: number) => {
    const {data} = context.getImageData(x, y, w, h);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] < 128) sum++;
    return sum;
  };
  return {width, height, dark};
}

test("the pages become pictures on white, at 200 dots per inch, one after the other", async () => {
  const text = "BT /F1 40 Tf 72 720 Td (Waltz) Tj ET";
  const [first, second, ...others] = await pagesOf(file(makePdf([{draw: "0 0 72 72 re f"}, {draw: text}])));
  expect(others).toEqual([]);
  expect([first, second].map(({name, number, of}) => [name, number, of])).toEqual([["My waltz, 1", 1, 2], ["My waltz, 2", 2, 2]]);

  const square = await pixels(first.picture!);
  expect([square.width, square.height]).toEqual([1654, 2339]);  // A4
  expect(square.dark(0, 2139, 200, 200)).toBeGreaterThan(39000);
  expect(square.dark(0, 0, 1654, 2130)).toBe(0);
  expect((await pixels(second.picture!)).dark(200, 200, 400, 150)).toBeGreaterThan(1000);  // in a font of this device
});

test("text whose font is neither in the PDF nor on this device is shown in another font", async () => {
  const asked: string[] = [], Original = FontFace;
  vi.stubGlobal("FontFace", class extends Original {
    constructor(name: string, source: string, more?: FontFaceDescriptors) {
      super(name, source.replace(/local\([^)]*\),?/g, ""), more);
      asked.push(source);
    }
  });
  const [{picture}] = await pagesOf(file(makePdf([{draw: "BT /F1 40 Tf 72 720 Td (Waltz) Tj ET"}])));
  expect(asked.join()).toContain("LiberationSans");  // which the app leaves out
  expect((await pixels(picture!)).dark(200, 200, 400, 150)).toBeGreaterThan(1000);
});

test("a page that can't be opened is told, and the pages after it are opened", async () => {
  const pages = await pagesOf(file(makePdf([{}, {lost: true}, {}])));
  expect(pages.map(({number, picture}) => [number, picture !== null])).toEqual([[1, true], [2, false], [3, true]]);
});

test("a huge page is limited to 4000 pixels", async () => {
  const [{name, picture}] = await pagesOf(file(makePdf([{size: [7000, 14173]}])));  // 5 metres high
  const {width, height} = await pixels(picture!);
  expect([name, width, height]).toEqual(["My waltz", 1976, 4000]);
});

test.each([
  ["locked", makePdf([{}], {locked: true})],
  ["damaged", "%PDF-1.4\nnothing else"],
  ["damaged", makePdf([])],  // without any page
] as const)("a PDF that is %s says so", async (kind, content) => {
  const error = await pagesOf(file(content)).catch(error => error);
  expect(error).toBeInstanceOf(PdfError);
  expect(error.kind).toBe(kind);
  expect(error.message).not.toContain("waltz");  // it may end up in the console
});

test("whoever stops asking for pages gets no more work done, and PDF.js is put away", async () => {
  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, "toBlob"), terminate = vi.spyOn(Worker.prototype, "terminate");
  for await (const {number} of pdfPages(file(makePdf([{}, {}, {}])))) if (number === 1) break;
  expect(toBlob).toHaveBeenCalledOnce();
  expect(terminate).toHaveBeenCalledOnce();
  vi.restoreAllMocks();
});

test("a PDF is known by its type or its name", () => {
  expect([new File([], "a", {type: "application/pdf"}), new File([], "A.PDF"), new File([], "pdf.jpg", {type: "image/jpeg"})].map(isPdf))
    .toEqual([true, true, false]);
});
