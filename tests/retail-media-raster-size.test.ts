/**
 * Raster header inspection and thumbnail fallbacks for retail photos
 * (server/services/retail/retailMediaResponse.ts). The header parser must
 * read the declared size of PNG, JPEG and WebP photos without decoding them
 * and give up on anything truncated, malformed or unsupported; thumbnails
 * fall back to the original when shrinking would not help or the native
 * queue is full.
 */
import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { rasterSize, retailMediaThumbnail } from "../server/services/retail/retailMediaResponse";

/** A JPEG made of the given segments: [marker, payload] after SOI. */
function jpeg(...segments: Array<[number, number[]]>): Buffer {
  const parts = [0xff, 0xd8];
  for (const [marker, payload] of segments) {
    const length = payload.length + 2;
    parts.push(0xff, marker, length >> 8, length & 0xff, ...payload);
  }
  return Buffer.from(parts);
}
/** SOF payload: precision, height, width, components. */
const sof = (width: number, height: number) => [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 3];

function webp(chunk: string, fill: (bytes: Buffer) => void): Buffer {
  const bytes = Buffer.alloc(30);
  bytes.write("RIFF", 0, "ascii");
  bytes.write("WEBP", 8, "ascii");
  bytes.write(chunk, 12, "ascii");
  fill(bytes);
  return bytes;
}

function noisyCanvas(width: number, height: number) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  let seed = 7;
  for (let x = 0; x < width; x += 4) {
    for (let y = 0; y < height; y += 4) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      ctx.fillStyle = `#${(seed % 0xffffff).toString(16).padStart(6, "0")}`;
      ctx.fillRect(x, y, 4, 4);
    }
  }
  return canvas;
}

describe("rasterSize for JPEG", () => {
  it("reads the frame size after skipping application segments and fill bytes", () => {
    expect(rasterSize(jpeg([0xe0, [74, 70, 73, 70, 0, 1, 1]]), "image/jpeg")).toBeUndefined();
    expect(rasterSize(jpeg([0xe0, [74, 70, 73, 70, 0]], [0xc0, sof(640, 480)]), "image/jpeg")).toEqual([640, 480]);
    expect(rasterSize(jpeg([0xc2, sof(10, 20)]), "image/jpeg")).toEqual([10, 20]);
    const padded = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), jpeg([0xc1, sof(33, 44)]).subarray(2)]);
    expect(rasterSize(padded, "image/jpeg")).toEqual([33, 44]);
  });

  it("stops at scan data, end of image or a stuffed zero marker", () => {
    for (const marker of [0xda, 0xd9, 0x00]) {
      expect(rasterSize(jpeg([marker, [1, 2, 3]], [0xc0, sof(5, 5)]), "image/jpeg")).toBeUndefined();
    }
  });

  it("refuses truncated or inconsistent segment lengths", () => {
    expect(rasterSize(Buffer.from([0xff, 0xd8, 0xff, 0xff, 0xff, 0xff]), "image/jpeg")).toBeUndefined();
    expect(rasterSize(Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x01, 0x00]), "image/jpeg")).toBeUndefined();
    expect(rasterSize(Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x40, 0x00]), "image/jpeg")).toBeUndefined();
    expect(rasterSize(jpeg([0xc0, [8, 0, 1]]), "image/jpeg")).toBeUndefined();
    expect(rasterSize(Buffer.from([0xff, 0xd8, 0x00, 0x00, 0x00]), "image/jpeg")).toBeUndefined();
  });

  it("refuses data that is not a JPEG or too short", () => {
    expect(rasterSize(Buffer.from([0x00, 0x00, 0xff, 0xc0]), "image/jpeg")).toBeUndefined();
    expect(rasterSize(Buffer.from([0xff, 0xd8]), "image/jpeg")).toBeUndefined();
  });
});

describe("rasterSize for WebP", () => {
  it("reads extended, lossless and lossy headers", () => {
    const extended = webp("VP8X", (bytes) => {
      bytes.writeUIntLE(799, 24, 3);
      bytes.writeUIntLE(599, 27, 3);
    });
    expect(rasterSize(extended, "image/webp")).toEqual([800, 600]);
    const lossless = webp("VP8L", (bytes) => {
      bytes[20] = 0x2f;
      bytes.writeUInt32LE(99 | (49 << 14), 21);
    });
    expect(rasterSize(lossless, "image/webp")).toEqual([100, 50]);
    const lossy = webp("VP8 ", (bytes) => {
      bytes[23] = 0x9d;
      bytes[24] = 0x01;
      bytes[25] = 0x2a;
      bytes.writeUInt16LE(321, 26);
      bytes.writeUInt16LE(123, 28);
    });
    expect(rasterSize(lossy, "image/webp")).toEqual([321, 123]);
  });

  it("refuses animated, unsigned, unknown or truncated WebP data", () => {
    expect(
      rasterSize(
        webp("VP8X", (bytes) => (bytes[20] = 0x02)),
        "image/webp"
      )
    ).toBeUndefined();
    expect(
      rasterSize(
        webp("VP8L", (bytes) => (bytes[20] = 0x00)),
        "image/webp"
      )
    ).toBeUndefined();
    for (const position of [23, 24, 25]) {
      const lossy = webp("VP8 ", (bytes) => {
        bytes[23] = 0x9d;
        bytes[24] = 0x01;
        bytes[25] = 0x2a;
        bytes[position] = 0;
      });
      expect(rasterSize(lossy, "image/webp")).toBeUndefined();
    }
    expect(
      rasterSize(
        webp("ALPH", () => undefined),
        "image/webp"
      )
    ).toBeUndefined();
    const notWebp = webp("VP8X", (bytes) => bytes.write("WAVE", 8, "ascii"));
    expect(rasterSize(notWebp, "image/webp")).toBeUndefined();
    const notRiff = webp("VP8X", (bytes) => bytes.write("RIFX", 0, "ascii"));
    expect(rasterSize(notRiff, "image/webp")).toBeUndefined();
    expect(rasterSize(Buffer.alloc(10), "image/webp")).toBeUndefined();
  });

  it("refuses a PNG without its signature or IHDR header", () => {
    const png = createCanvas(4, 4).toBuffer("image/png");
    expect(rasterSize(png, "image/png")).toEqual([4, 4]);
    const badLength = Buffer.from(png);
    badLength.writeUInt32BE(12, 8);
    expect(rasterSize(badLength, "image/png")).toBeUndefined();
    const badChunk = Buffer.from(png);
    badChunk.write("IDAT", 12, "ascii");
    expect(rasterSize(badChunk, "image/png")).toBeUndefined();
    const badSignature = Buffer.from(png);
    badSignature[0] = 0;
    expect(rasterSize(badSignature, "image/png")).toBeUndefined();
    expect(rasterSize(png.subarray(0, 20), "image/png")).toBeUndefined();
  });
});

describe("retailMediaThumbnail fallbacks", () => {
  it("keeps an input over 10 MB untouched", async () => {
    const huge = Buffer.alloc(10 * 1024 * 1024 + 1);
    const result = await retailMediaThumbnail(huge, "image/png");
    expect(result).toEqual({ bytes: huge, type: "image/png", cacheable: true });
  });

  it("keeps a heavily compressed JPEG when the thumbnail would be larger", async () => {
    const original = await noisyCanvas(400, 400).encode("jpeg", 1);
    expect(rasterSize(original, "image/jpeg")).toEqual([400, 400]);
    const result = await retailMediaThumbnail(original, "image/jpeg");
    expect(result).toEqual({ bytes: original, type: "image/jpeg", cacheable: true });
  });

  it("serves the original without caching when the thumbnail queue is full", async () => {
    const original = createCanvas(400, 20).toBuffer("image/png");
    const results = await Promise.all(Array.from({ length: 70 }, () => retailMediaThumbnail(original, "image/png")));
    const overflow = results.filter((result) => !result.cacheable);
    expect(overflow.length).toBe(4);
    for (const result of overflow) expect(result.bytes).toBe(original);
    expect(results.filter((result) => result.cacheable)).toHaveLength(66);
  });
});
