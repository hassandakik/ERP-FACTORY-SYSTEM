import { extname } from "node:path";

export const RENTAL_DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;
export const RENTAL_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

const DOWNLOAD_EXTENSIONS = new Set([
  ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".odt", ".ods", ".odp",
  ".rtf", ".txt", ".csv", ".tif", ".tiff", ".heic", ".heif", ".bmp", ".zip",
]);

const INLINE_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"]);

export function isRentalDocumentPreviewable(type: string): boolean {
  return INLINE_TYPES.has(type);
}

export function rentalDocumentFileName(name: string): string {
  return (name.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 240);
}

/** Never trust the multipart MIME type; check the signature before permitting inline preview. */
export function rentalDocumentFileType(name: string, data: Buffer): string | null {
  if (!data.length || data.length > RENTAL_DOCUMENT_MAX_BYTES) return null;
  const ext = extname(name).toLowerCase();
  if (ext === ".pdf") return data.subarray(0, 5).toString("ascii") === "%PDF-" ? "application/pdf" : null;
  if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".tif", ".tiff", ".heic", ".heif", ".bmp"].includes(ext)) {
    if (data.length > RENTAL_IMAGE_MAX_BYTES) return null;
  }
  if (ext === ".jpg" || ext === ".jpeg")
    return data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? "image/jpeg" : null;
  if (ext === ".png")
    return data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "image/png" : null;
  if (ext === ".gif")
    return ["GIF87a", "GIF89a"].includes(data.subarray(0, 6).toString("ascii")) ? "image/gif" : null;
  if (ext === ".webp")
    return data.subarray(0, 4).toString("ascii") === "RIFF" &&
      data.subarray(8, 12).toString("ascii") === "WEBP" ? "image/webp" : null;
  // Office files and other supported formats are downloaded as opaque bytes, not executed or rendered as HTML.
  return DOWNLOAD_EXTENSIONS.has(ext) ? "application/octet-stream" : null;
}
