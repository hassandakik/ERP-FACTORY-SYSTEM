// Extracted from ../../../routes/vouchers/sales-update/optional.ts
import { assertStoredPairedCashOwnershipTx } from "../../retail/sackPairedCashPostingGuard";
import { type DbTransaction } from "../../../db";
import { voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import { assertPostingLedgerLeavesTx } from "../../accounting/postableLedgerAccountPolicy";
import { assertStoredVoucherLinesValidTx } from "../../accounting/voucher/voucherEntryReplacement";

export async function assertOptionalVoucherActivationTx(
  tx: DbTransaction,
  lockedVoucher: Parameters<typeof assertStoredVoucherLinesValidTx>[1] & { companyId: number }
) {
  const id = lockedVoucher.id;
  await assertStoredVoucherLinesValidTx(tx, { ...lockedVoucher, optional: false });
  await assertStoredPairedCashOwnershipTx(tx, lockedVoucher.companyId, id, true);
  // A historic off-ledger draft may still point at a group account.
  // Re-check its saved target IDs before activating its ledger impact.
  const activationTargets = await tx
    .select({ ledgerAccountId: voucherEntries.ledgerAccountId })
    .from(voucherEntries)
    .where(eq(voucherEntries.voucherId, id));
  await assertPostingLedgerLeavesTx(
    tx,
    lockedVoucher.companyId,
    activationTargets.flatMap((entry) => (entry.ledgerAccountId == null ? [] : [entry.ledgerAccountId]))
  );
}
