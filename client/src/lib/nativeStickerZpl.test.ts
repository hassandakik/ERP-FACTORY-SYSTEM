import { describe, expect, it } from "vitest";
import { encodeNativeStickerPage, isNativeStickerZpl, MAX_NATIVE_STICKER_PAGES, NATIVE_STICKER_DOTS } from "./nativeStickerZpl";

const { width, height } = NATIVE_STICKER_DOTS;
function fixture(): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 10; y < 300; y++) for (let x = 22; x < 700; x += 5) {
    const i = (y * width + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 0;
  }
  // The final bit of the physical row must not be cropped or shift another row.
  const last = (height * width - 1) * 4;
  data[last] = data[last + 1] = data[last + 2] = 127;
  return data;
}
function decodeRows(command: string): string[] {
  const match = command.match(/^\^XA\^PW914\^LL600\^LH0,0\^FO0,0\^GFA,69000,69000,115,([\s\S]+)\^FS\^PQ1\^XZ$/);
  if (!match) throw new Error("Wrong native graphic format");
  const rows: string[] = []; let row = "", count = 0;
  for (const ch of match[1]) {
    if (ch === ":") { rows.push(rows[rows.length - 1]); continue; }
    if (ch === ",") { rows.push(row.padEnd(230, "0")); row = ""; continue; }
    if (ch >= "G" && ch <= "Y") { count += ch.charCodeAt(0) - 70; continue; }
    if (ch >= "g" && ch <= "z") { count += (ch.charCodeAt(0) - 102) * 20; continue; }
    row += ch.repeat(count || 1); count = 0;
    if (row.length === 230) { rows.push(row); row = ""; }
  }
  return rows;
}
describe("native thermal graphic encoding", () => {
  it("preserves every physical dot including the final partial byte and repeated rows", () => {
    const data = fixture(), command = encodeNativeStickerPage(data, width, height);
    expect(isNativeStickerZpl(command)).toBe(true);
    const rows = decodeRows(command);
    expect(rows).toHaveLength(height);
    let mismatches = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < 920; x++) {
      const actual = Boolean(parseInt(rows[y][x >> 2], 16) & (8 >> (x % 4)));
      if (actual !== (x < width && data[(y * width + x) * 4] < 128)) mismatches++;
    }
    expect(mismatches).toBe(0);
    expect(command.length).toBeLessThan(69000 * 2);
  });
  it("allows only fixed graphic-only jobs, one copy, bounded pages", () => {
    const zpl = encodeNativeStickerPage(fixture(), width, height);
    expect(isNativeStickerZpl(zpl + zpl)).toBe(true);
    for (const bad of [
      zpl + "^XA^JUS^XZ", zpl.replace("^PQ1", "^PQ2"),
      zpl.replace("^PW914", "^PW900"), zpl.replace("^LL600", "^LL601"),
      zpl.replace("69000,69000,115,", "69000,69000,115,^DFR:EVIL"),
      zpl.slice(0,-1), zpl.repeat(MAX_NATIVE_STICKER_PAGES + 1),
    ]) expect(isNativeStickerZpl(bad)).toBe(false);
  });
  it("accepts mixed single/double graphic pages without changing job-wide copies", () => {
    const first = encodeNativeStickerPage(fixture(), width, height);
    const second = encodeNativeStickerPage(new Uint8ClampedArray(width * height * 4).fill(255), width, height);
    expect(first).not.toBe(second);
    const batch = first + first + second;
    expect(isNativeStickerZpl(batch)).toBe(true);
    expect(batch.match(/\^PQ1\^XZ/g)).toHaveLength(3);
    expect(isNativeStickerZpl(first.repeat(MAX_NATIVE_STICKER_PAGES))).toBe(true);
    expect(isNativeStickerZpl(first.repeat(MAX_NATIVE_STICKER_PAGES) + second)).toBe(false);
  });
  it("rejects wrong resolution and unexpected colored artwork", () => {
    const data = fixture();
    expect(() => encodeNativeStickerPage(data, width - 1, height)).toThrow();
    data[0] = 100; data[1] = 0; data[2] = 0;
    expect(() => encodeNativeStickerPage(data, width, height)).toThrow("monochrome");
  });
});
