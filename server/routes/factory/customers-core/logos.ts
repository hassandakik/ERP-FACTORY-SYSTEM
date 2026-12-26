/**
 * factoryCustomersRoutes: FactoryCustomerLogo endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, NextFunction, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { customers, customerLogos } from "@shared/schema";
import { eq, and, asc } from "drizzle-orm";
import { imageUpload, saveUploadedImage, sendUploadedImage } from "../../../services/uploadedImageStore";
import { z } from "zod";
import {
  emptyBody,
  emptyQuery,
  stringIdParams,
  validateRequest,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

// Multipart form fields arrive as strings after multer; a request that is not
// multipart reaches the handler without a body and gets "No image uploaded".
const uploadLogoInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ name: z.string().optional() })]),
} satisfies RequestSchemas;

const renameLogoInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({ name: z.string().nullable().optional() }),
} satisfies RequestSchemas;

const deleteLogoInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerFactoryCustomerLogoRoutes(app: Express) {
  // ── Customer Logos ──────────────────────────────────────────────────────────

  const customerLogoUpload = imageUpload(500 * 1024, (_req, file, cb) => {
    if (["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)) cb(null, true);
    else cb(new Error("Only PNG, JPG and WEBP images are allowed"));
  });

  app.get("/api/factory/customers/:id/logos", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const customerId = parseInt(req.params.id);
      if (isNaN(customerId)) return res.status(400).json({ message: "Invalid customer ID" });
      const logos = await db
        .select()
        .from(customerLogos)
        .where(
          and(
            eq(customerLogos.companyId, companyId),
            eq(customerLogos.customerId, customerId),
            eq(customerLogos.active, true)
          )
        )
        .orderBy(asc(customerLogos.createdAt));
      res.json(logos);
    } catch (e: unknown) {
      sendHttpError(res, e);
    }
  });

  // Runs multer before validateRequest so the form fields can be checked.
  function customerLogoUploadStep(req: Request, res: Response, next: NextFunction) {
    customerLogoUpload.single("image")(req, res, (err) => {
      if (err) return res.status(400).json({ message: err.message });
      next();
    });
  }

  app.post(
    "/api/factory/customers/:id/logos",
    requireAuth,
    customerLogoUploadStep,
    validateRequest(uploadLogoInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        if (!req.file) return res.status(400).json({ message: "No image uploaded" });
        const customerId = parseInt(req.params.id);
        if (isNaN(customerId)) return res.status(400).json({ message: "Invalid customer ID" });
        const [cust] = await db
          .select({ id: customers.id })
          .from(customers)
          .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)));
        if (!cust) return res.status(404).json({ message: "Customer not found" });
        const file = req.file;
        const name = ((req.body.name || file.originalname.replace(/\.[^.]+$/, "")) as string).substring(0, 100);
        const logo = await db.transaction(async (tx) => {
          const filePath = await saveUploadedImage(tx, companyId, "customer-logos", file);
          const [row] = await tx
            .insert(customerLogos)
            .values({ companyId, customerId, name, filePath, mimeType: file.mimetype, active: true })
            .returning();
          return row;
        });
        res.status(201).json(logo);
      } catch (e: unknown) {
        sendHttpError(res, e);
      }
    }
  );

  app.patch(
    "/api/factory/customer-logos/:id",
    requireAuth,
    validateRequest(renameLogoInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const logoId = parseInt(req.params.id);
        if (isNaN(logoId)) return res.status(400).json({ message: "Invalid logo ID" });
        const [existing] = await db
          .select()
          .from(customerLogos)
          .where(and(eq(customerLogos.id, logoId), eq(customerLogos.companyId, companyId)));
        if (!existing) return res.status(404).json({ message: "Logo not found" });
        const { name } = req.body;
        if (!name || !name.trim()) return res.status(400).json({ message: "Name is required" });
        const [updated] = await db
          .update(customerLogos)
          .set({ name: name.trim().substring(0, 100), updatedAt: new Date() })
          .where(eq(customerLogos.id, logoId))
          .returning();
        res.json(updated);
      } catch (e: unknown) {
        sendHttpError(res, e);
      }
    }
  );

  app.delete(
    "/api/factory/customer-logos/:id",
    requireAuth,
    validateRequest(deleteLogoInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const logoId = parseInt(req.params.id);
        if (isNaN(logoId)) return res.status(400).json({ message: "Invalid logo ID" });
        const [existing] = await db
          .select()
          .from(customerLogos)
          .where(and(eq(customerLogos.id, logoId), eq(customerLogos.companyId, companyId)));
        if (!existing) return res.status(404).json({ message: "Logo not found" });
        const [updated] = await db
          .update(customerLogos)
          .set({ active: false, updatedAt: new Date() })
          .where(eq(customerLogos.id, logoId))
          .returning();
        res.json(updated);
      } catch (e: unknown) {
        sendHttpError(res, e);
      }
    }
  );

  app.get("/api/factory/customer-logos/:id/image", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const logoId = parseInt(req.params.id);
      if (isNaN(logoId)) return res.status(400).json({ message: "Invalid logo ID" });
      const [logo] = await db
        .select()
        .from(customerLogos)
        .where(and(eq(customerLogos.id, logoId), eq(customerLogos.companyId, companyId)));
      if (!logo) return res.status(404).json({ message: "Logo not found" });
      res.setHeader("Cache-Control", "private, max-age=86400");
      await sendUploadedImage(res, companyId, "customer-logos", logo.filePath);
    } catch (e: unknown) {
      sendHttpError(res, e);
    }
  });

  // CUSTOMER PROFORMAS CRUD
  // ───────────────────────────────────────────────
}
