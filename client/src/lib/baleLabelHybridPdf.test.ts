import { describe, expect, it } from "vitest";
import { analyzeHybridBarcode, analyzeHybridTiles } from "./baleLabelHybridPdf";

const width = 120,
  height = 180;
const WHITE = 0xffffffff;
const BLACK = new Uint32Array(new Uint8Array([0, 0, 0, 255]).buffer)[0];
const COLOR = new Uint32Array(new Uint8Array([106, 90, 205, 255]).buffer)[0];
const barcode = { x: 40, y: 70, w: 60, h: 20 };
function fixture() {
  const pixels = new Uint32Array(width * height).fill(WHITE);
  for (let y = barcode.y; y < barcode.y + barcode.h; y++)
    for (let x = barcode.x; x < barcode.x + barcode.w; x++) if ((x - barcode.x) % 6 < 2) pixels[y * width + x] = BLACK;
  for (let y = 8; y < 26; y++) pixels.fill(COLOR, y * width + 9, y * width + 108);
  pixels[150 * width + 11] = BLACK;
  return pixels;
}
describe("lossless hybrid geometry", () => {
  it("vectors the original binary bars and preserves all other nonwhite pixels in raster tiles", () => {
    const pixels = fixture(),
      bars = analyzeHybridBarcode(pixels, width, height, barcode);
    expect(bars).toHaveLength(10);
    const tiles = analyzeHybridTiles(pixels, width, height, barcode);
    if (!tiles || !bars) throw new Error("expected barcode bars and raster tiles");
    const reconstructed = new Uint32Array(pixels.length).fill(WHITE);
    for (const tile of tiles)
      for (let y = tile.y; y < tile.y + tile.h; y++)
        for (let x = tile.x; x < tile.x + tile.w; x++) {
          const inside = x >= barcode.x && x < barcode.x + barcode.w && y >= barcode.y && y < barcode.y + barcode.h;
          if (!inside) reconstructed[y * width + x] = pixels[y * width + x];
        }
    for (const bar of bars)
      for (let y = bar.y; y < bar.y + bar.h; y++)
        reconstructed.fill(BLACK, y * width + bar.x, y * width + bar.x + bar.w);
    expect(reconstructed).toEqual(pixels);
  });
  it("preserves a gray edge row and refuses colored or out-of-bounds barcodes", () => {
    const pixels = fixture();
    pixels[(barcode.y + 1) * width + barcode.x] = new Uint32Array(new Uint8Array([96, 96, 96, 255]).buffer)[0];
    expect(analyzeHybridBarcode(pixels, width, height, barcode)?.some((bar) => bar.gray === 96)).toBe(true);
    pixels[barcode.y * width + barcode.x] = COLOR;
    expect(analyzeHybridBarcode(pixels, width, height, barcode)).toBeNull();
    expect(analyzeHybridBarcode(pixels, width, height, { ...barcode, x: 100 })).toBeNull();
  });
  it("refuses raster tiling that would cover almost the entire page", () => {
    expect(analyzeHybridTiles(new Uint32Array(width * height).fill(BLACK), width, height, barcode)).toBeNull();
  });
});
