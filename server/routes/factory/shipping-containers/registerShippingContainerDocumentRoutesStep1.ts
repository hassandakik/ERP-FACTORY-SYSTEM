// Extracted from ./documents.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryShippingContainerRows, factoryShippingContainerDocuments } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import path from "path";
import fs from "fs";
import { getCompanyId, scrUpload } from "./_helpers";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import * as schemas from "./shippingContainerRouteSchemas";

export function registerShippingContainerDocumentRoutesStep1(app: Express) {
  // ── GET documents for a row ───────────────────────────────────────────────────
  app.get("/api/factory/shipping-container-rows/:id/documents", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getCompanyId(req);
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });

      const [row] = await db
        .select({ id: factoryShippingContainerRows.id })
        .from(factoryShippingContainerRows)
        .where(and(eq(factoryShippingContainerRows.id, id), eq(factoryShippingContainerRows.companyId, companyId)));
      if (!row) return res.status(404).json({ message: "Row not found" });

      const allDocs = await db
        .select({
          id: factoryShippingContainerDocuments.id,
          scrId: factoryShippingContainerDocuments.scrId,
          displayName: factoryShippingContainerDocuments.displayName,
          fileName: factoryShippingContainerDocuments.fileName,
          originalName: factoryShippingContainerDocuments.originalName,
          fileUrl: factoryShippingContainerDocuments.fileUrl,
          fileType: factoryShippingContainerDocuments.fileType,
          fileSize: factoryShippingContainerDocuments.fileSize,
          uploadedBy: factoryShippingContainerDocuments.uploadedBy,
          uploadedAt: factoryShippingContainerDocuments.uploadedAt,
          hasFileData: factoryShippingContainerDocuments.fileData,
          // fileData full content intentionally excluded — large blob not needed for listing
        })
        .from(factoryShippingContainerDocuments)
        .where(
          and(
            eq(factoryShippingContainerDocuments.scrId, id),
            eq(factoryShippingContainerDocuments.companyId, companyId)
          )
        )
        .orderBy(factoryShippingContainerDocuments.uploadedAt);

      // Ghost detection: a doc is a ghost if it has no stored file_data.
      // file_data is the source of truth — disk is ephemeral and cannot be relied upon.
      // A row with file_data IS NULL was created before DB storage was added and
      // cannot be served. Any row with blank/dash fileName or missing display name
      // is also a ghost.
      function detectGhost(doc: (typeof allDocs)[0], hasFileData: string | null): boolean {
        if (!hasFileData || hasFileData.trim() === "") return true;
        const fn = (doc.fileName ?? "").trim();
        if (!fn || fn === "-") return true;
        const noName =
          (!doc.originalName || doc.originalName.trim() === "") && (!doc.displayName || doc.displayName.trim() === "");
        if (noName) return true;
        return false;
      }

      const docs = allDocs.map(({ hasFileData, ...doc }) => {
        const ghost = detectGhost({ ...doc, hasFileData } as (typeof allDocs)[0], hasFileData);
        if (ghost) {
          return {
            ...doc,
            isGhost: true,
            displayName: "Broken record",
            originalName: "",
            fileType: null,
            fileSize: null,
            uploadedBy: null,
          };
        }
        return { ...doc, isGhost: false };
      });

      res.json(docs);
    } catch (error: unknown) {
      logger.error("Error fetching documents:", { error: error });
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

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

        const [row] = await db
          .select({ id: factoryShippingContainerRows.id })
          .from(factoryShippingContainerRows)
          .where(and(eq(factoryShippingContainerRows.id, id), eq(factoryShippingContainerRows.companyId, companyId)));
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

        const username: string | null = req.session.username || req.session.email || req.session.name || null;

        const [doc] = await db
          .insert(factoryShippingContainerDocuments)
          .values({
            companyId,
            scrId: id,
            displayName,
            fileName: generatedFilename,
            originalName: req.file.originalname,
            fileUrl,
            fileType: req.file.mimetype,
            fileSize: req.file.size,
            fileData,
            uploadedBy: username,
          })
          .returning({
            id: factoryShippingContainerDocuments.id,
            scrId: factoryShippingContainerDocuments.scrId,
            displayName: factoryShippingContainerDocuments.displayName,
            fileName: factoryShippingContainerDocuments.fileName,
            originalName: factoryShippingContainerDocuments.originalName,
            fileUrl: factoryShippingContainerDocuments.fileUrl,
            fileType: factoryShippingContainerDocuments.fileType,
            fileSize: factoryShippingContainerDocuments.fileSize,
            uploadedBy: factoryShippingContainerDocuments.uploadedBy,
            uploadedAt: factoryShippingContainerDocuments.uploadedAt,
          });

        if (!doc || !doc.id || !doc.fileName || !doc.fileUrl) {
          return res.status(500).json({ message: "Upload failed: database did not return a valid document record" });
        }

        res.json({ ...doc, isGhost: false });
      } catch (error: unknown) {
        logger.error("Error uploading document:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
