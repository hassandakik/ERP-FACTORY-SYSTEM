/** Native 12-dot/mm ZPL is opt-in for the exact assigned sticker printer.
 * 3 x 1.97 inch stock, rounded to the nearest physical printer dot. */
export const NATIVE_STICKER_DOTS = { width: 914, height: 600 } as const;
export const MAX_NATIVE_STICKER_PAGES = 16;
const ROW_BYTES = Math.ceil(NATIVE_STICKER_DOTS.width / 8);
const ROW_HEX = ROW_BYTES * 2;
const TOTAL_BYTES = ROW_BYTES * NATIVE_STICKER_DOTS.height;
const HEADER = "^XA^PW914^LL600^LH0,0^FO0,0^GFA," + TOTAL_BYTES + "," + TOTAL_BYTES + "," + ROW_BYTES + ",";
const FOOTER = "^FS^PQ1^XZ";
const MAX_RAW_CHARS = MAX_NATIVE_STICKER_PAGES * (HEADER.length + ROW_HEX * NATIVE_STICKER_DOTS.height + FOOTER.length);
const HEX = "0123456789ABCDEF";
/** ZPL ASCII graphic compression: repeat counts 1–19 (G–Y), 20–400
 * (g–z), trailing white fill (comma), and previous-row repeat (colon).
 * The exact dot bitmap is preserved; no barcode is regenerated as text. */
function compressRow(row: string): string {
  let out = "";
  for (let i = 0; i < row.length;) {
    let end = i + 1;
    while (end < row.length && row[end] === row[i]) end++;
    const count = end - i;
    if (row[i] === "0" && end === row.length) return out + ",";
    if (count < 3) out += row.slice(i, end);
    else {
      const twenties = Math.floor(count / 20), rest = count % 20;
      if (twenties) out += String.fromCharCode(102 + twenties);
      if (rest) out += String.fromCharCode(70 + rest);
      out += row[i];
    }
    i = end;
  }
  return out;
}

export function encodeNativeStickerPage(pixels: Uint8ClampedArray, width: number, height: number): string {
  if (width !== NATIVE_STICKER_DOTS.width || height !== NATIVE_STICKER_DOTS.height || pixels.length !== width * height * 4)
    throw new Error("Native sticker raster must match 12-dot/mm stock.");
  let previous = "", body = "";
  for (let y = 0; y < height; y++) {
    let row = "";
    for (let byte = 0; byte < ROW_BYTES; byte++) {
      let bits = 0;
      for (let bit = 0; bit < 8; bit++) {
        const x = byte * 8 + bit;
        if (x >= width) break;
        const i = (y * width + x) * 4;
        // Native thermal stock is one bit. Preserve pure black and white
        // exactly; antialiased edges threshold at half luminance.
        if (pixels[i + 3] !== 255 || pixels[i] !== pixels[i + 1] || pixels[i] !== pixels[i + 2])
          throw new Error("Native sticker image must be opaque monochrome.");
        if ((299 * pixels[i] + 587 * pixels[i + 1] + 114 * pixels[i + 2]) < 128000) bits |= 128 >> bit;
      }
      row += HEX[bits >> 4] + HEX[bits & 15];
    }
    body += row === previous ? ":" : compressRow(row);
    previous = row;
  }
  return HEADER + body + FOOTER;
}

/** The signed raw exception accepts only our bounded inline graphic grammar:
 * one image and one copy per label, no file, network, storage or config
 * commands. Validate decompressed dimensions without allocating a bitmap. */
function validGraphic(body: string): boolean {
  let row = 0, column = 0, count = 0;
  for (const ch of body) {
    if (ch >= "G" && ch <= "Y") { count += ch.charCodeAt(0) - 70; }
    else if (ch >= "g" && ch <= "z") { count += (ch.charCodeAt(0) - 102) * 20; }
    else if (ch === ":") {
      if (!row || column || count) return false;
      row++;
    } else if (ch === ",") {
      if (count) return false;
      row++; column = 0;
    } else if (HEX.includes(ch)) {
      column += count || 1; count = 0;
      if (column === ROW_HEX) { row++; column = 0; }
      else if (column > ROW_HEX) return false;
    } else return false;
    if (count > ROW_HEX || row > NATIVE_STICKER_DOTS.height) return false;
  }
  return row === NATIVE_STICKER_DOTS.height && !column && !count;
}
export function isNativeStickerZpl(data: string): boolean {
  if (typeof data !== "string" || !data || data.length > MAX_RAW_CHARS) return false;
  let cursor = 0, pages = 0;
  while (cursor < data.length) {
    if (++pages > MAX_NATIVE_STICKER_PAGES || !data.startsWith(HEADER, cursor)) return false;
    const start = cursor + HEADER.length, end = data.indexOf(FOOTER, start);
    if (end < 0 || !validGraphic(data.slice(start, end))) return false;
    cursor = end + FOOTER.length;
  }
  return pages > 0;
}
