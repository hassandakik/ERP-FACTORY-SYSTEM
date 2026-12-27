import type { RequestHandler, Response } from "express";
import path from "path";

/**
 * Safety net for every route that sends a user-uploaded file back to a browser.
 *
 * Uploaded bytes are served from the application's own origin, so a file the
 * browser renders as a document (HTML, SVG, XML) or loads as a script (JS) would
 * run with the viewer's session and defeat the `script-src 'self'` CSP. This
 * guard runs at the moment headers are written, whatever the route set before:
 *
 * - Only raster images and PDF keep their type and may display inline.
 * - Anything else is sent as `application/octet-stream` with
 *   `Content-Disposition: attachment`, so it can only be downloaded.
 * - `nosniff` stops the browser guessing a script or document type.
 * - A `sandbox` CSP puts any rendered upload in an opaque origin with no
 *   scripts. PDF is exempt because browsers refuse to show PDFs under it.
 *
 * Error responses (non-2xx) and JSON bodies are left untouched.
 */

const INLINE_SAFE_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/bmp",
  "application/pdf",
]);

/** Extensions a browser can run as a script or render as an active document. */
const ACTIVE_CONTENT_EXTENSIONS: ReadonlySet<string> = new Set([
  ".htm",
  ".html",
  ".xhtml",
  ".shtml",
  ".mht",
  ".mhtml",
  ".svg",
  ".svgz",
  ".xml",
  ".xsl",
  ".xslt",
  ".js",
  ".mjs",
  ".cjs",
  ".jsx",
  ".ts",
  ".tsx",
  ".swf",
  ".hta",
]);

const ACTIVE_CONTENT_MIME_PATTERN =
  /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/xml|application\/xml|text\/xsl|application\/xslt\+xml|text\/javascript|application\/javascript|application\/ecmascript|text\/ecmascript|application\/x-javascript|application\/x-shockwave-flash|application\/hta)$/;

const UPLOAD_SANDBOX_CSP = "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'";

export function normaliseMimeType(value: unknown): string {
  return String(value ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
}

export function isInlineSafeUploadMimeType(value: unknown): boolean {
  return INLINE_SAFE_MIME_TYPES.has(normaliseMimeType(value));
}

/**
 * True when an upload's name or declared type is something a browser could
 * execute. Used by multer `fileFilter`s to refuse such files up front.
 */
export function isActiveContentUpload(originalName: string, mimeType: string): boolean {
  const ext = path.extname(String(originalName ?? "")).toLowerCase();
  return ACTIVE_CONTENT_EXTENSIONS.has(ext) || ACTIVE_CONTENT_MIME_PATTERN.test(normaliseMimeType(mimeType));
}

/**
 * The extension to keep on a stored upload: lower-cased, at most ten letters or
 * digits, and never an active-content extension. Anything else is dropped.
 */
export function storedUploadExtension(originalName: string): string {
  const ext = path.extname(String(originalName ?? "")).toLowerCase();
  if (!/^\.[a-z0-9]{1,10}$/.test(ext) || ACTIVE_CONTENT_EXTENSIONS.has(ext)) return "";
  return ext;
}

type MulterFileFilter = (
  req: unknown,
  file: { originalname: string; mimetype: string },
  callback: (error: Error | null, acceptFile?: boolean) => void
) => void;

/** Multer `fileFilter` that refuses HTML, SVG, XML and script uploads. */
export const rejectActiveContentUploads: MulterFileFilter = (_req, file, callback) => {
  if (isActiveContentUpload(file.originalname, file.mimetype)) {
    const error = new Error("This file type is not allowed. Upload an image, PDF or office document instead.");
    (error as Error & { status?: number }).status = 415;
    return callback(error);
  }
  return callback(null, true);
};

/** Rewrites the outgoing headers of a file response so it cannot run as active content. */
export function applyUploadedFileResponseSafety(res: Response): void {
  const mimeType = normaliseMimeType(res.getHeader("Content-Type"));
  if (mimeType === "application/json") return;

  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!INLINE_SAFE_MIME_TYPES.has(mimeType)) {
    res.setHeader("Content-Type", "application/octet-stream");
    const disposition = String(res.getHeader("Content-Disposition") ?? "").trim();
    if (/^attachment\b/i.test(disposition)) {
      // already a download
    } else if (/^inline\b/i.test(disposition)) {
      res.setHeader("Content-Disposition", disposition.replace(/^inline\b/i, "attachment"));
    } else {
      res.setHeader("Content-Disposition", "attachment");
    }
  }
  if (mimeType !== "application/pdf") {
    res.setHeader("Content-Security-Policy", UPLOAD_SANDBOX_CSP);
  }
}

/**
 * Express middleware: applies {@link applyUploadedFileResponseSafety} to every
 * successful response of the routes it is mounted on, just before the headers
 * are written. Mount it ahead of the file-serving routes.
 */
export const uploadedFileResponseGuard: RequestHandler = (_req, res, next) => {
  const originalWriteHead = res.writeHead;
  res.writeHead = function guardedWriteHead(this: Response, ...args: unknown[]) {
    const statusCode = typeof args[0] === "number" ? args[0] : this.statusCode;
    if (statusCode >= 200 && statusCode < 300 && !this.headersSent) {
      applyUploadedFileResponseSafety(this);
    }
    return (originalWriteHead as (...writeHeadArgs: unknown[]) => Response).apply(this, args);
  } as Response["writeHead"];
  next();
};

/**
 * Routes that stream user-uploaded bytes, as `app.use` mount paths (each
 * matches itself and everything below it).
 */
export const UPLOADED_FILE_DOWNLOAD_PATHS: string[] = [
  "/api/factory/uploads",
  "/api/factory/customer-logos",
  "/api/factory/shipping-container-docs",
  "/api/factory/shipping-invoice-docs",
  "/api/chat/attachments",
  "/api/retail/media",
  "/api/tickets/:ticketId/attachments",
];
