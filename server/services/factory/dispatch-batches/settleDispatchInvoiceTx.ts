// Extracted from ./invoicing.ts
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { sqlArray } from "../../../lib/sqlArray";
import { resultRows } from "../../../lib/queryResult";
import { syncFactoryInvoiceTx } from "../../accounting/perpetualInventory/factoryInvoice";
import type { DispatchInvoiceBatch } from "./loadDispatchInvoiceBatchTx";
import type { DispatchInvoiceOrder } from "../../../routes/factory/dispatch-batches/insertDispatchInvoiceOrderTx";

/**
 * Steps 10–14 of the generate-invoice transaction, after the order lines and
 * order bales are inserted: mark the bales SOLD, post the customer balance and
 * the invoice journal, close the batch and its rides, update the proforma.
 */
export async function settleDispatchInvoiceTx(
  tx: DbTransaction,
  args: { companyId: number; batchId: number } & DispatchInvoiceBatch &
    Pick<DispatchInvoiceOrder, "orderId" | "orderDate" | "grandTotal" | "invoiceNumber">
) {
  const { companyId, batchId, batch, proforma, proformaLines, scans, orderId, orderDate, grandTotal, invoiceNumber } =
    args;
  // 10. Mark all scanned bales as SOLD
  const baleIds = scans.map((s) => Number(s.bale_id));
  await tx.execute(sql`
          UPDATE factory_bales SET status = 'SOLD', updated_at = now()
          WHERE id = ANY(${sqlArray(baleIds)})
        `);

  // 11. Post to customerBalances (one row = one invoice)
  await tx.execute(sql`
          INSERT INTO customer_balances (company_id, customer_id, transaction_date, transaction_type, reference_type, reference_id, debit_amount, credit_amount, balance, currency, description, created_at)
          VALUES (${companyId}, ${batch.customer_id}, ${orderDate}, 'SALE', 'INVOICE', ${orderId}, ${grandTotal.toFixed(2)}, '0', ${grandTotal.toFixed(2)}, ${batch.currency || "USD"}, ${"Invoice " + invoiceNumber}, now())
        `);

  // Perpetual inventory (wave 8.4): the invoice journal follows the order.
  await syncFactoryInvoiceTx(tx, companyId, Number(orderId));

  // 12. Update batch: INVOICED + finalOrderId
  await tx.execute(sql`
          UPDATE customer_dispatch_batches
          SET status = 'INVOICED', final_order_id = ${orderId}, updated_at = now()
          WHERE id = ${batchId}
        `);

  // 13. Mark all rides COMPLETED
  await tx.execute(sql`
          UPDATE customer_dispatch_truck_rides
          SET status = 'COMPLETED', updated_at = now()
          WHERE batch_id = ${batchId} AND company_id = ${companyId}
        `);

  // 14. Update proforma status
  if (proforma && proformaLines.length > 0) {
    // Count total ever-invoiced bales per article across all finalized orders for this proforma
    const invoicedCountsRows = await tx.execute(sql`
            SELECT cob.article_code, COUNT(*) AS cnt
            FROM customer_order_bales cob
            JOIN customer_orders co ON co.id = cob.order_id
            WHERE co.proforma_id_used = ${proforma.id}
              AND co.status = 'FINALIZED'
              AND co.company_id = ${companyId}
            GROUP BY cob.article_code
          `);
    const invoicedCounts: Record<string, number> = {};
    for (const r of resultRows<{ article_code: string; cnt: string | null }>(invoicedCountsRows)) {
      invoicedCounts[r.article_code] = parseInt(r.cnt || "0");
    }

    const allFulfilled = proformaLines.every((pl) => {
      const invoiced = invoicedCounts[pl.article_code] || 0;
      return invoiced >= pl.quantity;
    });
    const anyFulfilled = proformaLines.some((pl) => {
      const invoiced = invoicedCounts[pl.article_code] || 0;
      return invoiced > 0;
    });

    let newProformaStatus = proforma.status;
    let newIsActive = proforma.is_active;
    if (allFulfilled) {
      newProformaStatus = "FULLY_INVOICED";
      newIsActive = false;
    } else if (anyFulfilled) {
      newProformaStatus = "PARTIALLY_DISPATCHED";
    }

    await tx.execute(sql`
            UPDATE customer_proformas
            SET status = ${newProformaStatus}, is_active = ${newIsActive}, updated_at = now()
            WHERE id = ${proforma.id}
          `);
  }
}
