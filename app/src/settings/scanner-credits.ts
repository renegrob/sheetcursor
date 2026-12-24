// The work of others that the scanner consists of. It is downloaded apart from the app, and the licence texts come with it.
// Those named *-files.txt are what the files of a package say themselves. scripts/credits.test.ts compares this list with scanner/pins.json.
import {english} from "../text/english.ts";
import type {Credit, Part} from "./credits.ts";

const HOMR = "https://github.com/liebharc/homr", COMMIT = "36cd065c3bbd67c05e8592c4b124f775b5bf9ae9";
const OWN_SOURCES = "https://github.com/renegrob/sheetcursor/releases/download/sources-step-0";
const RECIPES = "https://github.com/pyodide/pyodide-recipes/tree/314-20260911/packages";

/** These two in exactly the words that homr asks for. */
export const HOMR_NOTICE = `Uses homr (${HOMR}), licensed under AGPL-3.0`;
export const WEIGHTS_NOTICE = `homr model weights by the homr contributors, ${HOMR}, licensed under CC BY-SA 4.0`;

const LIBJPEG: Part = {name: "libjpeg 9f", licence: "IJG", files: ["libjpeg.txt"]};
const LIBTIFF: Part = {name: "libtiff 4.4.0", licence: "libtiff", files: ["libtiff.txt"]};
const LIBWEBP: Part = {name: "libwebp 1.2.2", licence: "BSD-3-Clause", files: ["libwebp.txt"]};
const ZLIB: Part = {name: "zlib 1.3.1", licence: "Zlib", files: ["zlib.txt"]};
const JPEG_NOTICE = "This software is based in part on the work of the Independent JPEG Group.";

export const scannerParts: Credit[] = [
  {
    name: "homr", link: HOMR, licence: "AGPL-3.0", files: ["homr-LICENSE", "homr-LICENSE_EXCEPTION.md"],
    about: english("Reads the notes. Unmodified, at commit 36cd065."),
    notes: [HOMR_NOTICE, "With the homr app permission, an additional permission under section 7 of the AGPL."],
    sources: [{name: "homr, commit 36cd065", link: `${HOMR}/tree/${COMMIT}`}, {name: "homr_src.zip, as the app runs it", file: "homr_src.zip"}],
  },
  {
    name: "homr model weights", link: `${HOMR}/releases/tag/onnx_checkpoints`, licence: "CC BY-SA 4.0",
    files: ["homr-LICENSE_WEIGHTS.md", "cc-by-sa-4.0.txt", "homr-LICENSE_FAQ.md"],
    about: english("The models with which homr recognises the notes. We repackaged the decoder as a loop that also gives its second choice and how sure it is. Its weights are unchanged, and it has the same licence."),
    notes: [WEIGHTS_NOTICE],
    sources: [{name: "homr's notes on the training data and its licences", link: `${HOMR}/blob/${COMMIT}/LICENSE_FAQ.md#model-weights`}],
  },
  {
    name: "oemer", link: "https://github.com/BreezeWhite/oemer", licence: "MIT", files: ["oemer.txt"],
    about: english("homr's segmentation model is adapted from it."),
  },
  {
    name: "Polyphonic-TrOMR", link: "https://github.com/NetEase/Polyphonic-TrOMR", licence: "Apache-2.0", files: ["polyphonic-tromr.txt"],
    about: english("homr's symbol recognition is based on it."),
  },
  {
    name: "relieur", link: "https://github.com/papoteur-mga/relieur", licence: "Apache-2.0", files: ["relieur.txt"],
    about: english("A part of homr is based on it."),
  },
  {
    name: "Pyodide 314.0.8", link: "https://github.com/pyodide/pyodide/tree/314.0.8", licence: "MPL-2.0", files: ["pyodide.txt"],
    about: english("Runs Python in the browser."),
    contains: [
      {name: "libffi", licence: "MIT", files: ["libffi.txt"]},
      {name: "hiwire", licence: "MPL-2.0", files: ["hiwire.txt"]},
      ZLIB,
      {name: "bzip2 1.0.6", licence: "bzip2", files: ["bzip2.txt"]},
      {name: "SQLite 3.39.0", licence: english("Public domain"), files: ["sqlite.txt"]},
      {name: "liblzma (XZ Utils 5.2.2)", licence: english("Public domain"), files: ["xz.txt"]},
      {name: "Zstandard 1.5.7", licence: "BSD-3-Clause", files: ["zstd.txt"]},
      {name: "stackframe, error-stack-parser", licence: "MIT", files: ["stackframe.txt"]},
    ],
  },
  {
    name: "CPython 3.14", link: "https://github.com/python/cpython/tree/v3.14.2", licence: "PSF-2.0", files: ["cpython.txt"],
    about: english("Python itself with its standard library, inside Pyodide."),
    contains: [
      {name: "Expat 2.7.3", licence: "MIT", files: ["expat.txt"]},
      {name: "HACL*", licence: "MIT", files: ["hacl.txt"]},
      {name: "libmpdec", licence: "BSD-2-Clause", files: ["cpython-incorporated.txt"]},
      {name: "Other code that CPython incorporates", files: ["cpython-incorporated.txt", "python_stdlib-files.txt"]},
    ],
  },
  {
    name: "Emscripten 5.0.3", link: "https://github.com/emscripten-core/emscripten/tree/5.0.3", licence: "MIT or NCSA", files: ["emscripten.txt"],
    about: english("The runtime code of the scanner's WebAssembly programs."),
    contains: [
      {name: "musl", licence: "MIT", files: ["musl.txt"]},
      {name: "libc++", licence: "Apache-2.0 WITH LLVM-exception", files: ["libcxx.txt"]},
      {name: "libc++abi", licence: "Apache-2.0 WITH LLVM-exception", files: ["libcxxabi.txt"]},
      {name: "libunwind", licence: "Apache-2.0 WITH LLVM-exception", files: ["libunwind.txt"]},
      {name: "compiler-rt", licence: "Apache-2.0 WITH LLVM-exception", files: ["compiler-rt.txt"]},
      {name: "MiniLZ4", licence: "MIT", files: ["mini-lz4.txt"]},
      {name: "dlmalloc", licence: english("Public domain")},
    ],
  },
  {
    name: "NumPy 2.4.6", link: "https://github.com/numpy/numpy/tree/v2.4.6", licence: "BSD-3-Clause, BSD-2-Clause, 0BSD, MIT, Zlib, CC0-1.0", files: ["numpy.txt", "numpy-files.txt"],
    about: english("A Python package that homr needs."),
  },
  {
    name: "OpenCV 4.11.0", link: "https://github.com/opencv/opencv-python", licence: "Apache-2.0, MIT", files: ["opencv_python.txt"],
    about: english("A Python package that homr needs."),
    notes: [JPEG_NOTICE, "OpenCV is under Apache-2.0, its Python package under MIT. OpenCV's own third-party file also covers upstream's desktop wheels, so it names libraries that are not in this build."],
    contains: [
      {name: "Detectors of faces, eyes and people (cv2/data)", licence: "BSD-3-Clause", files: ["opencv_python-files.txt"]},
      LIBJPEG,
      {name: "libpng 1.6.55", licence: "libpng", files: ["libpng.txt"]},
      LIBTIFF, LIBWEBP, ZLIB,
      {name: "Protocol Buffers", licence: "BSD-3-Clause", files: ["protobuf.txt"]},
      {name: "FlatBuffers", licence: "Apache-2.0", files: ["flatbuffers.txt"]},
      {name: "ADE 0.1.2e", licence: "Apache-2.0", files: ["ade.txt"]},
      {name: "SoftFloat 3c", licence: "BSD-3-Clause", files: ["softfloat.txt"]},
    ],
  },
  {
    name: "FFmpeg 4.4.1", link: "https://github.com/FFmpeg/FFmpeg/tree/n4.4.1", licence: "LGPL-2.1-or-later", files: ["ffmpeg-LGPL.txt", "ffmpeg-LICENSE.txt"],
    about: english("Part of OpenCV."),
    notes: [
      "FFmpeg 4.4.1 is statically linked into OpenCV's cv2 module in the OpenCV package this app ships. Copyright (c) the FFmpeg developers. It is covered by the GNU Lesser General Public License, version 2.1 or later.",
      "You may modify FFmpeg and relink cv2 with your version. For that you need the files below, which you can download from us or from the original projects, and Emscripten 5.0.3.",
    ],
    sources: [
      {name: "FFmpeg-n4.4.1.tar.gz, the source code of FFmpeg", link: `${OWN_SOURCES}/FFmpeg-n4.4.1.tar.gz`},
      {name: "opencv-python-4.11.0.86.tar.gz, the source code of the cv2 module, OpenCV included", link: `${OWN_SOURCES}/opencv-python-4.11.0.86.tar.gz`},
      {name: "pyodide-recipes-314-20260911-cv2.tar.gz, the build instructions and patches from Pyodide for FFmpeg, cv2, libwebp and libtiff",
        link: `${OWN_SOURCES}/pyodide-recipes-314-20260911-cv2.tar.gz`},
      {name: "SHA256SUMS, the checksums of these three files", link: `${OWN_SOURCES}/SHA256SUMS`},
      {name: "Emscripten 5.0.3", link: "https://github.com/emscripten-core/emscripten/tree/5.0.3"},
      {name: "Original: FFmpeg n4.4.1", link: "https://github.com/FFmpeg/FFmpeg/tree/n4.4.1"},
      {name: "Original: opencv-python 4.11.0.86",
        link: "https://files.pythonhosted.org/packages/17/06/68c27a523103dad5837dc5b87e71285280c4f098c60e4fe8a8db6486ab09/opencv-python-4.11.0.86.tar.gz"},
      ...["libffmpeg", "opencv-python", "libwebp", "libtiff"].map(name => ({name: `Original: pyodide-recipes 314-20260911, ${name}`, link: `${RECIPES}/${name}`})),
    ],
  },
  {
    name: "Pillow 12.2.0", link: "https://github.com/python-pillow/Pillow/tree/12.2.0", licence: "MIT-CMU, Apache-2.0", files: ["pillow.txt", "pillow-files.txt"],
    about: english("A Python package that homr needs."),
    notes: [JPEG_NOTICE, "Portions of this software are copyright © 2024 The FreeType Project (www.freetype.org). All rights reserved.",
      "Only the reader of icon files is under Apache-2.0. relieur, above, has the text of that licence."],
    contains: [LIBJPEG, {name: "FreeType 2.13.3", licence: "FTL", files: ["freetype-FTL.txt", "freetype.txt"]}, LIBTIFF, LIBWEBP, ZLIB],
  },
  {
    name: "typing_extensions 4.15.0", link: "https://github.com/python/typing_extensions/tree/4.15.0", licence: "PSF-2.0", files: ["typing_extensions.txt"],
    about: english("A Python package that homr needs."),
  },
  {
    name: "ONNX Runtime Web 1.31.1", link: "https://github.com/microsoft/onnxruntime/tree/v1.31.1", licence: "MIT",
    files: ["onnxruntime.txt", "onnxruntime-third-party.txt"],
    about: english("Runs the models."),
    notes: ["The second text covers the libraries built into it."],
  },
];
