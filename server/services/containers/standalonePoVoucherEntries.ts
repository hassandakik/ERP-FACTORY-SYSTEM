import type { DbTransaction } from "../../db";
import { normalizedUsdFields } from "../../routes/containers/accounting/standalone-po-repair-helpers";
import { insertVoucherEntryIdsTx, updateVoucherEntryTx } from "../accounting/voucher-entry-writes/voucherEntryWrites";

/** Rewrites a standalone PO voucher as one Purchases debit and one supplier credit; returns the entry ids kept. */
export async function rewriteStandalonePoEntriesTx(
  tx: DbTransaction,
  {
    purchasesAccountId,
    po,
    debitEntries,
    creditEntries,
    grossTotal,
    voucherId,
  }: {
    purchasesAccountId: number;
    po: { poNumber: string; supplierId: number | null };
    debitEntries: { id: number }[];
    creditEntries: { id: number }[];
    grossTotal: number;
    voucherId: number;
  }
) {
  const debitEntry = debitEntries[0];
  const creditEntry = creditEntries[0];
  const retainedIds = new Set<number>();

  if (debitEntry) {
    retainedIds.add(debitEntry.id);
    await updateVoucherEntryTx(tx, debitEntry.id, {
      ledgerAccountId: purchasesAccountId,
      supplierId: null,
      ...normalizedUsdFields(grossTotal, 0),
      narration: `PO ${po.poNumber} - Purchases (standalone repair)`,
    });
  } else {
    const [createdDebit] = await insertVoucherEntryIdsTx(tx, {
      voucherId,
      ledgerAccountId: purchasesAccountId,
      supplierId: null,
      ...normalizedUsdFields(grossTotal, 0),
      narration: `PO ${po.poNumber} - Purchases (standalone repair)`,
    });
    retainedIds.add(createdDebit.id);
  }

  if (creditEntry) {
    retainedIds.add(creditEntry.id);
    await updateVoucherEntryTx(tx, creditEntry.id, {
      ledgerAccountId: null,
      supplierId: po.supplierId,
      ...normalizedUsdFields(0, grossTotal),
      narration: `PO ${po.poNumber} - Supplier (standalone repair)`,
    });
  } else {
    const [createdCredit] = await insertVoucherEntryIdsTx(tx, {
      voucherId,
      ledgerAccountId: null,
      supplierId: po.supplierId,
      ...normalizedUsdFields(0, grossTotal),
      narration: `PO ${po.poNumber} - Supplier (standalone repair)`,
    });
    retainedIds.add(createdCredit.id);
  }
  return retainedIds;
}
