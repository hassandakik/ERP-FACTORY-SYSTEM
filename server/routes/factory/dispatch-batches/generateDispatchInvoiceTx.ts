import { sql } from "drizzle-orm";
import { firstRow } from "../../../lib/queryResult";
import { loadDispatchInvoiceBatchTx } from "../../../services/factory/dispatch-batches/loadDispatchInvoiceBatchTx";
import { insertDispatchInvoiceOrderTx } from "./insertDispatchInvoiceOrderTx";
import { settleDispatchInvoiceTx } from "../../../services/factory/dispatch-batches/settleDispatchInvoiceTx";
export async function generateDispatchInvoiceTx(
  tx: Parameters<typeof loadDispatchInvoiceBatchTx>[0],
  companyId: number,
  batchId: number,
  invoiceDate: string | null | undefined,
  fallbackDate: () => string
) {
  const { batch, proforma, proformaLines, scans } = await loadDispatchInvoiceBatchTx(tx, companyId, batchId);
  const { invoiceNumber, lines, grandTotal, totalQtyBales, orderDate, orderId } = await insertDispatchInvoiceOrderTx(
    tx,
    {
      companyId,
      batchId,
      invoiceDate: invoiceDate || (batch.batch_date ? String(batch.batch_date) : fallbackDate()),
      batch,
      scans,
    }
  );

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
      sql`SELECT erp_location_id FROM factory_bales WHERE company_id = ${companyId} AND id = ${scan.bale_id} LIMIT 1`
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
}
