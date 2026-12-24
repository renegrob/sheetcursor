// Takes out of a picture what the camera or phone noted in it, such as the place, and leaves the picture itself alone.

type Bytes = Uint8Array<ArrayBuffer>;

/**
 * The parts of the same JPEG, PNG or WebP without its metadata: only what is needed to show it stays, with the colour profile
 * and how the camera was held. What phones add behind the picture, such as a second one or a film, goes too, as it has
 * metadata of its own. Null for any other kind of picture, and for what can't be parsed.
 */
export function withoutMetadata(picture: Bytes): Bytes[] | null {
  if (startsWith(picture, "\xff\xd8")) return jpegParts(picture);
  if (startsWith(picture, "\x89PNG\r\n\x1a\n")) return pngParts(picture);
  if (startsWith(picture, "RIFF") && startsWith(picture.subarray(8), "WEBP")) return webpParts(picture);
  return null;
}

const startsWith = (bytes: Uint8Array, text: string) => [...text].every((letter, i) => bytes[i] === letter.charCodeAt(0));

// JPEG: segments that start with 0xff and a marker.

const END = 0xd9, SCAN = 0xda, EXIF = 0xe1;
const isRestart = (marker: number) => marker >= 0xd0 && marker <= 0xd7;

function jpegParts(jpeg: Bytes): Bytes[] | null {
  const parts = [jpeg.subarray(0, 2)];
  let noted = false;
  for (let at = 2; at < jpeg.length;) {
    const marker = jpeg[at + 1];
    // Like a decoder, this skips stray bytes, and 0xff that only fills a gap.
    if (jpeg[at] !== 0xff || marker === 0xff || marker === 0 || marker === 1 || isRestart(marker)) {
      at++;
      continue;
    }
    if (marker === END) {
      parts.push(jpeg.subarray(at, at + 2));
      break;
    }
    let end = at + 2 + (jpeg[at + 2] << 8 | jpeg[at + 3]);
    if (!(end >= at + 4 && end <= jpeg.length)) return null;
    const content = jpeg.subarray(at + 4, end);
    if (marker === SCAN) end = endOfScan(jpeg, end);
    if (isNeeded(marker, content)) parts.push(jpeg.subarray(at, end));
    if (marker === EXIF && !noted && startsWith(content, "Exif\0")) {  // the next byte should be 0 too, but browsers don't mind
      const note = orientationNote(content.subarray(6));
      if (note) parts.push(Uint8Array.from([0xff, EXIF, 0, 8 + note.length, ...new TextEncoder().encode("Exif\0\0"), ...note]));
      noted = true;
    }
    at = end;
  }
  return parts;
}

/** The picture's data have no length. In them, 0xff is followed by 0 or by the marker of a restart, maybe after more 0xff. */
function endOfScan(jpeg: Bytes, from: number): number {
  for (let at = from; at < jpeg.length; at++) {
    if (jpeg[at] !== 0xff) continue;
    const start = at;
    while (jpeg[at + 1] === 0xff) at++;
    if (at + 1 < jpeg.length && jpeg[at + 1] !== 0 && !isRestart(jpeg[at + 1])) return start;
  }
  return jpeg.length;
}

/** Apps and cameras write into the segments 0xe0 to 0xef, and comments into 0xfe. */
function isNeeded(marker: number, content: Uint8Array): boolean {
  if (marker === 0xe0) return startsWith(content, "JFIF\0");
  if (marker === 0xe2) return startsWith(content, "ICC_PROFILE\0");
  if (marker === 0xee) return startsWith(content, "Adobe");  // how its colours are coded
  return !(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe;
}

// PNG and WebP: chunks with a length and a name of four letters. If the end of the file is missing, the last one is shorter.

const PNG_NEEDS = ["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "cICP", "sBIT", "acTL", "fcTL", "fdAT"];
const WEBP_NEEDS = ["VP8 ", "VP8L", "VP8X", "ALPH", "ICCP", "ANIM", "ANMF"];

function pngParts(png: Bytes): Bytes[] | null {
  const view = new DataView(png.buffer, png.byteOffset, png.length), parts = [png.subarray(0, 8)];
  let name = "", cut = false, noted = false;
  for (let at = 8; at + 8 <= png.length && name !== "IEND";) {
    name = nameAt(png, at + 4);
    if (!/^[A-Za-z]{4}$/.test(name)) return null;
    const end = at + 12 + view.getUint32(at);
    if (PNG_NEEDS.includes(name)) {
      parts.push(png.subarray(at, end));
      cut = end > png.length;
    }
    if (name === "eXIf" && !noted) {  // a browser heeds only the first that is undamaged
      noted = end <= png.length && view.getInt32(end - 4) === crcOf(png.subarray(at + 4, end - 4));
      const note = noted && orientationNote(png.subarray(at + 8, end - 4));
      if (note) parts.push(pngChunk(name, note));
    }
    at = end;
  }
  if (name !== "IEND" && !cut) parts.push(pngChunk("IEND", new Uint8Array()));  // the file ends within metadata that are gone now
  return parts;
}

function pngChunk(name: string, content: Bytes): Bytes {
  const chunk = new Uint8Array(content.length + 12), view = new DataView(chunk.buffer);
  view.setUint32(0, content.length);
  chunk.set(new TextEncoder().encode(name), 4);
  chunk.set(content, 8);
  view.setInt32(chunk.length - 4, crcOf(chunk.subarray(4, -4)));
  return chunk;
}

/** CRC-32 of a chunk's name and content. */
function crcOf(bytes: Uint8Array): number {
  let sum = -1;
  for (const byte of bytes) {
    sum ^= byte;
    for (let i = 0; i < 8; i++) sum = sum >>> 1 ^ (sum & 1 ? 0xedb88320 : 0);
  }
  return ~sum;
}

function webpParts(webp: Bytes): Bytes[] | null {
  const view = new DataView(webp.buffer, webp.byteOffset, webp.length), head = webp.slice(0, 12), parts = [head];
  const all = 8 + view.getUint32(4, true);
  let features: Bytes | undefined, noted = false, dropped = webp.length > all;
  for (let at = 12; at + 8 <= Math.min(webp.length, all);) {
    const name = nameAt(webp, at), size = view.getUint32(at + 4, true), end = at + 8 + size + size % 2;
    if (!/^[ -~]{4}$/.test(name)) return null;
    const chunk = webp.slice(at, end), note = name === "EXIF" && orientationNote(chunk.subarray(startsWith(chunk.subarray(8), "Exif\0") ? 14 : 8));
    if (name === "VP8X") features = chunk;
    if (WEBP_NEEDS.includes(name)) parts.push(chunk);
    else dropped = true;
    if (note) parts.push(Uint8Array.from([...webp.subarray(at, at + 4), note.length, 0, 0, 0, ...note]));
    noted ||= !!note;
    at = end;
  }
  if (!dropped) return [webp];
  if (features) features[8] = features[8] & ~0x0c | (noted ? 0x08 : 0);  // tells whether there is EXIF, 8, and XMP, 4
  new DataView(head.buffer).setUint32(4, parts.reduce((sum, part) => sum + part.length, -8), true);
  return parts;
}

const nameAt = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

// EXIF, which all three can have: fields as in a TIFF file.

const ORIENTATION = 0x0112;  // the field that tells how the camera was held: from 1, upright, to 8
const SHORT = 3;  // its type

/** The same with that field alone, or null if the picture is upright anyway. */
function orientationNote(tiff: Uint8Array): Bytes | null {
  const orientation = orientationIn(tiff);
  if (orientation < 2 || orientation > 8) return null;
  return Uint8Array.from([...new TextEncoder().encode("MM"), 0, 42, 0, 0, 0, 8,
    0, 1, ORIENTATION >> 8, ORIENTATION & 255, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]);
}

/** Like a browser, this ignores a note that is not quite as it should be. */
function orientationIn(tiff: Uint8Array): number {
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength), little = startsWith(tiff, "II");
  if (!little && !startsWith(tiff, "MM")) return 1;
  try {
    if (view.getUint16(2, little) !== 42) return 1;
    const fields = view.getUint32(4, little);
    for (let i = 0; i < view.getUint16(fields, little); i++) {
      const field = fields + 2 + 12 * i;
      if (view.getUint16(field, little) === ORIENTATION && view.getUint16(field + 2, little) === SHORT && view.getUint32(field + 4, little) === 1) return view.getUint16(field + 8, little);
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;  // it is cut off
  }
  return 1;
}
