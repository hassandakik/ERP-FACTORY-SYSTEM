import type { Request } from "express";

export function normalizeArabicName(req: Request) {
  return typeof req.body.nameAr === "string" ? req.body.nameAr.trim() || null : null;
}

export function hasArabicName(req: Request) {
  return typeof req.body.nameAr === "string" ? req.body.nameAr.trim() || null : null;
}

export function matchesProductRoute(req: Request, method: string, path: string) {
  return req.body && method === "POST" && path === "/categories";
}

export function applyArabicName(req: Request) {
  if (Object.prototype.hasOwnProperty.call(req.body, "descriptionEn"))
    req.body.description = typeof req.body.descriptionEn === "string" ? req.body.descriptionEn.trim() || null : null;
}

export function applyEnglishName(
  req: Request,
  productArabic: { nameAr?: string | null; descriptionAr?: string | null }
) {
  if (typeof req.body.nameEn === "string" && req.body.nameEn.trim()) req.body.name = req.body.nameEn.trim();
  if (Object.prototype.hasOwnProperty.call(req.body, "nameAr"))
    productArabic.nameAr = typeof req.body.nameAr === "string" ? req.body.nameAr.trim() || null : null;
  if (Object.prototype.hasOwnProperty.call(req.body, "descriptionAr"))
    productArabic.descriptionAr =
      typeof req.body.descriptionAr === "string" ? req.body.descriptionAr.trim() || null : null;
}
