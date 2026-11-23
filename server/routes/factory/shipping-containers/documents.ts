/**
 * factoryShippingContainerRoutes: ShippingContainerDocument endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryShippingContainerRows } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import path from "path";
import fs from "fs";
import { getCompanyId, safeDownloadName } from "./_helpers";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import * as schemas from "./shippingContainerRouteSchemas";
import { registerShippingContainerDocumentRoutesStep1 } from "./registerShippingContainerDocumentRoutesStep1";
import { registerShippingContainerDocumentRoutesStep2 } from "./registerShippingContainerDocumentRoutesStep2";

export function registerShippingContainerDocumentRoutes(app: Express) {
  registerShippingContainerDocumentRoutesStep1(app);

  registerShippingContainerDocumentRoutesStep2(app);

  // ── DELETE shipping-company invoice ───────────────────────────────────────────
  app.delete(
    "/api/factory/shipping-container-rows/:id/shipping-invoice",
    requireAuth,
    validateRequest(schemas.shippingRowNoBodyInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const { id } = validatedInput(req, schemas.shippingRowNoBodyInput).params;

        const [row] = await db
          .select({
            id: factoryShippingContainerRows.id,
            fileName: factoryShippingContainerRows.shippingInvoiceFileName,
          })
          .from(factoryShippingContainerRows)
          .where(and(eq(factoryShippingContainerRows.id, id), eq(factoryShippingContainerRows.companyId, companyId)));
        if (!row) return res.status(404).json({ message: "Row not found" });

        // Remove disk cache (non-fatal)
        if (row.fileName) {
          try {
            const base = path.resolve(process.cwd(), "uploads", "shipping-invoice-docs");
            const target = path.resolve(base, row.fileName);
            const relative = path.relative(base, target);
            if (relative.startsWith("..") || path.isAbsolute(relative))
              return res.status(400).json({ message: "Invalid file path" });
            if (fs.existsSync(target)) fs.unlinkSync(target);
          } catch {
            // Failure here is non-fatal and the surrounding flow continues deliberately.
          }
        }

        await db
          .update(factoryShippingContainerRows)
          .set({
            shippingInvoiceFileName: null,
            shippingInvoiceOriginalName: null,
            shippingInvoiceFileUrl: null,
            shippingInvoiceFileData: null,
            shippingInvoiceFileType: null,
            updatedAt: new Date(),
          })
          .where(eq(factoryShippingContainerRows.id, id));

        res.json({ ok: true });
      } catch (error: unknown) {
        logger.error("Error deleting shipping invoice:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // ── GET serve shipping-company invoice file ───────────────────────────────────
  app.get("/api/factory/shipping-invoice-docs/:filename", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      const filename = req.params.filename;

      // Path traversal guard (applied before any I/O)
      const base = path.resolve(process.cwd(), "uploads", "shipping-invoice-docs");
      const diskPath = path.resolve(base, filename);
      const relative = path.relative(base, diskPath);
      if (relative.startsWith("..") || path.isAbsolute(relative)) {
        return res.status(400).json({ message: "Invalid filename" });
      }

      // A. Query DB first — ownership must be verified before serving any file
      const [row] = await db
        .select({
          shippingInvoiceFileData: factoryShippingContainerRows.shippingInvoiceFileData,
          shippingInvoiceFileType: factoryShippingContainerRows.shippingInvoiceFileType,
          shippingInvoiceOriginalName: factoryShippingContainerRows.shippingInvoiceOriginalName,
          companyId: factoryShippingContainerRows.companyId,
        })
        .from(factoryShippingContainerRows)
        .where(eq(factoryShippingContainerRows.shippingInvoiceFileName, filename));

      // B. No DB row → 404
      if (!row) return res.status(404).json({ message: "File not found" });
      // C. Company mismatch → 403
      if (row.companyId !== companyId) return res.status(403).json({ message: "Forbidden" });

      // D. Serve from disk cache if available
      if (fs.existsSync(diskPath)) return res.sendFile(diskPath);

      // E. Fall back to DB data
      if (!row.shippingInvoiceFileData) return res.status(404).json({ message: "File data unavailable" });

      const buffer = Buffer.from(row.shippingInvoiceFileData, "base64");
      if (row.shippingInvoiceFileType) res.setHeader("Content-Type", row.shippingInvoiceFileType);
      res.setHeader("Content-Disposition", `inline; filename="${safeDownloadName(row.shippingInvoiceOriginalName)}"`);
      res.send(buffer);
    } catch (error: unknown) {
      logger.error("Error serving shipping invoice:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // ── POST cleanup ghost document records ──────────────────────────────────────
  // Admin/dev utility: removes rows with no real file content.
  app.post(
    "/api/factory/shipping-container-docs/cleanup-ghosts",
    requireAuth,
    validateRequest(schemas.cleanupGhostDocsInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const result = await db.execute(sql`
        DELETE FROM factory_shipping_container_documents
        WHERE company_id = ${companyId}
          AND (file_name IS NULL OR file_name = '' OR file_name = '-')
          AND file_data IS NULL
          AND (file_url IS NULL OR file_url = '' OR file_url = '-')
      `);

        const removed = result.rowCount ?? 0;
        res.json({ success: true, removed });
      } catch (error: unknown) {
        logger.error("Error cleaning up ghost documents:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}
