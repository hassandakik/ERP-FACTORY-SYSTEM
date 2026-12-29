/**
 * orderFinalizeLoadingRoutes: OrderFinalize endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { parseId } from "../../../../lib/parseId";
import { dispatchNotification } from "../../../../lib/notificationService";
import { getClientDate } from "../../../../lib/dateUtils";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { writeDaybookEntry } from "../../../../services/factory/helpers/factoryRecordHelpers";
import { factoryBales, customerOrders, customerOrderBales, locations, factoryDaybookEntries } from "@shared/schema";
import { eq, and, sql, inArray } from "drizzle-orm";
import { freezeCanonicalInvoiceDocument } from "../../../../services/invoice-document/factoryInvoiceDocumentService";
import { FactoryInvoiceRateRefusalError } from "../../../../services/accounting/perpetualInventory/factoryInvoice";
import { toMoney } from "../../../../lib/money";
import { sendVoucherCorrectionRefusal } from "../../../../services/factory/factoryVoucherCorrection";
import { closedPeriodErrorResponse } from "../../../../lib/closedPeriodError";
import { z } from "zod";
import {
  emptyQuery,
  idParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../../lib/validateRequest";
import { prepareOrderInvoiceTx } from "./prepareOrderInvoiceTx";
import { completeOrderFinalizationTx } from "./completeOrderFinalizationTx";
import { orderAnswer } from "../bookingInfo";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";

// The pending-invoice page sends { txDate }; the invoice create page sends no body.
const finalizeOrderInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({ txDate: z.string().optional(), invoiceDate: z.string().optional() }).optional(),
} satisfies RequestSchemas;

export function registerOrderFinalizeRoutes(app: Express) {
  app.post(
    "/api/factory/customer-orders/:id/finalize",
    requireAuth,
    validateRequest(finalizeOrderInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const orderId = validatedInput(req, finalizeOrderInput).params.id;

        const { result, today } = await finalizeOrderTransaction(orderId, companyId, req);

        // Freeze the exact commercial document immediately after finalization.
        // Exporters will keep using this snapshot even if catalog names, category
        // assignments, customer details, weights or company currency change later.
        try {
          await freezeCanonicalInvoiceDocument(orderId, companyId, true);
        } catch (snapshotError) {
          // Finalization itself is already committed. Do not report it as failed;
          // the first subsequent export will retry the same immutable snapshot write.
          logger.error("[InvoiceSnapshot] Could not freeze finalized invoice immediately", {
            orderId,
            companyId,
            error: snapshotError,
          });
        }

        // The transaction result spreads a customer_orders row, which keys the order
        // by `id`; the old `result.orderId` lookup was always undefined.
        const invoiceRefId = orderId;
        // Remove any previous INVOICE and INVOICE_REVERTED rows so only this approval shows
        await db
          .delete(factoryDaybookEntries)
          .where(
            and(
              eq(factoryDaybookEntries.companyId, companyId),
              sql`${factoryDaybookEntries.txType} IN ('INVOICE','INVOICE_REVERTED')`,
              eq(factoryDaybookEntries.referenceId, invoiceRefId)
            )
          );
        await writeDaybookEntry(db, {
          companyId,
          txDate: today,
          txType: "INVOICE",
          referenceId: invoiceRefId,
          referenceTable: "customer_orders",
          description: `Invoice ${result.invoiceNumber} – ${result.customerName || "Customer"}`,
          amountCurrency: toMoney(result.grandTotal).toNumber(),
          amountUsd: toMoney(result.grandTotal).toNumber(),
        });
        const buildDispatchNotificationInput = (): Parameters<typeof dispatchNotification>[0] => ({
          eventType: "INVOICE_FINALIZED",
          title: "Invoice Finalized",
          message: `Invoice ${result.invoiceNumber} finalized for ${result.customerName || "customer"}`,
          entityType: "customer_order",
          entityId: result.id,
          triggeredByUserId: req.session?.userId ?? null,
          companyId: result.companyId ?? companyId,
        });
        dispatchNotification(buildDispatchNotificationInput()).catch(() => {
          // Notifications are best-effort; the invoice is already finalized.
        });

        res.json(orderAnswer(req.session, result));
      } catch (error: unknown) {
        // Wave 17 B: a non-USD invoice with no confirmed rate is refused (nothing committed).
        if (error instanceof FactoryInvoiceRateRefusalError) return res.status(409).json(error.body);
        if (sendVoucherCorrectionRefusal(res, error)) return;
        const closed = closedPeriodErrorResponse(error);
        if (closed) return res.status(closed.status).json(closed.body);
        logger.error("Error finalizing order:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.get("/api/factory/customer-orders/:id/finalize-preview", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);

      const orderId = parseId(req.params.id);

      if (orderId === null) return res.status(400).json({ message: "Invalid id" });
      const [order] = await db
        .select()
        .from(customerOrders)
        .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));
      if (!order) return res.status(404).json({ message: "Order not found" });

      const orderBales = await db.select().from(customerOrderBales).where(eq(customerOrderBales.orderId, orderId));
      if (orderBales.length === 0) return res.json({ baleCount: 0, bales: [] });

      const baleIds = orderBales.map((b) => b.baleId);
      const baleRows = await loadBaleRows(baleIds);

      const locIds = [...new Set(baleRows.map((b) => b.erpLocationId).filter(Boolean))];
      const locationRecords =
        locIds.length > 0
          ? await db
              .select()
              .from(locations)
              .where(inArray(locations.id, locIds as number[]))
          : [];
      const locationMap = new Map(locationRecords.map((l) => [l.id, l.name]));

      const soldBales = baleRows.filter((b) => b.status === "SOLD");
      const availableBales = baleRows.filter((b: { status: string }) =>
        ["IN_STOCK", "RESERVED_FOR_ORDER"].includes(b.status)
      );

      res.json({
        baleCount: availableBales.length,
        totalBalesInOrder: orderBales.length,
        verifiedLoadingBales: order.status === "VERIFIED" && order.proformaIdUsed ? soldBales.length : 0,
        bales: availableBales.map(
          (b: {
            id: number;
            referenceNumber: string;
            productName: string | null;
            weightKg: string;
            status: string;
            erpLocationId: number | null;
          }) => ({
            id: b.id,
            baleReference: b.referenceNumber,
            productName: b.productName,
            weightKg: toMoney(b.weightKg).toNumber(),
            locationName: (b.erpLocationId != null ? locationMap.get(b.erpLocationId) : undefined) || "Unknown",
            status: b.status,
          })
        ),
      });
    } catch (error: unknown) {
      logger.error("Error fetching finalize preview:", { error: error });
      sendHttpError(res, error);
    }
  });
}

async function loadBaleRows(baleIds: number[]) {
  return await db
    .select({
      id: factoryBales.id,
      referenceNumber: factoryBales.referenceNumber,
      productName: factoryBales.productName,
      weightKg: factoryBales.weightKg,
      status: factoryBales.status,
      erpLocationId: factoryBales.erpLocationId,
    })
    .from(factoryBales)
    .where(inArray(factoryBales.id, baleIds));
}

async function finalizeOrderTransaction(orderId: number, companyId: number, req: Request) {
  return db.transaction(async (tx) => {
    const orderInvoice = await prepareOrderInvoiceTx(tx, orderId, companyId, req);
    const result = await completeOrderFinalizationTx(orderInvoice, tx, orderId, companyId, req);
    const today = orderInvoice.order.invoiceNumber
      ? orderInvoice.today
      : req.body.txDate || req.body.invoiceDate || getClientDate(req);
    return { result, today };
  });
}
