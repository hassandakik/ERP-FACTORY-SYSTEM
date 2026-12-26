// Extracted from ./documents.ts
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { factoryShippingContainerRows, factoryShippingContainerDocuments } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { getCompanyId } from "./_helpers";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerShippingContainerDocumentListRoute(app: Express) {
  // ── GET documents for a row ───────────────────────────────────────────────────
  app.get("/api/factory/shipping-container-rows/:id/documents", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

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
      sendHttpError(res, error);
    }
  });
}
