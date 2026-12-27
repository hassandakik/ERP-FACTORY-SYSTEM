/**
 * factoryProductsRoutes: FactoryProductImage endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { SQL } from "drizzle-orm";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, NextFunction, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryBaleProductImages } from "@shared/schema";
import { eq, and, asc } from "drizzle-orm";
import { deleteUploadedImage, imageUpload, saveUploadedImage } from "../../../services/uploadedImageStore";
import { validateRequest } from "../../../lib/validateRequest";
import {
  deleteFactoryByIdInput,
  uploadProductImageInput,
} from "../../../services/factory/products/factoryProductSchemas";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { sendBoundedList } from "../../../lib/sqlListPage";

function productImageList(scope: SQL | undefined) {
  return {
    rows: (limit: number, offset: number) =>
      db
        .select()
        .from(factoryBaleProductImages)
        .where(scope)
        .orderBy(
          asc(factoryBaleProductImages.sortOrder),
          asc(factoryBaleProductImages.uploadedAt),
          asc(factoryBaleProductImages.id)
        )
        .limit(limit)
        .offset(offset),
    count: () => db.$count(factoryBaleProductImages, scope),
  };
}

export function registerFactoryProductImageRoutes(app: Express) {
  // ───────────────────────────────────────────────
  // 4. Factory Containers CRUD
  // ───────────────────────────────────────────────

  // ── Bale Product Images ──────────────────────────────────────────────────────
  const productImageUpload = imageUpload(10 * 1024 * 1024, (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) cb(null, true);
    else cb(new Error("Only image files are allowed"));
  });

  app.get("/api/factory/bale-product-images", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const { articleCode } = req.query;
      const conditions = [eq(factoryBaleProductImages.companyId, companyId)];
      if (articleCode) conditions.push(eq(factoryBaleProductImages.articleCode, String(articleCode)));
      const scope = and(...conditions);
      await sendBoundedList(req, res, productImageList(scope));
    } catch (e: unknown) {
      sendHttpError(res, e);
    }
  });

  // Multer runs as middleware so validateRequest sees the parsed form fields.
  function uploadProductImage(req: Request, res: Response, next: NextFunction) {
    productImageUpload.single("image")(req, res, (err) => {
      if (err) return res.status(400).json({ message: getErrorMessage(err) });
      next();
    });
  }

  app.post(
    "/api/factory/bale-product-images",
    requireAuth,
    uploadProductImage,
    validateRequest(uploadProductImageInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        if (!req.file) return res.status(400).json({ message: "No image uploaded" });
        const { articleCode, productId } = req.body;
        if (!articleCode) return res.status(400).json({ message: "articleCode is required" });
        const file = req.file;
        const created = await db.transaction(async (tx) => {
          const stored = await saveUploadedImage(tx, companyId, "product-images", file);
          const [row] = await tx
            .insert(factoryBaleProductImages)
            .values({
              companyId,
              articleCode,
              productId: productId ? parseInt(productId) : null,
              url: `/api/factory/uploads/product-images/${stored}`,
              fileName: file.originalname,
              sortOrder: 0,
            })
            .returning();
          return row;
        });
        res.json(created);
      } catch (e: unknown) {
        sendHttpError(res, e);
      }
    }
  );

  app.delete(
    "/api/factory/bale-product-images/:id",
    requireAuth,
    validateRequest(deleteFactoryByIdInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: "Invalid id" });
        const [img] = await db
          .select()
          .from(factoryBaleProductImages)
          .where(and(eq(factoryBaleProductImages.id, id), eq(factoryBaleProductImages.companyId, companyId)));
        if (!img) return res.status(404).json({ message: "Image not found" });
        const filename = img.url.split("/").pop();
        await db.transaction(async (tx) => {
          await tx
            .delete(factoryBaleProductImages)
            .where(and(eq(factoryBaleProductImages.id, id), eq(factoryBaleProductImages.companyId, companyId)));
          if (filename) await deleteUploadedImage(tx, companyId, "product-images", filename);
        });
        res.json({ ok: true });
      } catch (e: unknown) {
        sendHttpError(res, e);
      }
    }
  );
}
