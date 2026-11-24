// Extracted from ./invoicing.ts
import type { Request } from "express";
import { sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import type { DbTransaction } from "../../../db";
import { getClientDate } from "../../../lib/dateUtils";
import { sumMoney, toMoney } from "../../../lib/money";
import { firstRow, resultRows } from "../../../lib/queryResult";
import type { DispatchInvoiceBatch } from "./loadDispatchInvoiceBatchTx";

/**
 * Steps 5–7 of the generate-invoice transaction: assign the invoice number,
 * group the scans into order lines and insert the FINALIZED customer order.
 */
export async function insertDispatchInvoiceOrderTx(
  tx: DbTransaction,
  args: {
    req: Request;
    companyId: number;
    batchId: number;
    invoiceDate: string | null | undefined;
    batch: DispatchInvoiceBatch["batch"];
    scans: DispatchInvoiceBatch["scans"];
  }
) {
  const { req, companyId, batchId, invoiceDate, batch, scans } = args;
  // 5. Assign invoice number
  let seqRows = await tx.execute(sql`
          SELECT * FROM customer_invoice_sequences WHERE company_id = ${companyId} FOR UPDATE
        `);
  let seqRow = firstRow<{ next_number?: number; nextNumber?: number }>(seqRows);
  if (!seqRow) {
    await tx.execute(
      sql`INSERT INTO customer_invoice_sequences (company_id, next_number) VALUES (${companyId}, 1) ON CONFLICT DO NOTHING`
    );
    seqRows = await tx.execute(
      sql`SELECT * FROM customer_invoice_sequences WHERE company_id = ${companyId} FOR UPDATE`
    );
    seqRow = firstRow<{ next_number?: number; nextNumber?: number }>(seqRows);
  }
  const invoiceNum = Number(seqRow?.next_number ?? seqRow?.nextNumber ?? 0);
  await tx.execute(
    sql`UPDATE customer_invoice_sequences SET next_number = ${invoiceNum + 1} WHERE company_id = ${companyId}`
  );
  const invoiceNumber = `INV-${String(invoiceNum).padStart(6, "0")}`;

  // 6. Build grouped order lines by articleCode.
  // Phase 22 (C), PE13: exact Decimal sums (were parseFloat sums, posted as
  // the invoice total, the customer balance and the invoice journal).
  const lineMap = new Map<
    string,
    {
      articleCode: string;
      baleName: string;
      qty: number;
      totalWeight: Decimal;
      pricePerBale: Decimal;
      totalPrice: Decimal;
    }
  >();
  for (const scan of scans) {
    const key = scan.article_code || "UNKNOWN";
    const existing = lineMap.get(key);
    const weight = toMoney(scan.weight_kg);
    const price = toMoney(scan.price_used);
    const scanAmount = toMoney(scan.amount);
    if (existing) {
      existing.qty += 1;
      existing.totalWeight = existing.totalWeight.plus(weight);
      existing.totalPrice = existing.totalPrice.plus(scanAmount);
    } else {
      lineMap.set(key, {
        articleCode: key,
        baleName: scan.product_name || key,
        qty: 1,
        totalWeight: weight,
        pricePerBale: price,
        totalPrice: scanAmount,
      });
    }
  }
  const lines = Array.from(lineMap.values());

  const grandTotal = sumMoney(lines.map((l) => l.totalPrice));
  const totalQtyBales = scans.length;
  const orderDate = invoiceDate || batch.batch_date || getClientDate(req as Request);

  // 7. Create customerOrders row (FINALIZED immediately)
  const orderRows = await tx.execute(sql`
          INSERT INTO customer_orders (
            company_id, customer_id, invoice_number, order_date, proforma_id_used,
            status, subtotal_bales, freight_amount, other_charges_total, grand_total,
            total_qty_bales, dispatch_batch_id, created_at, updated_at
          ) VALUES (
            ${companyId}, ${batch.customer_id}, ${invoiceNumber}, ${orderDate},
            ${batch.proforma_id || null},
            'FINALIZED',
            ${grandTotal.toFixed(2)}, '0', '0', ${grandTotal.toFixed(2)},
            ${totalQtyBales},
            ${batchId},
            now(), now()
          ) RETURNING *
        `);
  const order = resultRows(orderRows)[0];
  const orderId = order.id;

  return { invoiceNumber, lines, grandTotal, totalQtyBales, orderDate, orderId };
}

export type DispatchInvoiceOrder = Awaited<ReturnType<typeof insertDispatchInvoiceOrderTx>>;
