/**
 * Phase 5 — manual ERP PO Import Excel export, no automatic ERP writes.
 *
 * GET setup: read-only article quantities and frozen charge suggestions.
 * POST preview: exact ERP purchase costs with caller-entered rates (read-only).
 * POST download: render workbook first, then atomically pin ONE export
 * fingerprint under order->trip->financial locks. Re-downloading the same
 * content is safe; a changed rate/supplier/charge after first export is refused.
 */
import type { Express, Request } from "express";

import { db } from "../../../../db";

import { requireAuth } from "../../../../auth";

import { logger } from "../../../../lib/logger";
import { writeWorkbook } from "../../../../excelHelper";
import { buildSafeFilename, contentDisposition } from "../../../../lib/contentDisposition";
import { buildTripPoExport } from "../../../../services/factory/customer-orders/loading-dispatch-po-export-model/loadingDispatchPoExportModel";
import {
  findTripPoExportTx,
  loadPostedTripPoSourceTx,
} from "../../../../services/factory/customer-orders/loadingDispatchPoExportData";
import { buildTripPoImportWorkbook } from "./loadingDispatchPoExportWorkbook";
import { validateRequest } from "../../../../lib/validateRequest";
import { poExportDownloadInput, poExportPreviewInput } from "../shared/loadingDispatchWriteSchemas";
import { fail, sendFailure, reqScope, viewExport, ensureExistingIsSame } from "./loadingDispatchPoExportRoutesHelpers";
import { prepareTripPoDownload } from "../../../../services/factory/customer-orders/loading-dispatch-po-export/prepareTripPoDownload";
import { loadTripPoExportSetup } from "../../../../services/factory/customer-orders/loading-dispatch-po-export/loadTripPoExportSetup";
import {
  base,
  access,
  choiceFrom,
  sha64,
} from "../../../../services/factory/customer-orders/loading-dispatch-po-export/tripPoExportPreview";
import { recordTripPoExport } from "../../../../services/factory/customer-orders/loading-dispatch-po-export/recordTripPoExport";

function body(req: Request): Record<string, unknown> {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    fail("PO_REQUEST_INVALID", "Enter reviewed ERP supplier and purchase prices");
  }
  return req.body as Record<string, unknown>;
}
export function registerFactoryLoadingDispatchPoExportRoutes(app: Express): void {
  app.get(base + "/po-export/setup", requireAuth, access, async (req, res) => {
    try {
      const scope = await reqScope(req);
      const setup = await loadTripPoExportSetup(scope);
      res.set("Cache-Control", "private, no-store");
      return res.json(setup);
    } catch (error) {
      return sendFailure(res, error);
    }
  });

  app.post(
    base + "/po-export/preview",
    requireAuth,
    access,
    validateRequest(poExportPreviewInput),
    async (req, res) => {
      try {
        const scope = await reqScope(req);
        const data = body(req);
        const choice = choiceFrom(data.choice);
        const output = await db.transaction(async (tx) => {
          const source = await loadPostedTripPoSourceTx(tx, scope);
          if (
            data.expectedSourceFingerprint !== source.sourceFingerprint ||
            data.expectedRevision !== source.revision
          ) {
            fail("TRIP_PO_SOURCE_CHANGED", "Posted trip financial source changed; refresh the export setup", 409);
          }
          const result = buildTripPoExport(source, choice);
          const prior = await findTripPoExportTx(tx, scope, source.financialId);
          await ensureExistingIsSame(prior, source, result);
          return { ...viewExport(result), alreadyGenerated: Boolean(prior) };
        });
        res.set("Cache-Control", "private, no-store");
        return res.json(output);
      } catch (error) {
        return sendFailure(res, error);
      }
    }
  );

  app.post(
    base + "/po-export/download",
    requireAuth,
    access,
    validateRequest(poExportDownloadInput),
    async (req, res) => {
      try {
        const scope = await reqScope(req);
        const data = body(req);
        if (data.confirmRatesReviewed !== true || data.confirmChargesReviewed !== true) {
          fail(
            "PO_OPERATOR_REVIEW_REQUIRED",
            "Confirm that ERP purchase rates, invoice charges and supplier code were reviewed. Factory sale prices are not automatically used.",
            400
          );
        }
        if (
          typeof data.expectedSourceFingerprint !== "string" ||
          !sha64.test(data.expectedSourceFingerprint) ||
          typeof data.expectedExportFingerprint !== "string" ||
          !sha64.test(data.expectedExportFingerprint)
        ) {
          fail("PO_PREVIEW_REQUIRED", "Preview this exact ERP PO file before downloading", 400);
        }
        const choice = choiceFrom(data.choice);
        const initial = await prepareTripPoDownload({ scope, data, choice });
        // Generate the real .xlsx before recording a successful generation.
        // No long-running buffered workbook writer while holding order locks.
        const workbook = buildTripPoImportWorkbook(initial.exportData);
        const buffer = await writeWorkbook(workbook);
        if (buffer.length === 0) fail("PO_EMPTY_WORKBOOK", "Unable to create a nonempty ERP PO workbook", 500);

        const persisted = await recordTripPoExport({ scope, initial, choice });

        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader(
          "Content-Disposition",
          contentDisposition(
            buildSafeFilename(["Factory_ERP_PO", initial.exportData.containerNumber, "trip", scope.dispatchId], "xlsx")
          )
        );
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("X-Factory-Export-Id", String(persisted.exportId));
        res.setHeader("X-Factory-Export-Replay", persisted.replayed ? "true" : "false");
        return res.end(buffer);
      } catch (error) {
        if (res.headersSent || res.destroyed || res.writableEnded) {
          logger.error("Factory dispatch ERP PO download interrupted", { error });
          return;
        }
        return sendFailure(res, error);
      }
    }
  );
}
