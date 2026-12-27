import { generateDispatchInvoiceTx } from "../../../services/factory/dispatch-batches/generateDispatchInvoiceTx";
import { getClientDate } from "../../../lib/dateUtils";
/**
 * factoryDispatchBatchRoutes: DispatchInvoice endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { z } from "zod";
import {
  emptyQuery,
  idParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import { getCompanyId } from "./_helpers";
import { FactoryInvoiceRateRefusalError } from "../../../services/accounting/perpetualInventory/factoryInvoice";
import { handleGetDispatchBatchInvoicePreview } from "./invoicingPreview";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

const generateInvoiceInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({ invoiceDate: z.string().nullable().optional() }),
} satisfies RequestSchemas;

export function registerDispatchInvoiceRoutes(app: Express) {
  // ── GET /api/factory/dispatch-batches/:id/invoice-preview ─────────────────
  // Preview the final invoice before generation — proforma-aware
  app.get("/api/factory/dispatch-batches/:id/invoice-preview", requireAuth, (req: Request, res: Response) =>
    handleGetDispatchBatchInvoicePreview(req, res)
  );

  // ── POST /api/factory/dispatch-batches/:id/generate-invoice ───────────────
  // Generate one final invoice from all dispatched truck rides
  app.post(
    "/api/factory/dispatch-batches/:id/generate-invoice",
    requireAuth,
    validateRequest(generateInvoiceInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const { params, body } = validatedInput(req, generateInvoiceInput);
        const batchId = params.id;
        const { invoiceDate } = body;

        const result = await db.transaction(async (tx) => {
          return generateDispatchInvoiceTx(tx, companyId, batchId, invoiceDate, () => getClientDate(req));
        });

        res.status(201).json({ ok: true, ...result });
      } catch (err: unknown) {
        // Wave 17 B: a non-USD invoice with no confirmed factory rate on or before its date is refused.
        if (err instanceof FactoryInvoiceRateRefusalError) return res.status(409).json(err.body);
        const msg = getErrorMessage(err) || "";
        const is400 =
          msg.includes("not found") ||
          msg.includes("already") ||
          msg.includes("cancelled") ||
          msg.includes("must be DISPATCHED") ||
          msg.includes("No scanned") ||
          msg.includes("LOADING status") ||
          msg.includes("FULLY_INVOICED") ||
          msg.includes("CANCELLED");
        res.status(is400 ? 400 : 500).json({ message: getErrorMessage(err) });
      }
    }
  );
}
