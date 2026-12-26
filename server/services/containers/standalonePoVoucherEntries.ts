import { voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { normalizedUsdFields } from "../../routes/containers/accounting/standalone-po-repair-helpers";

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
    await tx
      .update(voucherEntries)
      .set({
        ledgerAccountId: purchasesAccountId,
        supplierId: null,
        ...normalizedUsdFields(grossTotal, 0),
        narration: `PO ${po.poNumber} - Purchases (standalone repair)`,
      })
      .where(eq(voucherEntries.id, debitEntry.id));
  } else {
    const [createdDebit] = await tx
      .insert(voucherEntries)
      .values({
        voucherId,
        ledgerAccountId: purchasesAccountId,
        supplierId: null,
        ...normalizedUsdFields(grossTotal, 0),
        narration: `PO ${po.poNumber} - Purchases (standalone repair)`,
      })
      .returning({ id: voucherEntries.id });
    retainedIds.add(createdDebit.id);
  }

  if (creditEntry) {
    retainedIds.add(creditEntry.id);
    await tx
      .update(voucherEntries)
      .set({
        ledgerAccountId: null,
        supplierId: po.supplierId,
        ...normalizedUsdFields(0, grossTotal),
        narration: `PO ${po.poNumber} - Supplier (standalone repair)`,
      })
      .where(eq(voucherEntries.id, creditEntry.id));
  } else {
    const [createdCredit] = await tx
      .insert(voucherEntries)
      .values({
        voucherId,
        ledgerAccountId: null,
        supplierId: po.supplierId,
        ...normalizedUsdFields(0, grossTotal),
        narration: `PO ${po.poNumber} - Supplier (standalone repair)`,
      })
      .returning({ id: voucherEntries.id });
    retainedIds.add(createdCredit.id);
  }
  return retainedIds;
}
