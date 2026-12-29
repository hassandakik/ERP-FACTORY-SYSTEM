import { and, eq, sql } from "drizzle-orm";
import { customerBalances, customerOrders, factoryDaybookEntries } from "@shared/schema";
import { isValidIsoDate } from "../../../../lib/requestValidation";
import type { DbTransaction } from "../../../../db";

// The SALE date is captured before unfinalize removes the original receivable.
// Store it on the existing audited revert event, not on the UTC timestamp.
export async function reopenedInvoiceBusinessDate(
  tx: DbTransaction,
  order: typeof customerOrders.$inferSelect
): Promise<string> {
  const events = await tx
    .select({ metaJson: factoryDaybookEntries.metaJson })
    .from(factoryDaybookEntries)
    .where(
      and(
        eq(factoryDaybookEntries.companyId, order.companyId),
        eq(factoryDaybookEntries.referenceId, order.id),
        eq(factoryDaybookEntries.txType, "INVOICE_REVERTED"),
        eq(factoryDaybookEntries.referenceTable, "customer_orders")
      )
    );
  const captured = new Set<string>();
  for (const event of events) {
    if (!event.metaJson) continue;
    const metadata = JSON.parse(event.metaJson) as { originalInvoiceBusinessDate?: unknown };
    if (isValidIsoDate(metadata.originalInvoiceBusinessDate)) captured.add(metadata.originalInvoiceBusinessDate);
  }
  if (captured.size === 1) return [...captured][0];
  if (captured.size > 1) throw new Error("Original invoice business date evidence conflicts");

  // Already-reopened legacy invoices lost their SALE row before this fix.
  // Finalized charge vouchers were dated with the original SALE date.
  // Only use exact, same-company, retired invoice charge numbers.
  const historical = await tx.execute<{ voucher_date: string }>(sql`
    SELECT DISTINCT v.voucher_date::text AS voucher_date
    FROM vouchers v
    JOIN customer_order_charges c ON c.order_id = ${order.id}
    WHERE v.company_id = ${order.companyId} AND v.deleted_at IS NOT NULL
      AND v.source_module = 'FACTORY'
      AND starts_with(v.original_voucher_number, 'CHARGE-' || ${order.invoiceNumber} || '-' || c.id::text || '-')
      AND v.voucher_number LIKE '%~DEL%'
  `);
  const dates = historical.rows.map((row) => row.voucher_date);
  if (dates.length === 1 && isValidIsoDate(dates[0])) return dates[0];
  if (dates.length > 1) throw new Error("Original invoice business date evidence conflicts");

  // No evidence: do not accept today's date, a browser default, or a
  // guessed UTC date. Historical repair needs independently verified evidence.
  throw new Error("Original invoice business date is missing; verify the original posting date before re-finalizing");
}

/** Remove the old receivable and retain its exact business date in the revert event.
 * The caller's locked transaction rolls back both if any evidence conflicts.
 */
export async function captureOriginalInvoiceDateTx(
  tx: DbTransaction,
  companyId: number,
  orderId: number
): Promise<string> {
  const originalSales = await tx
    .delete(customerBalances)
    .where(
      and(
        eq(customerBalances.companyId, companyId),
        eq(customerBalances.referenceId, orderId),
        eq(customerBalances.referenceType, "INVOICE"),
        eq(customerBalances.transactionType, "SALE")
      )
    )
    .returning({ transactionDate: customerBalances.transactionDate });
  const saleDates = [...new Set(originalSales.map((sale) => sale.transactionDate))];
  if (saleDates.length > 1) throw new Error("Original invoice business date evidence conflicts");
  return JSON.stringify({ originalInvoiceBusinessDate: saleDates[0] ?? null });
}
