import type { Express, Request, Response, RequestHandler } from "express";
/**
 * labelBannersRoutes.ts
 * Manages label banner color slots — both the color metadata (DB) and the
 * custom banner images (stored in the database as base64 data URLs).
 *
 * Strategy:
 *  - The tenant-scoped factory_label_design_colors table owns each banner.
 *  - The image_data column is the sole source of banner artwork.
 *  - GET /labels/hmd-:slug.jpg streams the uploaded image or returns 404.
 *  - No bundled banner images or default image fallbacks are permitted.
 */

import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { factoryLabelDesignColors as labelDesignColors } from "@shared/schema";
import { eq } from "drizzle-orm";
import { requireRole } from "../../../auth";
import { z } from "zod";
import {
  emptyBody,
  emptyQuery,
  stringParam,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import {
  BANNER_REVALIDATE,
  createColorInput,
  decodeBannerDataUrl,
  labelBannerEtag,
  labelImageUpload,
  rowInfo,
  slugify,
  uploadBannerInput,
} from "./labelBannersRoutesHelpers";

import {
  companyColor,
  ensureDefaultLabelColor,
  isDefaultLabelColor,
  labelBannerImageVersion,
  listCompanyLabelColors,
  readLabelBannerImage,
} from "../../../services/factory/companyLabelColors";

const requireBannerEditor = () => requireRole("Admin", "Developer");

function pinnedCompany(req: Request): number {
  return (
    req._activeCompanyPermissionContext?.companyId ?? req.session.factoryCompanyId ?? req.session.currentCompanyId ?? 0
  );
}

const slugParams = z.strictObject({ slug: stringParam });
const updateColorInput = {
  params: slugParams,
  query: emptyQuery,
  body: z.strictObject({ label: z.string().optional(), colorHex: z.string().optional() }),
} satisfies RequestSchemas;
const deleteSlugInput = { params: slugParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerLabelBannersRoutes(app: Express, requireAuth: RequestHandler) {
  // ── Serve only uploaded banner artwork ──────────────────────────────────────
  app.get("/labels/hmd-:slug.jpg", requireAuth, async (req: Request, res: Response) => {
    const { slug } = req.params;
    const companyId = req._activeCompanyPermissionContext?.companyId ?? req.session.currentCompanyId ?? 0;
    res.setHeader("Cache-Control", "no-store");
    if (!companyId || (req.query.c !== undefined && req.query.c !== String(companyId))) return res.status(404).end();
    if (!/^[a-z0-9-]+$/.test(slug)) return res.status(404).end();
    try {
      const current = labelBannerEtag(companyId, slug, await labelBannerImageVersion(companyId, slug));
      if (current && req.headers["if-none-match"] === current) {
        res.setHeader("Cache-Control", BANNER_REVALIDATE);
        res.setHeader("ETag", current);
        return res.status(304).end();
      }
      const row = await readLabelBannerImage(companyId, slug);
      const image = decodeBannerDataUrl(row?.imageData);
      if (image) {
        // The slug is mutable even when a caller supplies an old timestamp, so
        // a stored copy is only reused after the server confirms it is current.
        const etag = labelBannerEtag(companyId, slug, row?.imageUpdatedAt);
        res.setHeader("Cache-Control", etag ? BANNER_REVALIDATE : "no-store");
        if (etag) res.setHeader("ETag", etag);
        res.setHeader("Content-Type", image.mimeType);
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Length", image.buffer.length);
        return res.end(image.buffer);
      }
    } catch (error) {
      logger.warn("[LabelBanners] Unable to read banner image", { error });
      res.setHeader("Cache-Control", "no-store");
      return res.status(503).end();
    }
    return res.status(404).end();
  });

  app.get("/api/factory/label-design-colors", requireAuth, async (req: Request, res: Response) => {
    const companyId = pinnedCompany(req);
    if (!companyId) return res.status(403).json({ message: "No active Factory company" });
    try {
      res.setHeader("Cache-Control", "private, no-store");
      return res.json(await listCompanyLabelColors(companyId));
    } catch (e: unknown) {
      return res.status(500).json({ message: getErrorMessage(e) });
    }
  });

  app.get("/api/factory/label-banners", requireAuth, async (req: Request, res: Response) => {
    const companyId = pinnedCompany(req);
    if (!companyId) return res.status(403).json({ message: "No active Factory company" });
    try {
      const colors = await listCompanyLabelColors(companyId);
      res.setHeader("Cache-Control", "private, no-store");
      return res.json(colors.map(({ slug, hasCustom, lastModified }) => ({ slot: slug, hasCustom, lastModified })));
    } catch (e: unknown) {
      return res.status(500).json({ message: getErrorMessage(e) });
    }
  });

  // ── POST /api/factory/label-design-colors — create new color (+ image) ─────
  app.post(
    "/api/factory/label-design-colors",
    requireAuth,
    requireBannerEditor(),
    labelImageUpload,
    validateRequest(createColorInput),
    async (req: Request, res: Response) => {
      const companyId = pinnedCompany(req);
      if (!companyId) return res.status(403).json({ message: "No active Factory company" });
      const { label, colorHex, slug: slugOverride } = validatedInput(req, createColorInput).body;
      if (!label || !colorHex) {
        return res.status(400).json({ message: "label and colorHex are required" });
      }

      const slug = slugOverride ? String(slugOverride).toLowerCase().trim() : slugify(String(label));
      if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
        return res.status(400).json({ message: "Invalid slug — use lowercase letters, digits and hyphens only" });
      }

      try {
        const existing = await db
          .select({ id: labelDesignColors.id })
          .from(labelDesignColors)
          .where(companyColor(companyId, slug));
        if (existing.length > 0 || isDefaultLabelColor(slug)) {
          return res.status(409).json({ message: `A color with slug "${slug}" already exists` });
        }

        const all = await db
          .select({ sortOrder: labelDesignColors.sortOrder })
          .from(labelDesignColors)
          .where(eq(labelDesignColors.companyId, companyId));
        const nextOrder = Math.max(5, ...all.map((slot) => slot.sortOrder)) + 1;

        let imageData: string | undefined;
        let imageUpdatedAt: Date | undefined;
        if (req.file) {
          imageData = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
          imageUpdatedAt = new Date();
        }

        const [row] = await db
          .insert(labelDesignColors)
          .values({
            companyId,
            slug,
            label: String(label),
            colorHex: String(colorHex),
            sortOrder: nextOrder,
            isDefault: false,
            ...(imageData ? { imageData, imageUpdatedAt } : {}),
          })
          .onConflictDoNothing({ target: [labelDesignColors.companyId, labelDesignColors.slug] })
          .returning();
        if (!row) return res.status(409).json({ message: `A color with slug "${slug}" already exists` });

        res.json({ ...row, imageData: undefined, ...rowInfo(row) });
      } catch (e: unknown) {
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  // ── PATCH /api/factory/label-design-colors/:slug — update label and/or hex ─
  app.patch(
    "/api/factory/label-design-colors/:slug",
    requireAuth,
    requireBannerEditor(),
    validateRequest(updateColorInput),
    async (req: Request, res: Response) => {
      const companyId = pinnedCompany(req);
      if (!companyId) return res.status(403).json({ message: "No active Factory company" });
      const { params, body } = validatedInput(req, updateColorInput);
      const { slug } = params;
      const { label, colorHex } = body;
      if (!label && !colorHex) return res.status(400).json({ message: "Nothing to update" });

      try {
        await ensureDefaultLabelColor(companyId, slug);
        const updates: Record<string, string> = {};
        if (label) updates.label = String(label);
        if (colorHex) updates.colorHex = String(colorHex);

        const [updated] = await db
          .update(labelDesignColors)
          .set(updates)
          .where(companyColor(companyId, slug))
          .returning();
        if (!updated) return res.status(404).json({ message: "Color not found" });
        res.json({ ...updated, imageData: undefined, ...rowInfo(updated) });
      } catch (e: unknown) {
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  // ── DELETE /api/factory/label-design-colors/:slug — remove custom color ────
  app.delete(
    "/api/factory/label-design-colors/:slug",
    requireAuth,
    requireBannerEditor(),
    validateRequest(deleteSlugInput),
    async (req: Request, res: Response) => {
      const companyId = pinnedCompany(req);
      if (!companyId) return res.status(403).json({ message: "No active Factory company" });
      const { slug } = validatedInput(req, deleteSlugInput).params;
      try {
        if (isDefaultLabelColor(slug)) return res.status(400).json({ message: "Built-in colors cannot be deleted" });
        const [row] = await db.select().from(labelDesignColors).where(companyColor(companyId, slug));
        if (!row) return res.status(404).json({ message: "Color not found" });
        if (row.isDefault) return res.status(400).json({ message: "Built-in colors cannot be deleted" });

        await db.delete(labelDesignColors).where(companyColor(companyId, slug));
        res.json({ ok: true });
      } catch (e: unknown) {
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  // ── POST /api/factory/label-banners/:slug — upload/replace banner image ────
  app.post(
    "/api/factory/label-banners/:slug",
    requireAuth,
    requireBannerEditor(),
    labelImageUpload,
    validateRequest(uploadBannerInput),
    async (req: Request, res: Response) => {
      const companyId = pinnedCompany(req);
      if (!companyId) return res.status(403).json({ message: "No active Factory company" });
      const { slug } = validatedInput(req, uploadBannerInput).params;
      if (!req.file) return res.status(400).json({ message: "No image uploaded" });

      try {
        await ensureDefaultLabelColor(companyId, slug);
        const rows = await db
          .select({ id: labelDesignColors.id })
          .from(labelDesignColors)
          .where(companyColor(companyId, slug));
        if (rows.length === 0) return res.status(404).json({ message: "Color not found" });

        const imageData = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
        const imageUpdatedAt = new Date();

        await db.update(labelDesignColors).set({ imageData, imageUpdatedAt }).where(companyColor(companyId, slug));

        logger.info(`[LabelBanners] "${slug}" updated in DB (${req.file.size} bytes)`);
        res.json({ slot: slug, hasCustom: true, lastModified: imageUpdatedAt.getTime() });
      } catch (e: unknown) {
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );

  // ── DELETE /api/factory/label-banners/:slug — clear uploaded image ──────
  app.delete(
    "/api/factory/label-banners/:slug",
    requireAuth,
    requireBannerEditor(),
    validateRequest(deleteSlugInput),
    async (req: Request, res: Response) => {
      const companyId = pinnedCompany(req);
      if (!companyId) return res.status(403).json({ message: "No active Factory company" });
      const { slug } = validatedInput(req, deleteSlugInput).params;
      try {
        await db
          .update(labelDesignColors)
          .set({ imageData: null, imageUpdatedAt: null })
          .where(companyColor(companyId, slug));
        logger.info(`[LabelBanners] "${slug}" image cleared`);
        res.json({ slot: slug, hasCustom: false, lastModified: null });
      } catch (e: unknown) {
        res.status(500).json({ message: getErrorMessage(e) });
      }
    }
  );
}
