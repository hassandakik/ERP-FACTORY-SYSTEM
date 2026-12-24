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

/** Small fixed-schema PDF 1.4 writer: one full-size image per physical page.
 * All offsets and stream lengths are byte counts, not JS character counts. */
export function buildOpaquePngLabelPdf(pngs: Uint8Array[], widthMm: number, heightMm: number): string | null {
  if (!pngs.length || !Number.isFinite(widthMm) || !Number.isFinite(heightMm) || widthMm <= 0 || heightMm <= 0) return null;
  const rasters: Raster[] = [];
  for (const png of pngs) {
    const raster = readOpaquePng(png);
    if (!raster || raster.width !== Math.round(widthMm * 300 / 25.4) ||
        raster.height !== Math.round(heightMm * 300 / 25.4)) return null;
    rasters.push(raster);
  }
  const w = (widthMm * 72 / 25.4).toFixed(5), h = (heightMm * 72 / 25.4).toFixed(5);
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [0];
  let size = 0;
  const append = (value: string | Uint8Array) => {
    const bytes = typeof value === "string" ? encoder.encode(value) : value;
    parts.push(bytes);
    size += bytes.length;
  };
  const start = (id: number) => {
    offsets[id] = size;
    append(id + " 0 obj\n");
  };
  const end = () => append("endobj\n");
  const pageIds = rasters.map((_, i) => 3 + i * 3);
  append("%PDF-1.4\n%");
  append(new Uint8Array([226, 227, 207, 211, 10]));
  start(1); append("<< /Type /Catalog /Pages 2 0 R >>\n"); end();
  start(2); append("<< /Type /Pages /Count " + pageIds.length + " /Kids [" + pageIds.map(id => id + " 0 R").join(" ") + "] >>\n"); end();
  for (const [i, raster] of rasters.entries()) {
    const page = pageIds[i], content = page + 1, image = page + 2;
    start(page);
    append("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + w + " " + h +
      "] /Resources << /XObject << /Im0 " + image + " 0 R >> >> /Contents " + content + " 0 R >>\n");
    end();
    const commands = "q\n" + w + " 0 0 " + h + " 0 0 cm\n/Im0 Do\nQ\n";
    start(content);
    append("<< /Length " + commands.length + " >>\nstream\n" + commands + "endstream\n");
    end();
    start(image);
    append("<< /Type /XObject /Subtype /Image /Width " + raster.width + " /Height " + raster.height +
      " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Interpolate false /Filter /FlateDecode" +
      " /DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns " + raster.width +
      " >> /Length " + raster.length + " >>\nstream\n");
    for (const part of raster.idat) append(part);
    append("\nendstream\n");
    end();
  }
  const xref = size;
  append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, "0") + " 00000 n \n");
  append("trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
  // Chunked conversion avoids the argument limit on large batches.
  const binary: string[] = [];
  for (const part of parts)
    for (let i = 0; i < part.length; i += 32768) binary.push(String.fromCharCode(...part.subarray(i, i + 32768)));
  return btoa(binary.join(""));
}
