import {expect, test} from "vitest";
import {withoutMetadata} from "./metadata.ts";
import {openPicture} from "./picture.ts";

const text = (value: string) => [...new TextEncoder().encode(value)];
const segment = (marker: number, content: number[]) => [0xff, marker, (content.length + 2) >> 8, (content.length + 2) & 255, ...content];
const SECRETS = ["GPS 47.05 8.31", "xmp Luzern", "iptc Luzern", "comment Luzern", "maker Luzern", "GPS of the second picture"];

/** What a camera notes: how it was held, and where. */
function exif(orientation: number, little = false, place = SECRETS[0]) {
  const number = (value: number, size: number) => {
    const bytes = Array.from({length: size}, (_, i) => (value >> (8 * i)) & 255);
    return little ? bytes : bytes.reverse();
  };
  const field = (tag: number, type: number, count: number, value: number[]) => [...number(tag, 2), ...number(type, 2), ...number(count, 4), ...value];
  const tiff = [...text(little ? "II" : "MM"), ...number(42, 2), ...number(8, 4), ...number(2, 2),
    ...field(0x0112, 3, 1, [...number(orientation, 2), 0, 0]), ...field(0x8825, 4, 1, number(38, 4)), ...number(0, 4),
    ...number(1, 2), ...field(0x001b, 7, place.length, number(56, 4)), ...number(0, 4), ...text(place)];
  return segment(0xe1, [...text("Exif\0\0"), ...tiff]);
}

/** A sheet of coloured squares, wider than high. */
async function plain(type = "image/jpeg"): Promise<Uint8Array<ArrayBuffer>> {
  const canvas = new OffscreenCanvas(90, 60), context = canvas.getContext("2d")!;
  for (let i = 0; i < 54; i++) {
    context.fillStyle = `hsl(${i * 47} 80% ${20 + i}%)`;
    context.fillRect(10 * (i % 9), 10 * Math.floor(i / 9), 10, 10);
  }
  return new Uint8Array(await (await canvas.convertToBlob({type, quality: 0.9})).arrayBuffer());
}
const PROFILE = segment(0xe2, text("ICC_PROFILE\0\x01\x01the colours"));

async function photo(orientation: number, little = false) {
  const jpeg = await plain();
  return Uint8Array.from([...jpeg.slice(0, 2), ...exif(orientation, little), ...segment(0xe1, text(`http://ns.adobe.com/xap/1.0/\0${SECRETS[1]}`)),
    ...PROFILE, ...segment(0xed, text(`Photoshop 3.0\0${SECRETS[2]}`)), ...segment(0xfe, text(SECRETS[3])), ...segment(0xe5, text(SECRETS[4])),
    ...jpeg.slice(2), ...jpeg.slice(0, 2), ...exif(1, false, SECRETS[5]), ...jpeg.slice(2)]);  // phones add a second picture
}

async function pixels(picture: Blob, options?: ImageBitmapOptions) {
  const bitmap = await createImageBitmap(picture, options), {width, height} = bitmap;
  const context = new OffscreenCanvas(width, height).getContext("2d")!;
  context.drawImage(bitmap, 0, 0);
  return {width, height, data: context.getImageData(0, 0, width, height).data};
}
const readable = async (picture: Blob) => new TextDecoder("latin1").decode(await picture.arrayBuffer());

test.each([["big-endian", false], ["little-endian", true]])("a photo loses what the camera noted, but not a pixel, its colours or how it was held: %s", async (_, little) => {
  const original = new Blob([await photo(6, little)], {type: "image/jpeg"}), {picture} = await openPicture("photo", original);
  const before = await readable(original), after = await readable(picture);
  for (const secret of SECRETS) expect([secret, before.includes(secret), after.includes(secret)]).toEqual([secret, true, false]);
  expect(after).not.toContain("\x88\x25");  // the pointer to the place
  expect(after).toContain("ICC_PROFILE\0\x01\x01the colours");
  expect(picture.type).toBe("image/jpeg");
  const upright = await pixels(picture);
  expect([upright.width, upright.height]).toEqual([60, 90]);
  expect(upright).toEqual(await pixels(original));
});

test("a photo is as upright as before if its note starts in an unusual way, or stray bytes stand before it", async () => {
  const usual = await photo(6), unusual = usual.slice(), at = 2 + 4 + 5;  // after "Exif" and a zero
  unusual[at] = 0xff;
  const stray = Uint8Array.from([...usual.slice(0, 2), ...segment(0xfe, []), 0, 7, 0xff, 0, ...usual.slice(2)]);
  for (const bytes of [unusual, stray]) {
    const original = new Blob([bytes]), {picture} = await openPicture("photo", original), after = await readable(picture);
    expect(SECRETS.filter(secret => after.includes(secret))).toEqual([]);
    const shown = await pixels(picture);
    expect(shown.width).toBe(60);
    expect(shown).toEqual(await pixels(original));
  }
});

const crc = (bytes: number[]) => {
  let sum = -1;
  for (const byte of bytes) {
    sum ^= byte;
    for (let i = 0; i < 8; i++) sum = sum >>> 1 ^ (sum & 1 ? 0xedb88320 : 0);
  }
  return ~sum;
};
const four = (value: number) => [24, 16, 8, 0].map(shift => value >>> shift & 255);
const pngChunk = (type: string, content: number[]) => [...four(content.length), ...text(type), ...content, ...four(crc([...text(type), ...content]))];
const webpChunk = (type: string, content: number[]) =>
  [...text(type), ...four(content.length).reverse(), ...content, ...(content.length % 2 ? [0] : [])];
const tiff = (orientation: number) => exif(orientation).slice(10);

async function png(orientation: number) {
  const plainPng = await plain("image/png"), header = 8 + 25;
  return Uint8Array.from([...plainPng.slice(0, header), ...pngChunk("eXIf", tiff(orientation)), ...pngChunk("tEXt", text(`Place\0${SECRETS[1]}`)),
    ...pngChunk("iTXt", text(`XML:com.adobe.xmp\0\0\0\0\0${SECRETS[2]}`)), ...pngChunk("tIME", text(SECRETS[3])), ...pngChunk("gAMA", four(45455)),
    ...plainPng.slice(header), ...text(SECRETS[4])]);
}
async function webp(orientation: number) {
  const image = [...(await plain("image/webp")).slice(12)], at = String.fromCharCode(...image).indexOf("VP8 ");
  const chunks = [...webpChunk("VP8X", [0x0c, 0, 0, 0, 89, 0, 0, 59, 0, 0]), ...image.slice(at), ...webpChunk("EXIF", tiff(orientation)),
    ...webpChunk("XMP ", text(SECRETS[1])), ...webpChunk("NOTE", text(SECRETS[2]))];
  return Uint8Array.from([...text("RIFF"), ...four(chunks.length + 4).reverse(), ...text("WEBP"), ...chunks, ...text(SECRETS[3])]);
}

test.each([["PNG", png], ["WebP", webp]])("a %s loses its metadata too, and looks as before", async (_, make) => {
  for (const orientation of [1, 6]) {
    const original = new Blob([await make(orientation)]), {picture} = await openPicture("photo", original), after = await readable(picture);
    expect(await readable(original)).toContain(SECRETS[0]);
    expect(SECRETS.filter(secret => after.includes(secret))).toEqual([]);
    expect(after.includes("MM\0*")).toBe(orientation === 6);  // how it was held, for browsers that heed it
    expect(await pixels(picture)).toEqual(await pixels(original));
  }
});

test("a PNG that ends within its metadata can still be opened without them", async () => {
  const whole = await plain("image/png");
  const original = new Blob([Uint8Array.from([...whole.slice(0, -12), ...pngChunk("tEXt", text(`Place\0${SECRETS[1]}`)).slice(0, -6)])]);
  const {picture} = await openPicture("photo", original);
  expect(await readable(picture)).not.toContain("Place");
  expect(await pixels(picture)).toEqual(await pixels(original));
});

test("a WebP with an unusual chunk loses its metadata like any other", async () => {
  const bytes = await webp(6), name = String.fromCharCode(...bytes).indexOf("NOTE");
  bytes.set(text("no.e"), name);
  const {picture} = await openPicture("photo", new Blob([bytes])), after = await readable(picture);
  expect([...SECRETS, "no.e"].filter(secret => after.includes(secret))).toEqual([]);
});

/** Each spoils the note that the camera was held on its side. The places count from the start of the TIFF data. */
const SPOILT: [string, (tiff: number[]) => void][] = [
  ["another magic number", tiff => { tiff[3] = 43; }],
  ["no byte order", tiff => { tiff[0] = tiff[1] = 0x58; }],
  ["another type", tiff => { tiff[13] = 4; }],
  ["two values", tiff => { tiff[17] = 2; }],
];
test.each(SPOILT)("a note about how the camera was held that a browser ignores turns nothing: %s", async (_, spoil) => {
  const note = exif(6), content = note.slice(10), jpeg = await plain(), whole = await plain("image/png");
  spoil(content);
  for (const bytes of [[...jpeg.slice(0, 2), ...note.slice(0, 10), ...content, ...jpeg.slice(2)],
    [...whole.slice(0, 33), ...pngChunk("eXIf", content), ...whole.slice(33)]]) {
    const original = new Blob([Uint8Array.from(bytes)]), {picture} = await openPicture("photo", original), shown = await pixels(picture);
    expect(shown.width).toBe(90);
    expect(shown).toEqual(await pixels(original));
  }
});

test("of a PNG's notes only the first undamaged one counts", async () => {
  const whole = await plain("image/png"), good = (orientation: number) => pngChunk("eXIf", tiff(orientation)), bad = good(6);
  bad[bad.length - 1] ^= 1;
  for (const [notes, width] of [[[...good(1), ...good(6)], 90], [[...good(6), ...good(1)], 60], [bad, 90], [[...bad, ...good(6)], 60]] as const) {
    const original = new Blob([Uint8Array.from([...whole.slice(0, 33), ...notes, ...whole.slice(33)])]);
    const {picture} = await openPicture("photo", original), shown = await pixels(picture);
    expect(shown.width).toBe(width);
    expect(shown).toEqual(await pixels(original));
  }
});

test("a photo that was held upright, or notes nonsense about it, gets no note", async () => {
  for (const orientation of [1, 9]) {
    const {picture} = await openPicture("photo", new Blob([await photo(orientation)]));
    expect(await readable(picture)).not.toContain("Exif");
    expect((await pixels(picture)).width).toBe(90);
  }
});

test("a picture without metadata keeps every byte, also if its end is missing", async () => {
  const all = await Promise.all(["image/jpeg", "image/png", "image/webp"].map(plain));
  for (const bytes of all.flatMap(picture => [picture, picture.slice(0, -300)])) {
    expect(new Uint8Array(await new Blob(withoutMetadata(bytes)!).arrayBuffer())).toEqual(bytes);
  }
});

/** One grey pixel, with a comment. */
const gif = [...text("GIF89a"), 1, 0, 1, 0, 0x80, 0, 0, 0x80, 0x80, 0x80, 0, 0, 0, 0x21, 0xfe, SECRETS[3].length, ...text(SECRETS[3]), 0,
  0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0, 0x3b];
test.each([["of another kind", async () => gif], ["that can't be parsed", async () => {
  const bytes = await webp(6), name = String.fromCharCode(...bytes).indexOf("NOTE");
  return bytes.fill(0, name, name + 4);
}]])("a picture %s is saved anew, without its metadata", async (_, make) => {
  const original = new Blob([Uint8Array.from(await make())]), {picture} = await openPicture("photo", original), after = await readable(picture);
  expect(await readable(original)).toContain("Luzern");
  expect([picture.type, SECRETS.filter(secret => after.includes(secret))]).toEqual(["image/jpeg", []]);
  const [shown, before] = [await pixels(picture), await pixels(original)];
  expect([shown.width, shown.height]).toEqual([before.width, before.height]);
  expect(Math.abs(shown.data[0] - before.data[0])).toBeLessThan(20);
});
