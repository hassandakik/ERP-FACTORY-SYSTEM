import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildOpaquePngLabelPdf } from "./baleLabelRasterPdf";

function chunk(type: string, data: Buffer): Buffer {
  const name = Buffer.from(type, "ascii");
  const bytes = Buffer.concat([name, data]);
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const length = Buffer.alloc(4),
    checksum = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, bytes, checksum]);
}
function png(colorType = 2) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(3, 0);
  header.writeUInt32BE(2, 4);
  header[8] = 8;
  header[9] = colorType;
  const row = Buffer.alloc(1 + 3 * (colorType === 6 ? 4 : 3), 255);
  row[0] = 0;
  const compressed = deflateSync(Buffer.concat([row, row]));
  return {
    compressed,
    bytes: Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header),
      chunk("IDAT", compressed),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  };
}
const w = (3 * 25.4) / 300,
  h = (2 * 25.4) / 300;
describe("lossless fast label PDF", () => {
  it("preserves native PNG compressed bytes, dimensions and valid multipage xref offsets", () => {
    const { bytes, compressed } = png();
    const encoded = buildOpaquePngLabelPdf([bytes, bytes], w, h);
    if (encoded === null) throw new Error("expected an encoded PDF");
    const pdf = Buffer.from(encoded, "base64");
    const text = pdf.toString("latin1");
    expect(text).toContain("/Count 2");
    expect(text.match(/\/MediaBox \[0 0 0\.72000 0\.48000\]/g)).toHaveLength(2);
    expect(text).toContain("/Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns 3");
    expect(pdf.indexOf(compressed)).toBeGreaterThan(0);
    const startxref = /startxref\n(\d+)/.exec(text);
    expect(startxref).not.toBeNull();
    const start = Number(startxref?.[1]);
    expect(text.slice(start, start + 4)).toBe("xref");
    const offsets = [...text.slice(start).matchAll(/^(\d{10}) 00000 n /gm)];
    expect(offsets).toHaveLength(7);
    expect(text.match(/\/Subtype \/Image/g)).toHaveLength(1);
    expect(text.match(/\/Im0 5 0 R/g)).toHaveLength(2);
    offsets.forEach((match, i) => expect(text.slice(Number(match[1])).startsWith(i + 1 + " 0 obj")).toBe(true));
  });
  it("preserves independent image objects for distinct raster buffers in a mixed batch", () => {
    const first = png().bytes;
    const second = png().bytes;
    const encoded = buildOpaquePngLabelPdf([first, first, second], w, h);
    if (encoded === null) throw new Error("expected a mixed PDF");
    const text = Buffer.from(encoded, "base64").toString("latin1");
    expect(text).toContain("/Count 3");
    expect(text.match(/\/Subtype \/Image/g)).toHaveLength(2);
    expect(text.match(/\/Im0 5 0 R/g)).toHaveLength(2);
    expect(text.match(/\/Im0 10 0 R/g)).toHaveLength(1);
    const start = Number(/startxref\n(\d+)/.exec(text)?.[1]);
    const offsets = [...text.slice(start).matchAll(/^(\d{10}) 00000 n /gm)];
    expect(offsets).toHaveLength(10);
    offsets.forEach((match, i) => expect(text.slice(Number(match[1])).startsWith(i + 1 + " 0 obj")).toBe(true));
  });
  it("keeps the extra physical page without duplicating the image payload", () => {
    const { bytes } = png();
    const shared = buildOpaquePngLabelPdf([bytes, bytes], w, h);
    const separate = buildOpaquePngLabelPdf([bytes, Uint8Array.from(bytes)], w, h);
    if (!shared || !separate) throw new Error("expected both PDFs");
    const sharedPdf = Buffer.from(shared, "base64");
    const separatePdf = Buffer.from(separate, "base64");
    expect(sharedPdf.length).toBeLessThan(separatePdf.length);
    for (const pdf of [sharedPdf, separatePdf]) {
      expect(pdf.toString("latin1")).toContain("/Count 2");
      expect(pdf.toString("latin1").match(/\/Type \/Page \/Parent/g)).toHaveLength(2);
    }
  });
  it("leaves RGBA, mismatched dimensions, truncated and malformed images to the existing encoder", () => {
    const { bytes } = png();
    expect(buildOpaquePngLabelPdf([png(6).bytes], w, h)).toBeNull();
    expect(buildOpaquePngLabelPdf([bytes], w * 2, h)).toBeNull();
    expect(buildOpaquePngLabelPdf([bytes.subarray(0, 35)], w, h)).toBeNull();
    expect(buildOpaquePngLabelPdf([new Uint8Array(0)], w, h)).toBeNull();
  });
});
