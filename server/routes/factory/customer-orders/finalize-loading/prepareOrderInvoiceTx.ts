// Extracted from ./finalize.ts
import type { Request } from "express";
import { getClientDate } from "../../../../lib/dateUtils";
import { recalculateOrderTotals } from "../../../../services/factory/helpers/factoryRecordHelpers";
import {
  factoryBales,
  customerOrders,
  customerOrderBales,
  customerInvoiceSequences,
  customerBalances,
} from "@shared/schema";
import { eq, and, sql, inArray } from "drizzle-orm";
import { firstRow } from "../../../../lib/queryResult";
import { toMoney } from "../../../../lib/money";
import { hasAnyPhysicalDispatchTx } from "../../../../services/factory/dispatchTripFinancialGuards";
import type { DbTransaction } from "../../../../db";
import { reopenedInvoiceBusinessDate } from "../../../../services/factory/customer-orders/finalize-loading/reopenedInvoiceBusinessDate";
import { transitionFactoryBalesTx } from "../../../../services/factory/factoryStockState";

export async function prepareOrderInvoiceTx(tx: DbTransaction, orderId: number, companyId: number, req: Request) {
  // The order row is locked before its status is read. Finalizing consumes an
  // invoice number, writes the customer's SALE receivable, flips every bale to
  // SOLD and posts the charge vouchers, so two simultaneous finalizations of
  // one loading would each do all of it: two invoices, the receivable booked
  // twice, and two voucher sets for the same charges. Blocking here makes the
  // second transaction re-read the committed row and fail the status guard
  // below instead of repeating the effects.
  const [order] = await tx
    .select()
    .from(customerOrders)
    .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)))
    .for("update");
  if (!order) throw new Error("Order not found");
  // The legacy finalize path writes a full SALE/INVOICE cache row and
  // the full invoice journal. On dispatch-managed orders it would bypass
  // trip reconciliation and debit receivables a second time.
  if (await hasAnyPhysicalDispatchTx(tx, companyId, orderId)) {
    throw new Error(
      "DISPATCH_CONSOLIDATION_REQUIRED: This loading has dispatch trips. Finalize all trip financials and use the consolidated invoice workflow."
    );
  }
  if (!["DRAFT", "VERIFIED"].includes(order.status)) throw new Error("Only DRAFT or VERIFIED orders can be finalized");

  const today = order.invoiceNumber ? await reopenedInvoiceBusinessDate(tx, order) : getClientDate(req);
  const baleIds = await readInvoiceBaleIds(tx, companyId, orderId);
  const invoiceNumber = order.invoiceNumber ?? (await allocateInvoiceNumberTx(tx, companyId));
  if (order.invoiceNumber && !order.finalizedAt) throw new Error("Original invoice finalization date is missing");

  // One set-based status write replaces the previous per-bale UPDATE loop.
  if (baleIds.length > 0) {
    await transitionFactoryBalesTx(tx, { companyId, baleIds, toStatus: "SOLD" });
  }

  await recalculateOrderTotals(tx, orderId);

  const [recalcOrder] = await tx.select().from(customerOrders).where(eq(customerOrders.id, orderId));

  const finalizedAt = order.invoiceNumber && order.finalizedAt ? order.finalizedAt : new Date();

  await tx
    .update(customerOrders)
    .set({
      invoiceNumber,
      status: "FINALIZED",
      // A loading order reaches this endpoint as VERIFIED, but
      // finalize-loading has already recorded LOADING as its workflow
      // origin. Direct draft invoices record DRAFT here.
      previousStatus: order.previousStatus === "LOADING" ? "LOADING" : "DRAFT",
      finalizedAt,
      updatedAt: new Date(),
    })
    .where(eq(customerOrders.id, orderId));

  const grandTotal = toMoney(recalcOrder.grandTotal).toFixed();
  // Use the client's current date (finalization date) as the statement date,
  // not the orderDate (which is the loading/shipment date).

  await tx.insert(customerBalances).values({
    companyId,
    customerId: order.customerId,
    transactionDate: today,
    transactionType: "SALE",
    debitAmount: grandTotal,
    creditAmount: "0",
    balance: grandTotal,
    referenceType: "INVOICE",
    referenceId: order.id,
    description: `Invoice ${invoiceNumber}`,
    currency: "USD",
  });
  return { order, invoiceNumber, today };
}

async function allocateInvoiceNumberTx(tx: DbTransaction, companyId: number) {
  const seqRows = await tx.execute(
    sql`SELECT * FROM customer_invoice_sequences WHERE company_id = ${companyId} FOR UPDATE`
  );
  // The raw row is snake_case; the insert fallback returns the camelCase column.
  let seqRow = firstRow<{ next_number: number }>(seqRows) as { next_number: number; nextNumber?: number } | undefined;
  if (!seqRow) {
    const [inserted] = await tx.insert(customerInvoiceSequences).values({ companyId, nextNumber: 1 }).returning();
    seqRow = { next_number: inserted.nextNumber, nextNumber: inserted.nextNumber };
  }
  const invoiceNum = seqRow.nextNumber || seqRow.next_number;
  await tx
    .update(customerInvoiceSequences)
    .set({ nextNumber: invoiceNum + 1 })
    .where(eq(customerInvoiceSequences.companyId, companyId));
  return `INV-${String(invoiceNum).padStart(6, "0")}`;
}

async function readInvoiceBaleIds(tx: DbTransaction, companyId: number, orderId: number) {
  const bales = await tx.select().from(customerOrderBales).where(eq(customerOrderBales.orderId, orderId));
  if (bales.length === 0) throw new Error("Order has no bales");

  // Validate every linked bale with one set-based read instead of one query
  // per bale. Preserve the existing rule: only missing/DELETED bales block
  // finalization; other statuses are accepted here.
  const baleIds: number[] = [
    ...new Set<number>(
      bales
        .map((b: { baleId: number | null }) => Number(b.baleId))
        .filter((id: number) => Number.isSafeInteger(id) && id > 0)
    ),
  ];
  const factoryBaleRows =
    baleIds.length > 0
      ? await tx
          .select({ id: factoryBales.id, status: factoryBales.status })
          .from(factoryBales)
          .where(and(eq(factoryBales.companyId, companyId), inArray(factoryBales.id, baleIds)))
      : [];
  const factoryBaleById = new Map<number, { id: number; status: string | null }>(
    factoryBaleRows.map((b: { id: number; status: string | null }) => [
      Number(b.id),
      { id: Number(b.id), status: b.status ?? null },
    ])
  );

  for (const b of bales) {
    const factoryBale = factoryBaleById.get(Number(b.baleId));
    if (!factoryBale || factoryBale.status === "DELETED") {
      throw new Error(`Bale ${b.baleReference} is no longer available`);
    }
  }

  return baleIds;
}
