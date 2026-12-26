import { contentDisposition } from "../../../lib/contentDisposition";
import { type ShippingZipEntry, buildShippingZipBuffer } from "./shippingZipBuffer";
export { buildShippingZipBuffer } from "./shippingZipBuffer";
/**
 * factoryShippingContainerRoutes: ShippingZipPackage endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";

import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import {
  customerOrders,
  customers,
  factoryShippingContainerRows,
  factoryShippingContainerDocuments,
} from "@shared/schema";
import { eq, and, inArray } from "drizzle-orm";
import path from "path";
import fs from "fs";

import { fetchInternalBuffer, getCompanyId } from "./_helpers";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerShippingZipPackageRoutes(app: Express) {
  // ── GET download ZIP package ──────────────────────────────────────────────────
  app.get("/api/factory/shipping-container-rows/:id/zip-package", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = getCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid id" });

      const fileIds: string[] = getFileIds(req);
      if (fileIds.length === 0) return res.status(400).json({ message: "No files selected" });

      const [row] = await db
        .select({
          id: factoryShippingContainerRows.id,
          customerOrderId: factoryShippingContainerRows.customerOrderId,
          invoiceNumber: customerOrders.invoiceNumber,
          customerId: customerOrders.customerId,
          clientName: customers.legalName,
          containerNumber: customerOrders.containerNumber,
          destination: customerOrders.destination,
        })
        .from(factoryShippingContainerRows)
        .innerJoin(customerOrders, eq(factoryShippingContainerRows.customerOrderId, customerOrders.id))
        .leftJoin(customers, eq(customerOrders.customerId, customers.id))
        .where(and(eq(factoryShippingContainerRows.id, id), eq(factoryShippingContainerRows.companyId, companyId)));
      if (!row) return res.status(404).json({ message: "Row not found" });

      function safeFilePart(s: string | null | undefined): string {
        return (s || "")
          .replace(/[^\x20-\x7E]/g, "") // strip non-ASCII (prevents ERR_INVALID_CHAR in headers)
          .replace(/"/g, "")
          .replace(/[\\/*?:[\]<>|]/g, "")
          .replace(/\s+/g, "_")
          .trim();
      }

      function safeZipEntryName(name: string | null | undefined, fallback: string): string {
        const leaf = (name || "")
          .split(/[\\/]/)
          .pop()
          ?.replace(/[\r\n]/g, "")
          .trim();
        return leaf || fallback;
      }

      function buildZipFilename(parts: (string | null | undefined)[], ext: string): string {
        const joined = parts.map(safeFilePart).filter(Boolean).join("_") || "export";
        return ext ? `${joined}.${ext}` : joined;
      }

      const zipFilename = buildZipFilename([row.containerNumber, row.clientName, row.destination], "zip");

      const docIdNumbers = fileIds
        .filter((f) => f.startsWith("doc_"))
        .map((f) => parseInt(f.slice(4)))
        .filter((n) => !isNaN(n));

      // Resolve every selected source before creating the archive. This keeps the
      // HTTP response clean if a generated export or uploaded document is broken.
      const [excelBuf, pdfBuf, docs] = await Promise.all([
        fileIds.includes("invoice_excel")
          ? fetchInternalBuffer(req, `/api/factory/customer-orders/${row.customerOrderId}/export-excel`)
          : Promise.resolve(null),
        fileIds.includes("statement_pdf") && row.customerId
          ? fetchInternalBuffer(req, `/api/factory/customers/${row.customerId}/statement/export-pdf`)
          : Promise.resolve(null),
        documentNumbers(docIdNumbers, id, companyId),
      ]);

      const collectPackageEntries = () => {
        const missingFiles: string[] = [];
        const entries: ShippingZipEntry[] = [];

        if (fileIds.includes("invoice_excel")) {
          if (excelBuf && excelBuf.length > 0) {
            entries.push({
              name: buildZipFilename([row.containerNumber, row.clientName, row.destination], "xlsx"),
              data: excelBuf,
            });
          } else {
            missingFiles.push("Commercial Invoice");
          }
        }

        if (fileIds.includes("statement_pdf")) {
          if (pdfBuf && pdfBuf.length > 0) {
            entries.push({
              name: buildZipFilename([row.clientName || "client", getClientDate(req)], "pdf"),
              data: pdfBuf,
            });
          } else {
            missingFiles.push("Customer Statement");
          }
        }
        return { missingFiles, entries };
      };
      const { missingFiles, entries } = collectPackageEntries();

      const docsById = new Map(docs.map((doc) => [doc.id, doc]));
      for (const docId of docIdNumbers) {
        const doc = docsById.get(docId);
        if (!doc) {
          missingFiles.push(`Uploaded document ${docId}`);
          continue;
        }

        const getEntryName = () =>
          safeZipEntryName(
            doc.originalName?.trim() || doc.displayName?.trim() || doc.fileName?.trim(),
            `document_${doc.id}`
          );
        const entryName = getEntryName();

        const loadArchive = () => {
          let fileBuffer: Buffer | null = null;
          if (doc.fileData?.trim()) {
            const decoded = Buffer.from(doc.fileData, "base64");
            if (decoded.length > 0) fileBuffer = decoded;
          }

          // Disk is only a cache in production, but keeping this fallback lets
          // older rows still download if their cache happens to be present.
          if (!fileBuffer && doc.fileName?.trim()) {
            const diskPath = path.join(process.cwd(), "uploads", "shipping-container-docs", doc.fileName);
            if (fs.existsSync(diskPath)) {
              const diskBuffer = fs.readFileSync(diskPath);
              if (diskBuffer.length > 0) fileBuffer = diskBuffer;
            }
          }
          return fileBuffer;
        };
        const fileBuffer = loadArchive();

        if (!fileBuffer) {
          missingFiles.push(entryName);
          continue;
        }

        entries.push({ name: entryName, data: fileBuffer });
      }

      if (missingFiles.length > 0) {
        return res.status(409).json({
          message: `Selected files are unavailable or empty: ${missingFiles.join(", ")}. Re-upload any broken documents and try again.`,
        });
      }
      if (entries.length === 0) {
        return res.status(409).json({ message: "No selected files contained downloadable data." });
      }

      const zipBuffer = await buildShippingZipBuffer(entries);

      // Only send response after the ZIP is fully built — clean, no partial writes.
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", contentDisposition(zipFilename));
      res.setHeader("Content-Length", zipBuffer.length);
      res.end(zipBuffer);
    } catch (error: unknown) {
      const logPackageFailure = () => {
        logger.error("Error generating ZIP package:", { error: error });
        if (!res.headersSent) sendHttpError(res, error);
      };
      logPackageFailure();
    }
  });
}

function documentNumbers(docIdNumbers: number[], id: number, companyId: number) {
  return docIdNumbers.length > 0
    ? db
        .select({
          id: factoryShippingContainerDocuments.id,
          fileName: factoryShippingContainerDocuments.fileName,
          originalName: factoryShippingContainerDocuments.originalName,
          displayName: factoryShippingContainerDocuments.displayName,
          fileData: factoryShippingContainerDocuments.fileData,
        })
        .from(factoryShippingContainerDocuments)
        .where(
          and(
            inArray(factoryShippingContainerDocuments.id, docIdNumbers),
            eq(factoryShippingContainerDocuments.scrId, id),
            eq(factoryShippingContainerDocuments.companyId, companyId)
          )
        )
    : Promise.resolve(
        [] as Array<{
          id: number;
          fileName: string | null;
          originalName: string | null;
          displayName: string | null;
          fileData: string | null;
        }>
      );
}

function getFileIds(req: Request) {
  return ((req.query.fileIds as string) || "")
    .split(",")
    .map((s: string) => s.trim())
    .filter(Boolean);
}
