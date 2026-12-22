import { describe, expect, it } from "vitest";
import {
  rasterSize,
  retailMediaEtag,
  retailMediaNotModified,
  retailMediaThumbnail,
} from "../server/services/retail/retailMediaResponse";

const base = { userId: 4, companyId: 7, fileId: 9, fileType: "image/png", fileData: "abc", thumbnail: false };

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(bytes, 0);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12, "ascii");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

function jpeg(segments: Array<[number, Buffer]>): Buffer {
  const parts: Buffer[] = [Buffer.from([0xff, 0xd8])];
  for (const [marker, payload] of segments) {
    const head = Buffer.alloc(4);
    head[0] = 0xff;
    head[1] = marker;
    head.writeUInt16BE(payload.length + 2, 2);
    parts.push(head, payload);
  }
  return Buffer.from(Buffer.concat(parts));
}

function sof(width: number, height: number): Buffer {
  const payload = Buffer.alloc(6);
  payload[0] = 8;
  payload.writeUInt16BE(height, 1);
  payload.writeUInt16BE(width, 3);
  return payload;
}

function webp(chunk: string, fill: (bytes: Buffer) => void): Buffer {
  const bytes = Buffer.alloc(30);
  bytes.write("RIFF", 0, "ascii");
  bytes.write("WEBP", 8, "ascii");
  bytes.write(chunk, 12, "ascii");
  fill(bytes);
  return bytes;
}

describe("retail media validators", () => {
  it("binds the ETag to the user, company, file and representation", () => {
    const full = retailMediaEtag(base);
    expect(full).toMatch(/^W\/"retail-[0-9a-f]{64}"$/);
    expect(retailMediaEtag({ ...base, thumbnail: true })).not.toBe(full);
    expect(retailMediaEtag({ ...base, fileData: "abd" })).not.toBe(full);
    expect(retailMediaEtag({ ...base, companyId: 8 })).not.toBe(full);
  });

  it("answers If-None-Match for weak, strong, listed and wildcard validators only", () => {
    const etag = retailMediaEtag(base);
    expect(retailMediaNotModified(undefined, etag)).toBe(false);
    expect(retailMediaNotModified("", etag)).toBe(false);
    expect(retailMediaNotModified(etag, etag)).toBe(true);
    expect(retailMediaNotModified(etag.replace(/^W\//, ""), etag)).toBe(true);
    expect(retailMediaNotModified(`"other", ${etag}`, etag)).toBe(true);
    expect(retailMediaNotModified(" * ", etag)).toBe(true);
    expect(retailMediaNotModified('W/"other"', etag)).toBe(false);
  });
});

describe("rasterSize", () => {
  it("reads PNG dimensions only from a valid IHDR header", () => {
    expect(rasterSize(png(640, 480), "image/png")).toEqual([640, 480]);
    expect(rasterSize(png(640, 480).subarray(0, 20), "image/png")).toBeUndefined();
    const badSignature = png(10, 10);
    badSignature[0] = 0;
    expect(rasterSize(badSignature, "image/png")).toBeUndefined();
    const badChunk = png(10, 10);
    badChunk.write("IDAT", 12, "ascii");
    expect(rasterSize(badChunk, "image/png")).toBeUndefined();
    const badLength = png(10, 10);
    badLength.writeUInt32BE(12, 8);
    expect(rasterSize(badLength, "image/png")).toBeUndefined();
    expect(rasterSize(png(10, 10), "image/jpeg")).toBeUndefined();
  });

  it("walks JPEG segments to the first baseline or progressive frame", () => {
    expect(rasterSize(jpeg([[0xc0, sof(800, 600)]]), "image/jpeg")).toEqual([800, 600]);
    expect(
      rasterSize(
        jpeg([
          [0xe0, Buffer.alloc(14)],
          [0xc2, sof(30, 20)],
        ]),
        "image/jpeg"
      )
    ).toEqual([30, 20]);
    expect(rasterSize(jpeg([[0xc1, sof(5, 6)]]), "image/jpeg")).toEqual([5, 6]);
  });

  it("refuses JPEGs that end, start scanning or declare impossible segments first", () => {
    expect(rasterSize(Buffer.from([0xff, 0xd8]), "image/jpeg")).toBeUndefined();
    expect(rasterSize(Buffer.from([0x00, 0x00, 0x00, 0x00]), "image/jpeg")).toBeUndefined();
    expect(rasterSize(jpeg([[0xda, Buffer.alloc(4)]]), "image/jpeg")).toBeUndefined();
    expect(rasterSize(jpeg([[0xd9, Buffer.alloc(4)]]), "image/jpeg")).toBeUndefined();
    expect(rasterSize(Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x00, 0x04, 0, 0]), "image/jpeg")).toBeUndefined();
    // Segment length shorter than its own length field, then one running past the buffer.
    expect(rasterSize(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01, 0, 0]), "image/jpeg")).toBeUndefined();
    expect(rasterSize(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x40, 0, 0]), "image/jpeg")).toBeUndefined();
    // Fill bytes up to the end of the buffer.
    expect(rasterSize(Buffer.from([0xff, 0xd8, 0xff, 0xff, 0xff, 0xff]), "image/jpeg")).toBeUndefined();
    // A frame header too short to hold dimensions is skipped, and nothing follows.
    expect(rasterSize(jpeg([[0xc0, Buffer.alloc(4)]]), "image/jpeg")).toBeUndefined();
    // Segments stop at a non-marker byte.
    expect(
      rasterSize(Buffer.concat([jpeg([[0xe0, Buffer.alloc(2)]]), Buffer.from([0x12, 0x34, 0, 0])]), "image/jpeg")
    ).toBeUndefined();
  });

  it("reads WebP VP8X, lossless and lossy headers and refuses animations", () => {
    const extended = webp("VP8X", (bytes) => {
      bytes[20] = 0;
      bytes.writeUIntLE(1023, 24, 3);
      bytes.writeUIntLE(767, 27, 3);
    });
    expect(rasterSize(extended, "image/webp")).toEqual([1024, 768]);
    const animated = webp("VP8X", (bytes) => {
      bytes[20] = 0x02;
    });
    expect(rasterSize(animated, "image/webp")).toBeUndefined();
    const lossless = webp("VP8L", (bytes) => {
      bytes[20] = 0x2f;
      bytes.writeUInt32LE((99 << 14) | 199, 21);
    });
    expect(rasterSize(lossless, "image/webp")).toEqual([200, 100]);
    const badLossless = webp("VP8L", (bytes) => {
      bytes[20] = 0;
    });
    expect(rasterSize(badLossless, "image/webp")).toBeUndefined();
    const lossy = webp("VP8 ", (bytes) => {
      bytes[23] = 0x9d;
      bytes[24] = 0x01;
      bytes[25] = 0x2a;
      bytes.writeUInt16LE(320, 26);
      bytes.writeUInt16LE(240, 28);
    });
    expect(rasterSize(lossy, "image/webp")).toEqual([320, 240]);
    const badLossy = webp("VP8 ", (bytes) => {
      bytes[23] = 0x9d;
      bytes[24] = 0x01;
    });
    expect(rasterSize(badLossy, "image/webp")).toBeUndefined();
    expect(
      rasterSize(
        webp("ALPH", () => undefined),
        "image/webp"
      )
    ).toBeUndefined();
    const notWebp = webp("VP8X", () => undefined);
    notWebp.write("WAVE", 8, "ascii");
    expect(rasterSize(notWebp, "image/webp")).toBeUndefined();
    expect(rasterSize(Buffer.alloc(10), "image/webp")).toBeUndefined();
  });

  it("never inspects other formats", () => {
    expect(rasterSize(png(10, 10), "image/svg+xml")).toBeUndefined();
    expect(rasterSize(png(10, 10), "image/gif")).toBeUndefined();
  });
});

describe("retailMediaThumbnail", () => {
  it("returns the original for oversized, unknown, empty, huge or already small images", async () => {
    const huge = Buffer.alloc(10 * 1024 * 1024 + 1);
    await expect(retailMediaThumbnail(huge, "image/png")).resolves.toEqual({
      bytes: huge,
      type: "image/png",
      cacheable: true,
    });
    const unknown = Buffer.from("not an image");
    await expect(retailMediaThumbnail(unknown, "image/gif")).resolves.toMatchObject({
      bytes: unknown,
      cacheable: true,
    });
    for (const [width, height] of [
      [0, 10],
      [10, 0],
      [5000, 5000],
      [300, 200],
    ]) {
      const bytes = png(width, height);
      await expect(retailMediaThumbnail(bytes, "image/png")).resolves.toEqual({
        bytes,
        type: "image/png",
        cacheable: true,
      });
    }
  });

  it("falls back to an uncached original when the decoder cannot read the image", async () => {
    const bytes = png(1000, 800);
    await expect(retailMediaThumbnail(bytes, "image/png")).resolves.toEqual({
      bytes,
      type: "image/png",
      cacheable: false,
    });
  });

  it("shrinks a real photo to a WebP thumbnail", async () => {
    const { createCanvas } = await import("@napi-rs/canvas");
    const canvas = createCanvas(900, 600);
    const context = canvas.getContext("2d");
    for (let x = 0; x < 900; x += 3) {
      context.fillStyle = `rgb(${x % 255}, ${(x * 7) % 255}, ${(x * 13) % 255})`;
      context.fillRect(x, 0, 3, 600);
    }
    const photo = await canvas.encode("png");
    const result = await retailMediaThumbnail(photo, "image/png");
    expect(result.type).toBe("image/webp");
    expect(result.cacheable).toBe(true);
    expect(result.bytes.length).toBeLessThan(photo.length);
    expect(rasterSize(result.bytes, "image/webp")?.[0]).toBe(320);
  });

  it("keeps the original when the WebP would not be smaller", async () => {
    const { createCanvas } = await import("@napi-rs/canvas");
    const photo = await createCanvas(400, 400).encode("png");
    await expect(retailMediaThumbnail(photo, "image/png", 399)).resolves.toEqual({
      bytes: photo,
      type: "image/png",
      cacheable: true,
    });
  });

  it("queues concurrent work and refuses to queue without limit", async () => {
    const bytes = png(1000, 800);
    const results = await Promise.all(Array.from({ length: 70 }, () => retailMediaThumbnail(bytes, "image/png")));
    expect(results.every((result) => result.bytes === bytes && result.cacheable === false)).toBe(true);
  });
});
