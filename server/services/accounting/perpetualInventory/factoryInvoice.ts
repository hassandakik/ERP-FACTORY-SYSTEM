/**
 * Factory invoices in the ledger (wave 8.4).
 *
 * A finalized factory order (and a dispatch-batch invoice, which is stored as
 * a finalized order) has always reached only customer_balances and the
 * readers that rebuild the receivable from customer_orders.grand_total. Once
 * the company's cut-over applies, the invoice also posts a linked journal,
 * INV-GL-{company}-{order}:
 *
 *   Dr customer ledger        grand total less the charges that already have
 *                             their own CHARGE- voucher (Dr customer / Cr
 *                             charge account)
 *      Cr Factory Bale Sales Income   the same amount
 *   Dr Cost of Goods Sold     the recorded cost of the order's bales
 *      Cr Factory Finished Goods      the same amount
 *
 * The factory customer readers that rebuild the invoice from grand_total skip
 * INV-% vouchers, so the receivable is not counted twice there; the ledger
 * readers (trial balance, net position, the generic customer balance) now see
 * the invoice they were missing.
 *
 * The journal is derived from the order's current state and replaced whole by
 * syncFactoryInvoiceTx, which finalize, dispatch invoicing, the V3 load
 * finalize, un-finalize and every path that re-prices a finalized order call.
 *
 * An invoice in a currency other than USD (a dispatch batch can carry one)
 * posts at the company's confirmed factory rate dated on or before the invoice
 * date (wave 17 B, owner decision 3): the latest manual rate, else the latest
 * recorded (auto) rate, never a later one (findFactoryFxRateOnOrBefore, the
 * factory POS rule). Its lines are normalized like the factory POS receipt:
 * USD base in debit/credit, the native amounts in transaction_*, the factory
 * rate (USD per unit) as the historical rate. The receivable and the revenue
 * are in the invoice currency; the cost of the bales is USD (bale cost is USD
 * material cost), so the COGS lines are USD lines of the same voucher. An
 * invoice with no such rate is refused (409 FACTORY_INVOICE_RATE_UNCONFIRMED)
 * before anything is posted, and one already finalized without a journal is
 * listed by listUnpostedFactoryInvoices. Before: such an invoice posted
 * nothing and was only listed.
 */
import { sql } from "drizzle-orm";

import type { DatabaseOrTransaction, DbTransaction } from "../../../db";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { findFactoryFxRateOnOrBefore, normalizeFactoryCurrency } from "../../factory/factoryFxRateOnDate";
import { hasLiveFinancialTripTx } from "../../factory/dispatchTripFinancialGuards";
import { getInventoryCutover, isPerpetualInventoryActive } from "./cutover";
import {
  isSupplierPartnerCompany,
  ledgerAccountByCodeTx,
  removeLinkedJournalTx,
  systemAccountIdsTx,
} from "./linkedJournal";
import { postFactoryInvoiceJournalTx } from "./factoryInvoicePosting";
import { FactoryInvoiceRateRefusalError } from "./factoryInvoiceRateRefusal";
import type { UnpostedFactoryInvoice } from "./factoryInvoiceTypes";

export { FACTORY_INVOICE_SOURCE } from "./factoryInvoicePosting";
export {
  FACTORY_INVOICE_RATE_UNCONFIRMED,
  FACTORY_INVOICE_RATE_UNCONFIRMED_MESSAGE,
  FactoryInvoiceRateRefusalError,
} from "./factoryInvoiceRateRefusal";
export type { UnpostedFactoryInvoice } from "./factoryInvoiceTypes";

/**
 * Voucher numbers are unique across companies while each company runs its own
 * invoice sequence, so the journal is numbered by company and order; the INV-
 * prefix is what the factory customer readers skip. The invoice number is in
 * the description.
 */
export const factoryInvoiceVoucherNumber = (companyId: number, orderId: number) => `INV-GL-${companyId}-${orderId}`;

async function rows<T>(executor: DatabaseOrTransaction, query: ReturnType<typeof sql>): Promise<T[]> {
  return (await executor.execute(query)).rows as T[];
}

interface InvoiceRow {
  status: string;
  invoice_number: string | null;
  customer_id: number;
  grand_total: string | null;
  invoice_date: string | null;
  deleted_at: string | null;
  currency: string | null;
}

/** The customer's ledger account, created and linked as the charge vouchers do when missing. */
export async function customerLedgerAccountTx(
  tx: DbTransaction,
  companyId: number,
  customerId: number
): Promise<number> {
  const [customer] = await rows<{ ledger_account_id: number | null; legal_name: string | null }>(
    tx,
    sql`SELECT ledger_account_id, legal_name FROM customers WHERE id = ${customerId} AND company_id = ${companyId}`
  );
  if (customer?.ledger_account_id) return customer.ledger_account_id;
  const accountId = await ledgerAccountByCodeTx(
    tx,
    companyId,
    `CUST-${customerId}`,
    customer?.legal_name || `Customer ${customerId}`,
    "Asset"
  );
  await tx.execute(
    sql`UPDATE customers SET ledger_account_id = ${accountId} WHERE id = ${customerId} AND company_id = ${companyId}`
  );
  return accountId;
}

/**
 * Posts (replacing any earlier one) the ledger journal of a factory invoice.
 * Returns the journal's id, or null when nothing is posted.
 */
export async function syncFactoryInvoiceTx(
  tx: DbTransaction,
  companyId: number,
  orderId: number
): Promise<number | null> {
  // Phase 4 safety net: a physical truck can already have real receivable
  // vouchers. Recreating this legacy FULL invoice receivable before Phase 8
  // clearing/consolidation would debit the same customer twice. Apply this at
  // the shared journal writer, not just the UI's /finalize route.
  if (await hasLiveFinancialTripTx(tx, companyId, orderId)) {
    throw new Error(
      "DISPATCH_CONSOLIDATION_REQUIRED: Trip receivables have already been posted. Use the dedicated one-invoice consolidation and clearing workflow."
    );
  }
  await removeLinkedJournalTx(tx, companyId, factoryInvoiceVoucherNumber(companyId, orderId));

  const [order] = await rows<InvoiceRow>(
    tx,
    sql`
      SELECT co.status, co.invoice_number, co.customer_id, co.grand_total::text AS grand_total,
             COALESCE(co.finalized_at, co.created_at)::date::text AS invoice_date,
             co.deleted_at::text AS deleted_at, b.currency
        FROM customer_orders co
        LEFT JOIN customer_dispatch_batches b ON b.id = co.dispatch_batch_id AND b.company_id = co.company_id
       WHERE co.id = ${orderId} AND co.company_id = ${companyId}
    `
  );
  if (!order || order.status !== "FINALIZED" || order.deleted_at !== null || !order.invoice_number) return null;
  if (!order.invoice_date) return null;
  if (await isSupplierPartnerCompany(tx, companyId)) return null;
  // Customer receivables and sales revenue must always reach the ledger.
  // The inventory cut-over gates COGS/finished-goods only, not the invoice itself.
  const postInventoryCost = await isPerpetualInventoryActive(tx, companyId, order.invoice_date);

  // Charges with their own CHARGE- voucher already debit the customer.
  const [vouchered] = await rows<{ amount: string }>(
    tx,
    sql`
      SELECT COALESCE(SUM(c.amount), 0)::text AS amount
        FROM customer_order_charges c
        JOIN vouchers v ON v.company_id = ${companyId} AND v.deleted_at IS NULL
                       AND COALESCE(v.optional, false) = false
                       AND (
                         v.id = c.voucher_id
                         OR (
                           c.voucher_id IS NULL
                           AND (
                             v.voucher_number = 'CHARGE-PRE-' || ${orderId}::text || '-' || c.id::text
                             OR v.voucher_number LIKE 'CHARGE-' || ${order.invoice_number} || '-' || c.id::text || '-%'
                           )
                           AND EXISTS (
                             SELECT 1 FROM voucher_entries ve
                              WHERE ve.voucher_id = v.id
                                AND ve.customer_id = ${order.customer_id}
                                AND ABS(COALESCE(ve.debit_amount, 0) - COALESCE(ve.credit_amount, 0) - c.amount) < 0.005
                           )
                         )
                       )
       WHERE c.order_id = ${orderId}
    `
  );
  const resolveMoneyOrderGrandTotal = () => toMoney(order.grand_total ?? 0)
    .minus(toMoney(vouchered?.amount ?? 0));
  const receivable = resolveMoneyOrderGrandTotal()
    .toDecimalPlaces(2);
  const [cost] = postInventoryCost
    ? await rows<{ cost: string }>(
        tx,
        sql`
      SELECT COALESCE(SUM(b.total_cost), 0)::text AS cost
        FROM customer_order_bales cob
        JOIN factory_bales b ON b.id = cob.bale_id AND b.company_id = ${companyId}
       WHERE cob.order_id = ${orderId}
    `
      )
    : [{ cost: "0" }];
  const cogs = postInventoryCost ? toMoney(cost?.cost ?? 0).toDecimalPlaces(2) : new MoneyDecimal(0);
  if (receivable.isZero() && cogs.isZero()) return null;
  const currency = normalizeFactoryCurrency(order.currency);
  const rate = await findFactoryFxRateOnOrBefore(tx, companyId, currency, order.invoice_date);
  if (!rate) throw new FactoryInvoiceRateRefusalError(currency, order.invoice_date);
  const zero = new MoneyDecimal(0);
  const accounts = postInventoryCost
    ? await systemAccountIdsTx(tx, companyId, ["COGS", "FACTORY_FINISHED_GOODS"])
    : new Map<string, number>();
  const revenueAccountId = await ledgerAccountByCodeTx(
    tx,
    companyId,
    "FACTORY_BALE_SALES_INCOME",
    "Factory Bale Sales Income",
    "Income"
  );
  const customerAccountId = await customerLedgerAccountTx(tx, companyId, order.customer_id);
  const number = factoryInvoiceVoucherNumber(companyId, orderId);
  const invoice = order.invoice_number;
  return postFactoryInvoiceJournalTx(tx, {
    companyId,
    orderId,
    order: { customer_id: order.customer_id, invoice_date: order.invoice_date },
    invoice,
    number,
    currency,
    rate,
    receivable,
    cogs,
    zero,
    postInventoryCost,
    accounts,
    revenueAccountId,
    customerAccountId,
  });
}

/**
 * Finalized invoices dated on or after the company's cut-over that carry no
 * ledger journal: an invoice in a currency with no confirmed factory rate on
 * or before its date (finalized before wave 17 B, when such an invoice was
 * not refused), or any other invoice left unposted.
 */
export async function listUnpostedFactoryInvoices(
  executor: DatabaseOrTransaction,
  companyId: number
): Promise<UnpostedFactoryInvoice[]> {
  const cutover = await getInventoryCutover(executor, companyId);
  if (!cutover) return [];
  const result = await rows<{
    id: number;
    invoice_number: string;
    invoice_date: string;
    currency: string | null;
    grand_total: string;
  }>(
    executor,
    sql`
      SELECT co.id, co.invoice_number, COALESCE(co.finalized_at, co.created_at)::date::text AS invoice_date,
             b.currency, co.grand_total::text AS grand_total
        FROM customer_orders co
        LEFT JOIN customer_dispatch_batches b ON b.id = co.dispatch_batch_id AND b.company_id = co.company_id
       WHERE co.company_id = ${companyId} AND co.status = 'FINALIZED' AND co.deleted_at IS NULL
         AND co.invoice_number IS NOT NULL
         AND COALESCE(co.finalized_at, co.created_at)::date >= ${cutover.effectiveFrom}::date
         AND NOT EXISTS (
           SELECT 1 FROM vouchers v
            WHERE v.company_id = ${companyId} AND v.deleted_at IS NULL
              AND v.voucher_number = 'INV-GL-' || ${companyId}::text || '-' || co.id::text
         )
       ORDER BY co.id
    `
  );
  const unposted: UnpostedFactoryInvoice[] = [];
  for (const row of result) {
    if (toMoney(row.grand_total).isZero()) continue;
    const currency = normalizeFactoryCurrency(row.currency);
    const rated = await findFactoryFxRateOnOrBefore(executor, companyId, currency, row.invoice_date);
    unposted.push({
      orderId: row.id,
      invoiceNumber: row.invoice_number,
      invoiceDate: row.invoice_date,
      currency,
      grandTotal: toMoney(row.grand_total).toFixed(2),
      reason: rated ? "not posted" : "no confirmed exchange rate on or before the invoice date",
    });
  }
  return unposted;
}

/** Re-syncs the invoice journal of every order whose charge a voucher carries (the voucher changed). */
export async function syncFactoryInvoiceForChargeVoucherTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number
): Promise<void> {
  const orders = await rows<{ order_id: number }>(
    tx,
    sql`
      SELECT DISTINCT c.order_id FROM customer_order_charges c
        JOIN customer_orders co ON co.id = c.order_id AND co.company_id = ${companyId}
       WHERE c.voucher_id = ${voucherId}
    `
  );
  for (const { order_id } of orders) await syncFactoryInvoiceTx(tx, companyId, order_id);
}
