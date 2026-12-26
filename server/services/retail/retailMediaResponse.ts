import { createHash } from "node:crypto";

// The validator is private to the user, company, file and representation.
// Bump the representation version whenever the thumbnail algorithm changes.
export function retailMediaEtag(input: {
  userId: string | number;
  companyId: number;
  fileId: number;
  fileType: string;
  fileData: string;
  thumbnail: boolean;
}): string {
  const hash = createHash("sha256")
    .update(
      JSON.stringify([
        input.userId,
        input.companyId,
        input.fileId,
        input.fileType,
        input.thumbnail ? "thumb-v2" : "full-v1",
      ])
    )
    .update(input.fileData)
    .digest("hex");
  return `W/"retail-${hash}"`;
}

export function retailMediaNotModified(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  const weak = (value: string) => value.trim().replace(/^W\//, "");
  return header.split(",").some((value) => value.trim() === "*" || weak(value) === weak(etag));
}

const THUMB_EDGE = 320;
const MAX_INPUT_BYTES = 10 * 1024 * 1024;
const MAX_PIXELS = 16_000_000;

// Inspect raster headers before invoking the native decoder. Never decode SVG,
// GIF, unknown formats, or images with unbounded declared dimensions here.
export function rasterSize(bytes: Buffer, type: string): [number, number] | undefined {
  if (hasPngHeader(type, bytes)) {
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  }
  if (hasJpegHeader(type, bytes)) {
    let offset = 2;
    while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
      while (offset < bytes.length && bytes[offset] === 0xff) offset++;
      if (offset + 3 > bytes.length) return;
      const marker = bytes[offset++];
      if (endsJpegHeader(marker)) return;
      const length = bytes.readUInt16BE(offset);
      if (length < 2 || offset + length > bytes.length) return;
      if ([0xc0, 0xc1, 0xc2].includes(marker) && length >= 8) {
        return [bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3)];
      }
      offset += length;
    }
  }
  if (hasWebpHeader(type, bytes)) {
    const chunk = bytes.toString("ascii", 12, 16);
    if (chunk === "VP8X" && !(bytes[20] & 0x02)) {
      return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
    }
    if (chunk === "VP8L" && bytes[20] === 0x2f) {
      const bits = bytes.readUInt32LE(21);
      return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
    }
    if (hasVp8Signature(chunk, bytes) && bytes[25] === 0x2a) {
      return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
    }
  }
}

let activeJobs = 0;
const waiters: Array<() => void> = [];

async function acquireThumbnailSlot() {
  if (activeJobs < 2) {
    activeJobs++;
    return;
  }
  await new Promise<void>((resolve) => waiters.push(resolve));
}

function releaseThumbnailSlot() {
  const next = waiters.shift();
  if (next) next();
  else activeJobs--;
}

export async function retailMediaThumbnail(
  bytes: Buffer,
  type: string,
  edge = THUMB_EDGE
): Promise<{
  bytes: Buffer;
  type: string;
  cacheable: boolean;
}> {
  const original = { bytes, type, cacheable: true };
  if (bytes.length > MAX_INPUT_BYTES) return original;
  const size = rasterSize(bytes, type);
  if (!size || size[0] <= 0 || size[1] <= 0 || size[0] * size[1] > MAX_PIXELS || Math.max(...size) <= edge)
    return original;
  // Cap queued native jobs; overload falls back to the original without caching
  // that fallback as a permanent thumbnail.
  if (waiters.length >= 64) return { ...original, cacheable: false };
  await acquireThumbnailSlot();
  try {
    const { createCanvas, loadImage } = await import("@napi-rs/canvas");
    const image = await loadImage(bytes);
    if (!image.width || !image.height || image.width * image.height > MAX_PIXELS) return original;
    const scale = Math.min(1, edge / Math.max(image.width, image.height));
    const canvas = createCanvas(
      Math.max(1, Math.round(image.width * scale)),
      Math.max(1, Math.round(image.height * scale))
    );
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const thumbnail = await canvas.encode("webp", 80);
    return thumbnail.length < bytes.length ? { bytes: thumbnail, type: "image/webp", cacheable: true } : original;
  } catch {
    // A native decoder/encoder failure must not make the original photo unavailable.
    return { ...original, cacheable: false };
  } finally {
    releaseThumbnailSlot();
  }
}

function hasVp8Signature(chunk: string, bytes: Buffer<ArrayBufferLike>) {
  return chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01;
}

function hasWebpHeader(type: string, bytes: Buffer<ArrayBufferLike>) {
  return (
    type === "image/webp" &&
    bytes.length >= 30 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  );
}

function endsJpegHeader(marker: number) {
  return marker === 0xda || marker === 0xd9 || marker === 0x00;
}

function hasJpegHeader(type: string, bytes: Buffer<ArrayBufferLike>) {
  return type === "image/jpeg" && bytes.length >= 4 && bytes.readUInt16BE(0) === 0xffd8;
}

function hasPngHeader(type: string, bytes: Buffer<ArrayBufferLike>) {
  return (
    type === "image/png" &&
    bytes.length >= 24 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    bytes.toString("ascii", 12, 16) === "IHDR" &&
    bytes.readUInt32BE(8) === 13
  );
}
