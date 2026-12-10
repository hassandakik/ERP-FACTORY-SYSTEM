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
