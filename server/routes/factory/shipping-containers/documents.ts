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
import { factoryShippingContainerRows, factoryShippingContainerDocuments } from "@shared/schema";
import { eq } from "drizzle-orm";
import path from "path";
import fs from "fs";
import { getCompanyId, safeDownloadName, scrUpload } from "./_helpers";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import * as schemas from "./shippingContainerRouteSchemas";
import { registerShippingContainerDocumentListRoute } from "./registerShippingContainerDocumentListRoute";
import { registerShippingContainerGhostDocumentCleanupRoute } from "./registerShippingContainerGhostDocumentCleanupRoute";
import { respondWithSavedShippingContainerDocument } from "./documentsSteps";
import * as queries from "./documentsQueries";

export function registerShippingContainerDocumentRoutes(app: Express) {
  registerShippingContainerDocumentListRoute(app);

  // ── POST upload document ──────────────────────────────────────────────────────
  app.post(
    "/api/factory/shipping-container-rows/:id/documents",
    requireAuth,
    scrUpload,
    validateRequest(schemas.uploadShippingRowDocumentInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const { id } = validatedInput(req, schemas.uploadShippingRowDocumentInput).params;
        if (!req.file) return res.status(400).json({ message: "No file uploaded" });
        if (!req.file.buffer || req.file.buffer.length === 0) {
          return res.status(400).json({ message: "Uploaded file is empty" });
        }
        if (!req.file.originalname || req.file.originalname.trim() === "") {
          return res.status(400).json({ message: "File name is required" });
        }

        const [row] = await queries.selectOwnedShippingContainerRow(companyId, id);
        if (!row) return res.status(404).json({ message: "Row not found" });

        const displayName: string =
          (req.body.displayName as string)?.trim() || req.file.originalname.replace(/\.[^.]+$/, "");
        const ext = path.extname(req.file.originalname);
        const generatedFilename = `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
        if (!generatedFilename || generatedFilename.trim() === "") {
          return res.status(400).json({ message: "Failed to generate file name" });
        }
        const fileUrl = `/api/factory/shipping-container-docs/${generatedFilename}`;
        const fileData = req.file.buffer.toString("base64");
        if (!fileData || fileData.trim() === "") {
          return res.status(400).json({ message: "Failed to encode file data" });
        }

        // Disk cache (non-fatal — DB is source of truth)
        try {
          const dir = path.join(process.cwd(), "uploads", "shipping-container-docs");
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, generatedFilename), req.file.buffer);
        } catch (e) {
          logger.warn("Shipping container doc disk cache write failed (non-fatal):", { error: e });
        }

        const saved = { companyId, id, displayName, generatedFilename, fileUrl, fileData, file: req.file };
        return await respondWithSavedShippingContainerDocument(req, res, saved);
      } catch (error: unknown) {
        logger.error("Error uploading document:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  // ── DELETE document ───────────────────────────────────────────────────────────
  app.delete(
    "/api/factory/shipping-container-rows/:id/documents/:docId",
    requireAuth,
    validateRequest(schemas.deleteShippingRowDocumentInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });

        const { id, docId } = validatedInput(req, schemas.deleteShippingRowDocumentInput).params;

        // Verify ownership through both tables in one query
        const [doc] = await queries.selectOwnedShippingContainerDocument(companyId, id, docId);
        if (!doc) return res.status(404).json({ message: "Document not found" });

        await db.delete(factoryShippingContainerDocuments).where(eq(factoryShippingContainerDocuments.id, docId));

        // Remove disk cache (non-fatal) — skip if fileName is blank/ghost
        if (doc.fileName && doc.fileName.trim() !== "" && doc.fileName.trim() !== "-") {
          try {
            const diskPath = path.join(process.cwd(), "uploads", "shipping-container-docs", doc.fileName);
            if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
          } catch {
            // Failure here is non-fatal and the surrounding flow continues deliberately.
          }
        }

        res.json({ success: true, deletedId: docId });
      } catch (error: unknown) {
        logger.error("Error deleting document:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  // ── GET serve document file ───────────────────────────────────────────────────
  app.get("/api/factory/shipping-container-docs/:filename", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const filename = req.params.filename;

      // Path traversal guard (applied before any I/O)
      const base = path.resolve(process.cwd(), "uploads", "shipping-container-docs");
      const target = path.resolve(base, filename);
      const relative = path.relative(base, target);
      if (relative.startsWith("..") || path.isAbsolute(relative))
        return res.status(400).json({ message: "Invalid filename" });

      // A. Query DB first — ownership must be verified before serving any file
      const [docRow] = await queries.selectShippingContainerDocumentFile(filename);

      // B. No DB row → 404
      if (!docRow)
        return res.status(404).json({
          message:
            "File not found. This file may have been uploaded on a different server instance and is no longer available. Please delete and re-upload the document.",
        });
      // C. Company mismatch → 403
      if (docRow.companyId !== companyId) return res.status(403).json({ message: "Forbidden" });

      // D. Serve from disk cache if available
      if (fs.existsSync(target)) return res.sendFile(target);

      // E. Fall back to DB base64 data
      if (!docRow.fileData)
        return res.status(404).json({
          message:
            "File content is not stored in the database. This document was uploaded before cloud storage was enabled. Please delete and re-upload the file.",
        });

      const buffer = Buffer.from(docRow.fileData, "base64");
      const ct = docRow.fileType || "application/octet-stream";
      res.setHeader("Content-Type", ct);
      const isInline = ct.startsWith("image/") || ct === "application/pdf";
      const disposition = isInline ? "inline" : "attachment";
      res.setHeader("Content-Disposition", `${disposition}; filename="${safeDownloadName(docRow.originalName)}"`);
      res.send(buffer);
    } catch (error: unknown) {
      logger.error("Error serving document:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // ── POST upload shipping-company invoice ──────────────────────────────────────
  app.post(
    "/api/factory/shipping-container-rows/:id/shipping-invoice",
    requireAuth,
    scrUpload,
    validateRequest(schemas.uploadShippingInvoiceInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const { id } = validatedInput(req, schemas.uploadShippingInvoiceInput).params;
        if (!req.file) return res.status(400).json({ message: "No file uploaded" });

        const [row] = await queries.selectOwnedShippingContainerRow(companyId, id);
        if (!row) return res.status(404).json({ message: "Row not found" });

        const ext = path.extname(req.file.originalname);
        const generatedFilename = `si-${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
        const fileUrl = `/api/factory/shipping-invoice-docs/${generatedFilename}`;
        const fileData = req.file.buffer.toString("base64");

        // Disk cache (non-fatal)
        try {
          const dir = path.join(process.cwd(), "uploads", "shipping-invoice-docs");
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, generatedFilename), req.file.buffer);
        } catch (e) {
          logger.warn("Shipping invoice disk cache write failed (non-fatal):", { error: e });
        }

        await db
          .update(factoryShippingContainerRows)
          .set({
            shippingInvoiceFileName: generatedFilename,
            shippingInvoiceOriginalName: req.file.originalname,
            shippingInvoiceFileUrl: fileUrl,
            shippingInvoiceFileData: fileData,
            shippingInvoiceFileType: req.file.mimetype,
            updatedAt: new Date(),
          })
          .where(eq(factoryShippingContainerRows.id, id));

        res.json({ fileUrl, originalName: req.file.originalname, fileType: req.file.mimetype });
      } catch (error: unknown) {
        logger.error("Error uploading shipping invoice:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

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

        const [row] = await queries.selectOwnedShippingInvoiceFileName(companyId, id);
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

        await queries.clearShippingInvoiceFile(id);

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
      const [row] = await queries.selectShippingInvoiceFile(filename);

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

  registerShippingContainerGhostDocumentCleanupRoute(app);
}
