/** Phase 8 routes — ONE manually approved consolidated Factory customer invoice. */
import type { Express, Request, Response } from "express";

import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { getClientDate } from "../../../../lib/dateUtils";
import { getFactoryAccessState, requireFactoryTabAccess } from "../../../../lib/factoryAccessControl";
import { parseId } from "../../../../lib/parseId";

import { logger } from "../../../../lib/logger";
import { closedPeriodErrorResponse } from "../../../../lib/closedPeriodError";
import { freezeCanonicalInvoiceDocument } from "../../../../services/invoice-document/factoryInvoiceDocumentService";
import { dispatchNotification } from "../../../../lib/notificationService";
import { OrderReconciliationError } from "../../../../services/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationModel";
import { DispatchReleaseNotReadyError } from "../../../../services/factory/dispatchReleaseReadiness";
import {
  finalizeCombinedInvoiceTx,
  type CombinedInvoiceScope,
} from "../../../../services/factory/customer-orders/loading-dispatch-combined-invoice/loadingDispatchCombinedInvoiceService";
import { validateRequest } from "../../../../lib/validateRequest";
import { finalizeCombinedInvoiceInput } from "../shared/loadingDispatchWriteSchemas";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { loadCombinedInvoicePreview } from "../../../../services/factory/customer-orders/loading-dispatch-combined-invoice/loadCombinedInvoicePreview";

const base = "/api/factory/customer-orders/:id/loading-dispatches/combined-invoice";
const access = requireFactoryTabAccess("factory/invoicing", "hide_invoicing_loadings_tab");
async function scope(req: Request): Promise<CombinedInvoiceScope & { role: string }> {
  const state = await getFactoryAccessState(req);
  if (!state?.hasFactoryAccess) {
    throw new OrderReconciliationError("COMBINED_INVOICE_ACCESS_REQUIRED", "Factory access required", 403);
  }
  const orderId = parseId(req.params.id);
  if (orderId === null)
    throw new OrderReconciliationError("COMBINED_INVOICE_ID_INVALID", "Invalid Factory loading", 400);
  return {
    companyId: state.companyId,
    orderId,
    userId: String(state.userId),
    username: String(req.session.username || state.userId),
    role: state.role.toLowerCase(),
    reason: "",
    postingDate: getClientDate(req),
  };
}
function errorResult(res: Response, e: unknown) {
  if (e instanceof DispatchReleaseNotReadyError) {
    return res.status(e.status).json({ code: e.code, message: e.message, missing: e.report.missing });
  }
  if (e instanceof OrderReconciliationError) {
    return res.status(e.status).json({ code: e.code, message: e.message });
  }
  const closed = closedPeriodErrorResponse(e);
  if (closed) return res.status(closed.status).json(closed.body);
  if (["42P01", "42703"].includes(String((e as { code?: string } | null)?.code))) {
    return res.status(503).json({
      code: "COMBINED_INVOICE_SQL_PENDING",
      message: "The final TablePlus financial/consolidation SQL is not installed. No invoice was posted.",
    });
  }
  logger.error("Combined Factory dispatch invoice failed", { error: e });
  return sendHttpError(res, e, {
    code: "COMBINED_INVOICE_FAILED",
    message: "Combined invoice could not be completed. No successful finalization is confirmed.",
  });
}
export function registerFactoryDispatchCombinedInvoiceRoutes(app: Express): void {
  app.get(base + "/preview", requireAuth, access, async (req, res) => {
    try {
      const s = await scope(req);
      const result = await loadCombinedInvoicePreview(s);
      res.setHeader("Cache-Control", "private, no-store");
      return res.json(result);
    } catch (error) {
      return errorResult(res, error);
    }
  });
  app.post(base + "/finalize", requireAuth, access, validateRequest(finalizeCombinedInvoiceInput), async (req, res) => {
    try {
      const s = await scope(req);
      if (!["admin", "owner", "developer"].includes(s.role)) {
        return res.status(403).json({
          code: "COMBINED_INVOICE_SUPERVISOR_ONLY",
          message: "Only Admin, Owner or Developer can finalize a combined invoice",
        });
      }
      const data = req.body;
      const resolveConfirmDuplicateReceivableTrip = () =>
        !data ||
        typeof data !== "object" ||
        Array.isArray(data) ||
        data.confirm !== true ||
        data.confirmNoDuplicateReceivable !== true ||
        data.confirmTripChargesReviewed !== true ||
        typeof data.expectedFingerprint !== "string";
      if (
        resolveConfirmDuplicateReceivableTrip() ||
        !/^[0-9a-f]{64}$/.test(data.expectedFingerprint) ||
        typeof data.reason !== "string" ||
        data.reason.trim().length < 10 ||
        data.reason.trim().length > 1000
      ) {
        return res.status(400).json({
          code: "COMBINED_INVOICE_CONFIRMATION_REQUIRED",
          message:
            "Review the signed trip totals, original charges and the one-invoice/no-double-billing confirmations. Enter a reason (10–1,000 characters).",
        });
      }
      s.reason = data.reason.trim();
      // Document date is derived from established Factory company-local client
      // date logic; a browser must not directly override historical ledgers.
      s.postingDate = getClientDate(req);
      const out = await db.transaction((tx) => finalizeCombinedInvoiceTx(tx, s, data.expectedFingerprint));
      let frozen = false;
      try {
        // Freeze the existing invoice engine's canonical Excel/PDF document
        // using the FINALIZED order and immutable signed trip data.
        const doc = await freezeCanonicalInvoiceDocument(s.orderId, s.companyId, !out.replayed);
        frozen = Boolean(doc && doc.status === "FINALIZED");
      } catch (error) {
        // Transaction already committed. Snapshot can retry on first invoice
        // export; NEVER tell the operator the accounting failed or replay it.
        logger.error("Combined dispatch invoice document freezing pending", {
          error,
          orderId: s.orderId,
          invoiceNumber: out.invoiceNumber,
        });
      }
      if (!out.replayed) {
        void dispatchNotification({
          eventType: "INVOICE_FINALIZED",
          title: "Combined Factory Invoice Finalized",
          message: `Invoice ${out.invoiceNumber} finalized for ${out.tripCount} dispatch trips`,
          entityType: "customer_order",
          entityId: s.orderId,
          triggeredByUserId: req.session.userId ?? null,
          companyId: s.companyId,
        }).catch(() => {
          // Notifications are best-effort; the combined invoice is already finalized.
        });
      }
      res.setHeader("Cache-Control", "private, no-store");
      return res.json({
        ...out,
        canonicalDocumentFrozen: frozen,
        message: frozen
          ? "One combined Factory invoice finalized. Original trip customer receivables were NOT reposted."
          : "Combined invoice finalized in accounting. Invoice document snapshot will be retried on export.",
      });
    } catch (error) {
      return errorResult(res, error);
    }
  });
}
