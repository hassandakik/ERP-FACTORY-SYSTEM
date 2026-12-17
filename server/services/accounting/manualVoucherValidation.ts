// Extracted from ./closedManagementLedgerCorrection.ts
import { and, eq, sql } from "drizzle-orm";
import { ledgerAccounts } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { VoucherCorrectionError } from "./voucherCorrection";
import { isStockVoucherTx } from "./voucherReversal";
import type { VoucherEntryInsertFields } from "./account/accountingTypes";

const MANUAL_TYPES = new Set([
  "manual-journal",
  "manual-journal-legacy",
  "payment-receipt",
  "payment-receipt-legacy",
  "management-ledger-replacement",
]);
export const refuse = (message: string): never => {
  throw new VoucherCorrectionError(409, "MANAGEMENT_CORRECTION_REVIEW_REQUIRED", message);
};
/** Only ordinary, provably manual postings are eligible. Linked documents
 * must use their dedicated source lifecycle instead of a GL-only correction. */
export async function assertStandalone(tx: DbTransaction, companyId: number, voucherId: number) {
  const r = await tx.execute(sql`
    SELECT source_type FROM accounting_posting_requests WHERE company_id=${companyId} AND voucher_id=${voucherId}
  `);
  if (!r.rows.length || r.rows.some((r) => !MANUAL_TYPES.has(String(r.source_type))))
    refuse("The original posting is not a verified standalone manual voucher. Correct its source document instead.");
  await assertNoLinkedManualVoucherSources(tx, companyId, voucherId);
}

export async function assertNoLinkedManualVoucherSources(tx: DbTransaction, companyId: number, voucherId: number) {
  const links = await tx.execute(sql`
    SELECT EXISTS(SELECT 1 FROM purchase_orders WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM property_payments WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM property_monthly_ledger WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM accounting_rental_expense_links WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM employee_bonuses WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM salary_advances WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM factory_worker_advances WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM customer_order_charges WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM inter_company_transfers WHERE from_voucher_id=${voucherId} OR to_voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM intercompany_payment_requests WHERE from_voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM intercompany_receipt_local_charge_vouchers WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM factory_offload_additional_charges WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM properties_cutover_voucher_history WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM accounting_fx_realizations WHERE voucher_id=${voucherId})
      AS linked
  `);
  if (links.rows[0]?.linked || (await isStockVoucherTx(tx, companyId, voucherId)))
    refuse(
      "This voucher has linked stock, payroll, rental, intercompany or other source records; use the corresponding correction workflow."
    );
}
type CorrectionEntry = Pick<
  VoucherEntryInsertFields,
  "transactionCurrency" | "fixedAssetId" | "factorySupplierId" | "ledgerAccountId" | "historicalExchangeRate"
>;
export const rateKey = (value: unknown) =>
  value == null || value === "" ? null : new MoneyDecimal(String(value)).toDecimalPlaces(10).toFixed(10);
/** Foreign-currency corrections keep the original transaction currency and
 * its original historical rate: the change is a transaction correction, not
 * an FX gain or loss, and today's rate is never applied to history. */
function assertTargetCurrency(e: CorrectionEntry, fx: { currency: string; rate: string | null }) {
  const currency = e.transactionCurrency ?? "USD";
  if (currency !== "USD" && currency !== fx.currency)
    refuse("A correction cannot introduce another transaction currency.");
  if (currency !== "USD" && (fx.rate == null || rateKey(e.historicalExchangeRate) !== fx.rate))
    refuse(
      "A historical foreign-currency correction must use the original exchange rate. Record a rate difference as an FX revaluation, not as a transaction correction."
    );
}
async function assertTargetAccount(tx: DbTransaction, companyId: number, ledgerAccountId: number) {
  const [account] = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.id, ledgerAccountId)));
  if (
    !account ||
    /inventory|stock|goods.in.transit|loan|intercompany|advance|clearing/i.test(
      [account.code, account.name, account.subType].join(" ")
    )
  )
    refuse("A restricted control or allocation account requires its source workflow.");
}
export async function assertTargets(
  tx: DbTransaction,
  companyId: number,
  entries: readonly CorrectionEntry[],
  fx: { currency: string; rate: string | null }
) {
  for (const e of entries) {
    assertTargetCurrency(e, fx);
    if (e.fixedAssetId != null || e.factorySupplierId != null)
      refuse("Fixed-asset and factory-linked corrections require source-specific review.");
    if (e.ledgerAccountId != null) await assertTargetAccount(tx, companyId, e.ledgerAccountId);
  }
}
