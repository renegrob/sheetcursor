// Other people's work inside PDF.js, which itself is credited as a library. scripts/pdfjs-files.ts stops a build in which it
// contains something new.
import apache from "pdfjs-dist/LICENSE?raw";
import cmaps from "pdfjs-dist/cmaps/LICENSE?raw";
import icc from "pdfjs-dist/iccs/LICENSE?raw";
import foxit from "pdfjs-dist/standard_fonts/LICENSE_FOXIT?raw";
import jbig2 from "pdfjs-dist/wasm/LICENSE_JBIG2?raw";
import openjpeg from "pdfjs-dist/wasm/LICENSE_OPENJPEG?raw";
import jbig2Wrapper from "pdfjs-dist/wasm/LICENSE_PDFJS_JBIG2?raw";
import openjpegWrapper from "pdfjs-dist/wasm/LICENSE_PDFJS_OPENJPEG?raw";
import qcmsWrapper from "pdfjs-dist/wasm/LICENSE_PDFJS_QCMS?raw";
import qcms from "pdfjs-dist/wasm/LICENSE_QCMS?raw";
import {english} from "../text/english.ts";
import type {Credit} from "./credits.ts";
import brotli from "./licences/brotli.txt?raw";
import corejs from "./licences/core-js.txt?raw";
import emscripten from "./licences/emscripten.txt?raw";
import libcxx from "./licences/libcxx.txt?raw";
import musl from "./licences/musl.txt?raw";
import webpack from "./licences/webpack.txt?raw";

const all = (...texts: string[]) => texts.join("\n\n----------\n\n");

export const pdfjsParts: Credit[] = [
  {
    name: "core-js", link: "https://github.com/zloirock/core-js", licence: "MIT", text: corejs,
    about: english("Part of PDF.js: adds what older browsers lack."),
  },
  {
    name: "webpack", link: "https://github.com/webpack/webpack", licence: "MIT", text: webpack,
    about: english("Part of PDF.js: a few lines that hold its files together."),
  },
  {
    name: "PDFium", link: "https://pdfium.googlesource.com/pdfium/", licence: "BSD-3-Clause, Apache-2.0", text: all(jbig2, jbig2Wrapper),
    about: english("Part of PDF.js: opens JBIG2 pictures in a PDF."),
  },
  {
    name: "OpenJPEG", link: "https://github.com/uclouvain/openjpeg", licence: "BSD-2-Clause", text: all(openjpeg, openjpegWrapper),
    about: english("Part of PDF.js: opens JPEG 2000 pictures in a PDF."),
  },
  {
    name: "qcms", link: "https://github.com/FirefoxGraphics/qcms", licence: "MIT", text: all(qcms, qcmsWrapper),
    about: english("Part of PDF.js: converts colours."),
  },
  {
    name: "Brotli", link: "https://github.com/google/brotli", licence: "MIT", text: brotli,
    about: english("Part of PDF.js: unpacks compressed data."),
  },
  {
    name: "Xpdf", link: "https://github.com/mozilla/pdf.js/blob/v6.5.438/src/core/flate_stream.js", licence: "Apache-2.0", text: all("Copyright 1996-2003 Glyph & Cog, LLC", apache),
    about: english("Part of PDF.js: unpacks compressed data."),
  },
  {
    name: "MurmurHash3", link: "https://github.com/aappleby/smhasher", licence: "Apache-2.0", text: all("Copyright 2014 Opera Software ASA", apache),
    about: english("Part of PDF.js: recognises data that it has seen before."),
  },
  {
    name: "Emscripten, musl, libc++", link: "https://github.com/emscripten-core/emscripten",
    licence: "MIT, Apache-2.0 WITH LLVM-exception", text: all(emscripten, musl, libcxx),
    about: english("Part of PDF.js: the runtime code of its picture decoders."),
  },
  {
    name: "Rust, wasm-bindgen, dlmalloc", link: "https://github.com/rust-lang/rust", licence: "Apache-2.0", text: apache,
    about: english("Part of PDF.js: the runtime code of its colour conversion."),
  },
  {
    name: "Foxit fonts", link: "https://pdfium.googlesource.com/pdfium/", licence: "BSD-3-Clause", text: foxit,
    about: english("Part of PDF.js: for PDFs that don't contain their fonts."),
  },
  {
    name: "Adobe CMap Resources", link: "https://github.com/adobe-type-tools/cmap-resources", licence: "BSD-3-Clause", text: cmaps,
    about: english("Part of PDF.js: for Chinese, Japanese and Korean text."),
  },
  {
    name: "Compact ICC Profiles", link: "https://github.com/saucecontrol/Compact-ICC-Profiles", licence: "CC0 1.0", text: icc,
    about: english("Part of PDF.js: a colour profile for printed colours."),
  },
];
