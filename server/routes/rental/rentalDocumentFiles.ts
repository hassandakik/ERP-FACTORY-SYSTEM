import { extname } from "node:path";

export const RENTAL_DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;
export const RENTAL_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

const DOWNLOAD_EXTENSIONS = new Set([
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".odt",
  ".ods",
  ".odp",
  ".rtf",
  ".txt",
  ".csv",
  ".tif",
  ".tiff",
  ".heic",
  ".heif",
  ".bmp",
  ".zip",
]);
const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp", ".tif", ".tiff", ".heic", ".heif", ".bmp"]);
const ZIP_EXTENSIONS = new Set([".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp", ".zip"]);
const INLINE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"]);

export function isRentalDocumentPreviewable(type: string): boolean {
  return INLINE_TYPES.has(type);
}

export function rentalDocumentFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  // Drop C0 control characters and DEL so stored names stay printable.
  const clean = Array.from(base)
    .filter((char) => char.charCodeAt(0) > 0x1f && char.charCodeAt(0) !== 0x7f)
    .join("")
    .trim();
  const ext = extname(clean);
  return clean.length <= 240 ? clean : clean.slice(0, 240 - ext.length) + ext;
}

/** Never trust the multipart MIME type; check the signature before permitting inline preview. */
export function rentalDocumentFileType(name: string, data: Buffer): string | null {
  if (!data.length || data.length > RENTAL_DOCUMENT_MAX_BYTES) return null;
  const ext = extname(name).toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext) && data.length > RENTAL_IMAGE_MAX_BYTES) return null;
  if (ext === ".pdf") return data.subarray(0, 5).toString("ascii") === "%PDF-" ? "application/pdf" : null;
  if (ext === ".jpg" || ext === ".jpeg")
    return data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? "image/jpeg" : null;
  if (ext === ".png")
    return data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "image/png" : null;
  if (ext === ".gif") return ["GIF87a", "GIF89a"].includes(data.subarray(0, 6).toString("ascii")) ? "image/gif" : null;
  if (ext === ".webp")
    return data.subarray(0, 4).toString("ascii") === "RIFF" && data.subarray(8, 12).toString("ascii") === "WEBP"
      ? "image/webp"
      : null;
  // Office and other opaque files are always downloaded, never rendered as active HTML.
  if (!DOWNLOAD_EXTENSIONS.has(ext)) return null;
  if (ZIP_EXTENSIONS.has(ext) && !data.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) return null;
  return "application/octet-stream";
}
