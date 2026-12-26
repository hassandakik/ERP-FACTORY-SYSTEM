// Extracted from ../../routes/vouchers/voucherJournalRoutes.ts
import { syncEmployeeBalancesFromEntries } from "../../routes/helpers/_helpers";
import { voucherEntries } from "@shared/schema";
import { rebalanceVoucherRoundingTx } from "../accounting/engineRounding";
import { syncJournalToOrderCharge } from "../../routes/vouchers/syncJournalToOrderCharge";
import type { DbTransaction } from "../../db";
import type { buildJournalEditEntries } from "../../routes/vouchers/buildJournalEditEntries";
import { insertVoucherEntriesReturningTx } from "../accounting/voucher-entry-writes/voucherEntryWrites";
export async function insertJournalEditEntriesTx(
  tx: DbTransaction,
  companyId: number,
  oldEntries: (typeof voucherEntries.$inferSelect)[],
  voucherEntriesToCreate: ReturnType<typeof buildJournalEditEntries>,
  state: { voucherId: number; wasOptional: boolean | null; optional: boolean | null }
) {
  const { voucherId } = state;
  // Batch insert all new voucher entries
  const insertedEntries = await insertVoucherEntriesReturningTx(tx, voucherEntriesToCreate);
  // Phase 22 A (D3): the rounding remainder of an engine voucher's new lines.
  await rebalanceVoucherRoundingTx(tx, { companyId, voucherId });

  // Wave 12: employee balances move in this transaction (reverse the old
  // lines, apply the new), and the edit is audited with the full
  // before/after snapshot before it commits.
  if (!state.wasOptional) {
    await syncEmployeeBalancesFromEntries(oldEntries, companyId, true, tx);
  }
  if (!state.optional) {
    await syncEmployeeBalancesFromEntries(insertedEntries, companyId, false, tx);
  }
  // Sync order charges: a customer line + a CR ledger line matching a charge
  // on one of their orders updates that charge, in this transaction.
  await syncJournalToOrderCharge(tx, companyId, insertedEntries, voucherId);
}
