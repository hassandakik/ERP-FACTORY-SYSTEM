import { and, eq, inArray } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { deleteInfrastructurePostingIdentityForVoucherTx } from "../accounting/infrastructureVoucherIdentity";
import { voucherEntries, vouchers } from "@shared/schema";
import { AccountMigrationConflict } from "../../routes/admin/registerAccountMigrationPendingRoutes";
import type { SavedMigrationV2 } from "./accountMigrationTypes";
import { updateVoucherEntryTx } from "../accounting/voucher-entry-writes/voucherEntryWrites";

/** Points each split source line back at its original account and removes the destination voucher. */
export async function restoreSplitVouchersTx(tx: DbTransaction, saved: SavedMigrationV2, destCompanyId: number) {
  for (const split of saved.splitVouchers) {
    if (split.remappedEntries.length > 0) {
      const currentRows = await tx
        .select({ id: voucherEntries.id, ledgerAccountId: voucherEntries.ledgerAccountId })
        .from(voucherEntries)
        .where(
          inArray(
            voucherEntries.id,
            split.remappedEntries.map((entry) => entry.entryId)
          )
        );
      verifyRemappedRows();
      for (const remapped of split.remappedEntries) {
        await updateVoucherEntryTx(tx, remapped.entryId, { ledgerAccountId: remapped.originalLedgerAccountId });
      }

      function verifyRemappedRows() {
        if (
          currentRows.length !== split.remappedEntries.length ||
          currentRows.some((entry) => entry.ledgerAccountId !== split.sourceClearingAccountId)
        ) {
          throw new AccountMigrationConflict(
            `Source voucher ${split.sourceVoucherId} changed after migration and cannot be undone automatically.`
          );
        }
      }
    }
    await deleteInfrastructurePostingIdentityForVoucherTx(tx, split.destinationVoucherId);
    await tx
      .delete(vouchers)
      .where(and(eq(vouchers.id, split.destinationVoucherId), eq(vouchers.companyId, destCompanyId)));
  }
}
