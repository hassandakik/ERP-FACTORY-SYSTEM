/**
 * factoryInvoiceLoadingRoutes: InvoiceRemainingProforma endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { businessToday } from "../../../lib/dateUtils";
import type { Express, Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";

import { syncProformaReservations } from "../../../services/factory/stock-allocation-v2/_stockReservationHelper";

import { getCompanyId } from "./_helpers";
import { buildLoadingSummary } from "../../../services/factory/invoice-loading/invoiceLoadingRecords";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { createRemainingProforma } from "../../../services/factory/invoice-loading/createRemainingProforma";

// parseId() still checks the id.
const createRemainingProformaInput = {
  params: z.strictObject({ invoiceId: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerInvoiceRemainingProformaRoutes(app: Express) {
  // POST /api/factory/invoices/:invoiceId/create-remaining-proforma
  // Creates a new proforma with all lines that still have remaining (unloaded) bales.
  app.post(
    "/api/factory/invoices/:invoiceId/create-remaining-proforma",
    requireAuth,
    validateRequest(createRemainingProformaInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const invoiceId = parseId(req.params.invoiceId);
        if (invoiceId === null) return res.status(400).json({ message: "Invalid invoice ID" });

        const summary = await buildLoadingSummary(invoiceId, companyId);
        if (!summary) return res.status(404).json({ message: "Invoice not found" });

        const pendingLines = summary.lines.filter((l) => l.remaining > 0);
        if (pendingLines.length === 0) {
          return res.status(400).json({ message: "No remaining bales — all lines are fully loaded." });
        }

        const inv = summary.invoice;
        const invoiceLabel = inv.invoiceNumber || `Order #${inv.id}`;
        const today = businessToday();
        const proformaName = `Remaining - ${invoiceLabel} - ${today}`;

        const result = await createRemainingProforma({ companyId, inv, proformaName, summary, pendingLines });

        // Sync reservations outside transaction
        await syncProformaReservations(db, companyId, result.id).catch(() => {
          // The proforma is committed; reservations are re-synced on the next proforma change.
        });

        res.json({ proformaId: result.id, proformaName });
      } catch (error: unknown) {
        logger.error("create-remaining-proforma error:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
