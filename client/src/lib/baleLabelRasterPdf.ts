/** The browser already losslessly compresses every opaque 300-DPI canvas as
 * an RGB PNG. PDF's FlateDecode + PNG predictor can consume those exact IDAT
 * bytes: no decode/recompression, resampling, JPEG loss or font conversion.
 * Non-RGB/interlaced PNGs use the existing jsPDF encoder instead. */
type Raster = { width: number; height: number; idat: Uint8Array[]; length: number };

function readOpaquePng(png: Uint8Array): Raster | null {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (png.length < 33 || signature.some((value, i) => png[i] !== value)) return null;
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (view.getUint32(8) !== 13 || String.fromCharCode(...png.subarray(12, 16)) !== "IHDR") return null;
  const width = view.getUint32(16), height = view.getUint32(20);
  // Only non-interlaced, 8-bit RGB PNG (no separate alpha channel).
  if (!width || !height || png[24] !== 8 || png[25] !== 2 ||
      png[26] !== 0 || png[27] !== 0 || png[28] !== 0) return null;
  const idat: Uint8Array[] = [];
  let length = 0;
  for (let offset = 33; offset + 12 <= png.length;) {
    const size = view.getUint32(offset);
    const type = String.fromCharCode(...png.subarray(offset + 4, offset + 8));
    const next = offset + 12 + size;
    if (next > png.length) return null;
    if (type === "tRNS") return null;
    if (type === "IDAT") {
      idat.push(png.subarray(offset + 8, offset + 8 + size));
      length += size;
    }
    if (type === "IEND") return size === 0 && length > 0 ? { width, height, idat, length } : null;
    offset = next;
  }
  return null;
}

export type PixelBox = { x: number; y: number; w: number; h: number };
export type GrayBar = PixelBox & { gray: number };
export type LabelPdfPage = {
  pixelWidth: number; pixelHeight: number;
  images: (PixelBox & { png: Uint8Array })[];
  bars: GrayBar[];
};

function validBox(box: PixelBox, w: number, h: number): boolean {
  return [box.x, box.y, box.w, box.h].every(Number.isInteger) && box.x >= 0 && box.y >= 0 &&
    box.w > 0 && box.h > 0 && box.x + box.w <= w && box.y + box.h <= h;
}

/** Fixed-schema PDF 1.4: lossless RGB image tiles plus exact vector barcode
 * runs. All positions derive from the same verified page pixel grid. */
export function buildLabelPdfPages(pages: LabelPdfPage[], widthMm: number, heightMm: number): string | null {
  if (!pages.length || !Number.isFinite(widthMm) || !Number.isFinite(heightMm) || widthMm <= 0 || heightMm <= 0) return null;
  const pixelWidth = Math.round(widthMm * 300 / 25.4), pixelHeight = Math.round(heightMm * 300 / 25.4);
  const prepared: { page: LabelPdfPage; rasters: Raster[]; pageId: number; imageIds: number[] }[] = [];
  let nextId = 3;
  for (const page of pages) {
    if (page.pixelWidth !== pixelWidth || page.pixelHeight !== pixelHeight || !page.images.length ||
        page.images.length > 24 || page.bars.length > 1024 || page.bars.some(b => !validBox(b, pixelWidth, pixelHeight) || !Number.isInteger(b.gray) || b.gray < 0 || b.gray > 254)) return null;
    const rasters: Raster[] = [];
    for (const image of page.images) {
      const raster = readOpaquePng(image.png);
      if (!raster || !validBox(image, pixelWidth, pixelHeight) || raster.width !== image.w || raster.height !== image.h) return null;
      rasters.push(raster);
    }
    const pageId = nextId;
    nextId += 2;
    const imageIds = rasters.map(() => nextId++);
    prepared.push({ page, rasters, pageId, imageIds });
  }
  const widthPt = widthMm * 72 / 25.4, heightPt = heightMm * 72 / 25.4;
  const w = widthPt.toFixed(5), h = heightPt.toFixed(5);
  const xpt = (n: number) => (n * widthPt / pixelWidth).toFixed(7);
  const ypt = (n: number) => (n * heightPt / pixelHeight).toFixed(7);
  const encoder = new TextEncoder(), parts: Uint8Array[] = [], offsets: number[] = [0];
  let size = 0;
  const append = (value: string | Uint8Array) => {
    const bytes = typeof value === "string" ? encoder.encode(value) : value;
    parts.push(bytes); size += bytes.length;
  };
  const start = (id: number) => { offsets[id] = size; append(id + " 0 obj\n"); };
  const end = () => append("endobj\n");
  const pageIds = prepared.map(p => p.pageId);
  append("%PDF-1.4\n%"); append(new Uint8Array([226, 227, 207, 211, 10]));
  start(1); append("<< /Type /Catalog /Pages 2 0 R >>\n"); end();
  start(2); append("<< /Type /Pages /Count " + pageIds.length + " /Kids [" + pageIds.map(id => id + " 0 R").join(" ") + "] >>\n"); end();
  for (const { page, rasters, pageId, imageIds } of prepared) {
    const contentId = pageId + 1;
    start(pageId);
    append("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + w + " " + h +
      "] /Resources << /XObject << " + imageIds.map((id, i) => "/Im" + i + " " + id + " 0 R").join(" ") +
      " >> >> /Contents " + contentId + " 0 R >>\n"); end();
    let commands = "";
    for (const [i, box] of page.images.entries())
      commands += "q\n" + xpt(box.w) + " 0 0 " + ypt(box.h) + " " + xpt(box.x) + " " +
        ypt(pixelHeight - box.y - box.h) + " cm\n/Im" + i + " Do\nQ\n";
    if (page.bars.length) {
      const byGray = new Map<number, GrayBar[]>();
      for (const bar of page.bars) {
        const group = byGray.get(bar.gray) ?? [];
        group.push(bar); byGray.set(bar.gray, group);
      }
      for (const [gray, bars] of byGray) {
        const component = gray === 0 ? "0" : (gray / 255).toFixed(8);
        commands += component + " " + component + " " + component + " rg\n";
        for (const bar of bars)
          commands += xpt(bar.x) + " " + ypt(pixelHeight - bar.y - bar.h) + " " + xpt(bar.w) + " " + ypt(bar.h) + " re\n";
        commands += "f\n";
      }
    }
    start(contentId); append("<< /Length " + commands.length + " >>\nstream\n" + commands + "endstream\n"); end();
    for (const [i, raster] of rasters.entries()) {
      start(imageIds[i]);
      append("<< /Type /XObject /Subtype /Image /Width " + raster.width + " /Height " + raster.height +
        " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Interpolate false /Filter /FlateDecode" +
        " /DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns " + raster.width +
        " >> /Length " + raster.length + " >>\nstream\n");
      for (const part of raster.idat) append(part);
      append("\nendstream\n"); end();
    }
  }
  const xref = size;
  append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, "0") + " 00000 n \n");
  append("trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
  const binary: string[] = [];
  for (const part of parts)
    for (let i = 0; i < part.length; i += 32768) binary.push(String.fromCharCode(...part.subarray(i, i + 32768)));
  return btoa(binary.join(""));
}

/** Preserve the existing one full-size image per page entry point. */
export function buildOpaquePngLabelPdf(pngs: Uint8Array[], widthMm: number, heightMm: number): string | null {
  const pixelWidth = Math.round(widthMm * 300 / 25.4), pixelHeight = Math.round(heightMm * 300 / 25.4);
  return buildLabelPdfPages(pngs.map(png => ({
    pixelWidth, pixelHeight, images: [{ x: 0, y: 0, w: pixelWidth, h: pixelHeight, png }], bars: [],
  })), widthMm, heightMm);
}
