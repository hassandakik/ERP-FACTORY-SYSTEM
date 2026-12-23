// Extracted from ./labelBannersRoutes.ts
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { z } from "zod";
import { emptyBody, emptyQuery, type RequestSchemas } from "../../../lib/validateRequest";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) cb(null, true);
    else cb(new Error("Only JPG, PNG or WEBP images are allowed"));
  },
});

/** Parses the optional "image" upload; a rejected file answers 400 with multer's message. */
export function labelImageUpload(req: Request, res: Response, next: NextFunction) {
  upload.single("image")(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.message });
    next();
  });
}

// Multipart form fields (strings); the handler answers 400 when label or colorHex is missing.
export const createColorInput = {
  query: emptyQuery,
  body: z.strictObject({ label: z.string().optional(), colorHex: z.string().optional(), slug: z.string().optional() }),
} satisfies RequestSchemas;

// Multipart: the banner image is the file; there are no form fields.
export const uploadBannerInput = {
  params: z.strictObject({ slug: z.string().regex(/^[a-z0-9-]+$/) }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function slugify(label: string): string {
  const dashed = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-");
  // Trim edge dashes by index rather than with /^-+|-+$/, which backtracks
  // polynomially on long user-supplied runs of separators.
  let start = 0;
  let end = dashed.length;
  while (start < end && dashed[start] === "-") start++;
  while (end > start && dashed[end - 1] === "-") end--;
  return dashed.slice(start, end).slice(0, 40);
}

export function rowInfo(row: { imageData: string | null; imageUpdatedAt: Date | null }): {
  hasCustom: boolean;
  lastModified: number | null;
} {
  return {
    hasCustom: !!row.imageData,
    lastModified: row.imageUpdatedAt ? row.imageUpdatedAt.getTime() : null,
  };
}

/**
 * Banner artwork is about 1 MB and is requested on every label print. The
 * browser may keep a copy but must ask the server before each use (no-cache);
 * the validator changes whenever the artwork is replaced, and it names the
 * company, so a replaced image or another company's image is never reused.
 */
export const BANNER_REVALIDATE = "private, no-cache";

export function labelBannerEtag(companyId: number, slug: string, imageUpdatedAt: Date | null | undefined) {
  return imageUpdatedAt ? `"banner-${companyId}-${slug}-${imageUpdatedAt.getTime()}"` : null;
}

/** Split a stored "data:<mime>;base64,<data>" banner into its type and bytes. */
const SERVED_BANNER_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/**
 * Stored banners are data URLs. Only the image types an upload accepts are
 * served under their own type; anything else is sent as opaque bytes so a
 * stored value can never be rendered as a document.
 */
export function decodeBannerDataUrl(imageData: string | null | undefined) {
  const match = imageData?.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  return {
    mimeType: SERVED_BANNER_TYPES.has(match[1]) ? match[1] : "application/octet-stream",
    buffer: Buffer.from(match[2], "base64"),
  };
}
