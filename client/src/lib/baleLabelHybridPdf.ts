import type { LabelPdfPage, PixelBox, GrayBar } from "./baleLabelRasterPdf";

const WHITE = 0xffffffff;

const MAX_BANDS = 24;
const MAX_GAP = 8;

function validBox(b: PixelBox, width: number, height: number): boolean {
  return (
    [b.x, b.y, b.w, b.h].every(Number.isInteger) &&
    b.x >= 0 &&
    b.y >= 0 &&
    b.w > 0 &&
    b.h > 0 &&
    b.x + b.w <= width &&
    b.y + b.h <= height
  );
}

/** Convert the exact barcode pixels (including gray antialiased edges) to
 * vector rectangles. Identical rows share a vertical run. Colored,
 * transparent, or excessively complex images retain the original PDF. */
export function analyzeHybridBarcode(
  pixels: Uint32Array,
  width: number,
  height: number,
  box: PixelBox
): GrayBar[] | null {
  if (!validBox(box, width, height) || pixels.length !== width * height) return null;
  const rgba = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
  const bars: GrayBar[] = [];
  let hasBlack = false;
  for (let y = 0; y < box.h;) {
    const row = (box.y + y) * width + box.x;
    let rows = 1;
    // Group identical rows so the PDF contains long vertical bars, not a
    // separate rectangle per dot. Even a different edge row is preserved.
    for (; y + rows < box.h; rows++) {
      let same = true;
      for (let x = 0; x < box.w; x++)
        if (pixels[row + x] !== pixels[row + rows * width + x]) {
          same = false;
          break;
        }
      if (!same) break;
    }
    for (let x = 0; x < box.w;) {
      const i = (row + x) * 4,
        gray = rgba[i];
      if (rgba[i + 1] !== gray || rgba[i + 2] !== gray || rgba[i + 3] !== 255) return null;
      let end = x + 1;
      while (end < box.w && pixels[row + end] === pixels[row + x]) end++;
      if (gray !== 255) {
        bars.push({ x: box.x + x, y: box.y + y, w: end - x, h: rows, gray });
        if (gray < 128) hasBlack = true;
        if (bars.length > 1024) return null;
      }
      x = end;
    }
    y += rows;
  }
  return hasBlack && bars.length > 1 ? bars : null;
}

/** Crop only white page margins and empty rows. All remaining pixels (fonts,
 * logo, priority box, rules and content) are kept at the exact native
 * 300-DPI grid; no font substitution, resizing or JPEG recompression. */
export function analyzeHybridTiles(
  pixels: Uint32Array,
  width: number,
  height: number,
  barcode: PixelBox
): PixelBox[] | null {
  if (!validBox(barcode, width, height) || pixels.length !== width * height) return null;
  const bands: PixelBox[] = [];
  for (let y = 0; y < height; y++) {
    const skip = y >= barcode.y && y < barcode.y + barcode.h;
    let minX = width,
      maxX = -1;
    for (let x = 0; x < width; x++) {
      if (skip && x === barcode.x) {
        x += barcode.w - 1;
        continue;
      }
      if (pixels[y * width + x] !== WHITE) {
        minX = Math.min(minX, x);
        maxX = x;
      }
    }
    if (maxX < 0) continue;
    const last = bands.at(-1);
    if (last && y - (last.y + last.h) <= MAX_GAP) {
      const left = Math.min(last.x, minX),
        right = Math.max(last.x + last.w, maxX + 1);
      last.x = left;
      last.w = right - left;
      last.h = y - last.y + 1;
    } else bands.push({ x: minX, y, w: maxX - minX + 1, h: 1 });
    if (bands.length > MAX_BANDS) return null;
  }
  const area = bands.reduce((total, b) => total + b.w * b.h, 0);
  return bands.length && area < width * height * 0.85 ? bands : null;
}

export async function buildHybridA4Page(
  canvas: HTMLCanvasElement,
  barcode: PixelBox,
  encode: (canvas: HTMLCanvasElement) => Promise<Uint8Array>
): Promise<LabelPdfPage | null> {
  const width = canvas.width,
    height = canvas.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const image = ctx.getImageData(0, 0, width, height).data;
  const pixels = new Uint32Array(image.buffer, image.byteOffset, image.byteLength / 4);
  const bars = analyzeHybridBarcode(pixels, width, height, barcode);
  if (!bars) return null;
  const tiles = analyzeHybridTiles(pixels, width, height, barcode);
  if (!tiles) return null;
  const images: LabelPdfPage["images"] = [];
  for (const tile of tiles) {
    const part = document.createElement("canvas");
    part.width = tile.w;
    part.height = tile.h;
    try {
      const out = part.getContext("2d", { alpha: false });
      if (!out) return null;
      out.drawImage(canvas, tile.x, tile.y, tile.w, tile.h, 0, 0, tile.w, tile.h);
      // The vector barcode is applied last. Remove its raster copy only;
      // fillRect clips to this tile so neighboring content is untouched.
      out.fillStyle = "#fff";
      out.fillRect(barcode.x - tile.x, barcode.y - tile.y, barcode.w, barcode.h);
      images.push({ ...tile, png: await encode(part) });
    } finally {
      part.width = 0;
      part.height = 0;
    }
  }
  return { pixelWidth: width, pixelHeight: height, images, bars };
}
