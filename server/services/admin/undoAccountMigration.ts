import type { DbTransaction } from "../../db";
import type { MigrationCustomerLink } from "../accounting/accountMigration/customerLinks";
import { db } from "../../db";
import {
  applyAccountMigrationDatabaseScope,
  lockCompanies,
  AccountMigrationConflict,
  UNDO_ACTION,
} from "../../routes/admin/registerAccountMigrationPendingRoutes";
import { ledgerAccounts, vouchers, auditLog } from "@shared/schema";
import { inArray, eq, and } from "drizzle-orm";
import {
  assertDestinationControlReferencesAreClear,
  restoreAccountMigrationControlReferences,
} from "./accountMigrationControlReferences";
import {
  snapshotMigrationCustomerLedgerClosings,
  restoreMigrationCustomerLinks,
} from "../accounting/accountMigration/customerLinks";
import { restoreSplitVouchersTx } from "./restoreSplitVouchers";
import type { AccountMigrationDatabaseScope, SavedMigration } from "./accountMigrationTypes";

interface UndoAccountMigrationInput {
  databaseScope: AccountMigrationDatabaseScope;
  srcCompanyId: number;
  destCompanyId: number;
  accountIds: number[];
  saved: SavedMigration;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

async function restoreMigratedRecords(
  tx: DbTransaction,
  {
    saved,
    srcCompanyId,
    destCompanyId,
    customerLinks,
    customerLedgerClosings,
  }: {
    saved: SavedMigration;
    srcCompanyId: number;
    destCompanyId: number;
    customerLinks: MigrationCustomerLink[];
    customerLedgerClosings: Map<number, string>;
  }
) {
  // The accounts return to the source company before their source lines
  // are re-pointed at them (see the ordering note in execute).
  for (const account of saved.accounts) {
    await tx
      .update(ledgerAccounts)
      .set({ companyId: srcCompanyId, code: account.originalCode, parentId: null })
      .where(and(eq(ledgerAccounts.id, account.accountId), eq(ledgerAccounts.companyId, destCompanyId)));
  }
  if (saved.version === 2) {
    await restoreSplitVouchersTx(tx, saved, destCompanyId);
  }

  if (saved.movedVoucherIds.length > 0) {
    await tx
      .update(vouchers)
      .set({ companyId: srcCompanyId })
      .where(and(eq(vouchers.companyId, destCompanyId), inArray(vouchers.id, saved.movedVoucherIds)));
  }
  await restoreAccountMigrationControlReferences(tx, srcCompanyId, saved.controls);
  await restoreMigrationCustomerLinks(tx, srcCompanyId, customerLinks, customerLedgerClosings);
}

export function undoAccountMigration({
  databaseScope,
  srcCompanyId,
  destCompanyId,
  accountIds,
  saved,
  sessionUserId,
  sessionUsername,
}: UndoAccountMigrationInput) {
  return db.transaction(async (tx) => {
    await applyAccountMigrationDatabaseScope(tx, databaseScope);
    await lockCompanies(tx, srcCompanyId, destCompanyId);
    const currentAccounts = await tx
      .select({ id: ledgerAccounts.id, companyId: ledgerAccounts.companyId })
      .from(ledgerAccounts)
      .where(inArray(ledgerAccounts.id, accountIds));
    if (
      currentAccounts.length !== accountIds.length ||
      currentAccounts.some((account) => account.companyId !== destCompanyId)
    ) {
      throw new AccountMigrationConflict("One or more accounts are no longer in the destination company.");
    }

    await assertDestinationControlReferencesAreClear(tx, destCompanyId, accountIds);
    const customerLinks = saved.controls.customerLedgerLinks ?? [];
    const customerLedgerClosings = await snapshotMigrationCustomerLedgerClosings(tx, destCompanyId, customerLinks);

    const sourceCodes = await tx
      .select({ id: ledgerAccounts.id, code: ledgerAccounts.code })
      .from(ledgerAccounts)
      .where(eq(ledgerAccounts.companyId, srcCompanyId));
    const sourceCodeOwners = new Map(sourceCodes.map((account) => [account.code, account.id]));
    const validateSavedAccounts = () => {
      for (const account of saved.accounts) {
        const owner = sourceCodeOwners.get(account.originalCode);
        if (owner !== undefined && owner !== account.accountId) {
          throw new AccountMigrationConflict(`Another source-company account now uses code ${account.originalCode}.`);
        }
      }
    };
    validateSavedAccounts();
    await restoreMigratedRecords(tx, { saved, srcCompanyId, destCompanyId, customerLinks, customerLedgerClosings });

    const recordMigrationUndo = () =>
      tx.insert(auditLog).values({
        userId: String(sessionUserId ?? "system"),
        username: String(sessionUsername ?? "system"),
        companyId: srcCompanyId,
        action: UNDO_ACTION,
        tableName: "ledger_accounts",
        recordIdentifier: saved.migrationId,
        changes: {
          restoredAccountIds: accountIds,
          restoredVoucherIds: saved.movedVoucherIds,
          restoredSplitVoucherIds:
            saved.version === 2 ? saved.splitVouchers.map((item) => item.destinationVoucherId) : [],
          restoredRoleCashAccounts: saved.controls.roleCashAccounts.length,
          restoredLocationCashAccounts: saved.controls.locationCashAccounts.length,
        },
      });
    await recordMigrationUndo();
  });
}
