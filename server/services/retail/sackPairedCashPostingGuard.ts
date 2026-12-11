import { AsyncLocalStorage } from "node:async_hooks";
import { and, eq, sql } from "drizzle-orm";
import { voucherEntries, vouchers } from "@shared/schema";
import { PostingValidationError } from "../accounting/postingValidationError";
import type { DbTransaction } from "../../db";
import { sackPaymentEnabled } from "./factorySackPaymentContracts";
import { resultRows } from "../../lib/queryResult";
import type { VoucherEntryInsertFields, VoucherInsertFields } from "../accounting/account/accountingTypes";

// This capability is held only while a validated paired settlement posts one
// specific leg in its own transaction. A voucher number/source supplied by
// a generic form cannot authorize an unallocated settlement.
const paired = new AsyncLocalStorage<{
  tx: DbTransaction;
  companyId: number;
}>();
export function withPairedCashLeg<T>(tx: DbTransaction, companyId: number, run: () => Promise<T>) {
  return paired.run({ tx, companyId }, run);
}
async function isCashPosting(
  tx: DbTransaction,
  companyId: number,
  voucher: Pick<VoucherInsertFields, "voucherType">,
  entries: VoucherEntryInsertFields[]
) {
  const looksLikeCash =
    ["payment", "receipt"].includes(String(voucher.voucherType).toLowerCase()) ||
    entries.some((e) => e.bankAccountId != null);
  if (!looksLikeCash) {
    const ledgers = entries.flatMap((e) => (e.ledgerAccountId == null ? [] : [Number(e.ledgerAccountId)]));
    if (!ledgers.length) return false;
    const [cash] = resultRows(
      await tx.execute(sql`SELECT id FROM ledger_accounts WHERE company_id=${companyId}
     AND id IN (${sql.join(
       ledgers.map((n) => sql`${n}`),
       sql`,`
     )}) AND account_type IN ('Bank','Cash') LIMIT 1`)
    );
    if (!cash) return false;
  }
  return true;
}

export async function assertPairedCashOwnershipTx(
  tx: DbTransaction,
  companyId: number,
  voucher: Pick<VoucherInsertFields, "voucherType" | "optional" | "reversalOfVoucherId">,
  entries: VoucherEntryInsertFields[]
) {
  const context = paired.getStore();
  if (context?.tx === tx && context.companyId === companyId) return;
  // Exact reversal of a source-owned receipt is controlled by its own workflow.
  // Each actual paired cash voucher is independently protected from generic reversal.
  if (voucher.reversalOfVoucherId != null || voucher.optional) return;
  const outgoing = entries
    .filter((e) => Number(e.debitAmount ?? 0) > 0 && e.supplierId != null)
    .map((e) => Number(e.supplierId));
  const incoming = entries
    .filter((e) => Number(e.creditAmount ?? 0) > 0 && e.customerId != null)
    .map((e) => Number(e.customerId));
  const aliases = entries
    .filter((e) => Number(e.creditAmount ?? 0) > 0 && e.ledgerAccountId != null)
    .map((e) => Number(e.ledgerAccountId));
  if (!outgoing.length && !incoming.length && !aliases.length) return;
  if (!(await isCashPosting(tx, companyId, voucher, entries))) return;
  const ids = (values: (number | string)[]) =>
    values.length
      ? sql.join(
          values.map((n) => sql`${n}`),
          sql`,`
        )
      : sql`NULL`;
  const [linked] = resultRows(
    await tx.execute(sql`
   SELECT id FROM retail_stock_operations party WHERE company_id=${companyId} AND (
      ${sackPaymentEnabled()} OR EXISTS (
        SELECT 1 FROM retail_stock_operations p WHERE p.company_id=party.company_id AND
          ((p.operation_type='sack_cash_payment' AND p.metadata->>'supplierId'=party.metadata->>'supplierId') OR
           (p.operation_type='sack_cash_factory_witness' AND p.metadata->>'customerId'=party.metadata->>'customerId'))))
    AND (
     (operation_type='sack_source_reservation' AND (metadata->>'supplierId')::text IN (${ids(outgoing.map(String))}))
     OR (operation_type='sack_factory_claim' AND EXISTS(SELECT 1 FROM customers c
       WHERE c.company_id=${companyId} AND c.id::text=party.metadata->>'customerId'
       AND (c.id IN (${ids(incoming)}) OR c.ledger_account_id IN (${ids(aliases)})))))
   LIMIT 1`)
  );
  if (linked)
    throw new PostingValidationError(
      "SACK_PAIRED_CASH_REQUIRED",
      "Use the Factory sack paired payment workflow to record both cash movements and allocate the actual transfer"
    );
}

/** Legacy entry editors and optional-voucher activation write stored lines
 * directly. Check the resulting live voucher inside their transaction, just
 * as the central posting engine checks a newly created document. */
export async function assertStoredPairedCashOwnershipTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number,
  activate = false
) {
  const [voucher] = await tx
    .select({
      voucherType: vouchers.voucherType,
      optional: vouchers.optional,
      reversalOfVoucherId: vouchers.reversalOfVoucherId,
    })
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId)))
    .limit(1);
  if (!voucher) throw Error("Voucher does not belong to its posting company");
  if (voucher.optional && !activate) return;
  const lines = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucherId)));
  await assertPairedCashOwnershipTx(
    tx,
    companyId,
    { ...voucher, optional: false },
    lines.map((e) => ({
      ...e,
      debitAmount: e.debitAmount ?? "0",
      creditAmount: e.creditAmount ?? "0",
    }))
  );
}
