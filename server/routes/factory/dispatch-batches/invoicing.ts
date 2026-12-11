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
import { sql } from "drizzle-orm";
import { getCompanyId } from "./_helpers";
import { firstRow } from "../../../lib/queryResult";
import { FactoryInvoiceRateRefusalError } from "../../../services/accounting/perpetualInventory/factoryInvoice";
import { handleGetDispatchBatchInvoicePreview } from "./invoicingPreview";
import { loadDispatchInvoiceBatchTx } from "./loadDispatchInvoiceBatchTx";
import { insertDispatchInvoiceOrderTx } from "./insertDispatchInvoiceOrderTx";
import { settleDispatchInvoiceTx } from "./settleDispatchInvoiceTx";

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
        if (!companyId) return res.status(400).json({ message: "No company selected" });
        const { params, body } = validatedInput(req, generateInvoiceInput);
        const batchId = params.id;
        const { invoiceDate } = body;

        const result = await db.transaction(async (tx) => {
          const { batch, proforma, proformaLines, scans } = await loadDispatchInvoiceBatchTx(tx, companyId, batchId);
          const { invoiceNumber, lines, grandTotal, totalQtyBales, orderDate, orderId } =
            await insertDispatchInvoiceOrderTx(tx, { req, companyId, batchId, invoiceDate, batch, scans });

          // 8. Insert customerOrderLines (grouped by article)
          for (const line of lines) {
            const avgWeight = line.totalWeight.div(line.qty);
            await tx.execute(sql`
            INSERT INTO customer_order_lines (order_id, article_code, bale_name, qty, weight_per_bale, total_weight, price_per_bale, total_price)
            VALUES (${orderId}, ${line.articleCode}, ${line.baleName}, ${line.qty}, ${avgWeight.toFixed(3)}, ${line.totalWeight.toFixed(3)}, ${line.pricePerBale.toFixed(2)}, ${line.totalPrice.toFixed(2)})
          `);
          }

          // 9. Insert customerOrderBales (individual bale rows)
          for (const scan of scans) {
            // Need erpLocationId from factoryBales for the customerOrderBales.location_id column
            const baleRow = await tx.execute(
              sql`SELECT erp_location_id FROM factory_bales WHERE id = ${scan.bale_id} LIMIT 1`
            );
            const baleData = firstRow<{ erp_location_id: number | null }>(baleRow);
            const locationId = baleData?.erp_location_id;
            if (!locationId)
              throw new Error(`Bale ${scan.bale_reference} has no ERP location set — cannot create invoice line`);

            await tx.execute(sql`
            INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, weight, article_code, bale_name, price_used, scanned_by)
            VALUES (${orderId}, ${scan.bale_id}, ${scan.bale_reference}, ${locationId}, ${scan.weight_kg}, ${scan.article_code}, ${scan.product_name}, ${scan.price_used}, ${scan.scanned_by})
          `);
          }

          await settleDispatchInvoiceTx(tx, {
            companyId,
            batchId,
            batch,
            proforma,
            proformaLines,
            scans,
            orderId,
            orderDate,
            grandTotal,
            invoiceNumber,
          });

          return {
            orderId,
            invoiceNumber,
            grandTotal: grandTotal.toFixed(2),
            totalBales: totalQtyBales,
            totalLines: lines.length,
          };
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
