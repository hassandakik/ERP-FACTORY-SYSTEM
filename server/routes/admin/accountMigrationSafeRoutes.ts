import type { Express } from "express";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, type DbTransaction } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { deleteInfrastructurePostingIdentityForVoucherTx } from "../../services/accounting/infrastructureVoucherIdentity";
import { auditLog, ledgerAccounts, voucherEntries, vouchers } from "@shared/schema";
import {
  assertDestinationControlReferencesAreClear,
  restoreAccountMigrationControlReferences,
} from "../../services/admin/accountMigrationControlReferences";
import {
  AccountMigrationConflict,
  EXECUTE_ACTION,
  UNDO_ACTION,
  applyAccountMigrationDatabaseScope,
  idArray,
  lockCompanies,
  positiveInt,
  registerAccountMigrationPendingRoutes,
  resolveAccountMigrationDatabaseScope,
  respondWithError,
  sameIds,
  savedMigration,
} from "./registerAccountMigrationPendingRoutes";
import { registerAccountMigrationExecuteRoutes } from "./registerAccountMigrationExecuteRoutes";
import { registerStatementHandoverRoutes } from "./registerStatementHandoverRoutes";
import { registerLegacyFreightAdjustmentRoutes } from "./registerLegacyFreightAdjustmentRoutes";
import {
  restoreMigrationCustomerLinks,
  snapshotMigrationCustomerLedgerClosings,
} from "../../services/accounting/accountMigration/customerLinks";
import { validateRequest } from "../../lib/validateRequest";
import { undoAccountMigrationInput } from "./accountMigrationWriteSchemas";
import type { SavedMigrationV2 } from "../../services/admin/accountMigrationTypes";
import { updateVoucherEntryTx } from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";

export function registerAccountMigrationSafeRoutes(app: Express) {
  registerAccountMigrationPendingRoutes(app);
  registerAccountMigrationExecuteRoutes(app);
  registerStatementHandoverRoutes(app);
  registerLegacyFreightAdjustmentRoutes(app);
  registerAccountMigrationUndoRoutes(app);
}

/** Points each split source line back at its original account and removes the destination voucher. */
async function restoreSplitVouchersTx(tx: DbTransaction, saved: SavedMigrationV2, destCompanyId: number) {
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

function registerAccountMigrationUndoRoutes(app: Express) {
  app.post(
    "/api/admin/account-migration/undo",
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(undoAccountMigrationInput),
    async (req, res, next) => {
      const accountIds = idArray(
        Array.isArray(req.body?.accounts)
          ? req.body.accounts.map((account: { accountId?: unknown } | null | undefined) => account?.accountId)
          : null
      );
      const movedVoucherIds = idArray(req.body?.movedVoucherIds, true);
      const srcCompanyId = positiveInt(req.body?.srcCompanyId);
      const destCompanyId = positiveInt(req.body?.destCompanyId);
      if (!accountIds || !movedVoucherIds || !srcCompanyId || !destCompanyId) {
        return res.status(400).json({ message: "Invalid migration undo payload." });
      }

      try {
        const databaseScope = await resolveAccountMigrationDatabaseScope(req, srcCompanyId, destCompanyId);
        const recentLogs = await db
          .select()
          .from(auditLog)
          .where(and(eq(auditLog.action, EXECUTE_ACTION), eq(auditLog.companyId, srcCompanyId)))
          .orderBy(desc(auditLog.createdAt))
          .limit(100);
        const audit = recentLogs.find((row) => {
          const saved = savedMigration(row.changes);
          return (
            saved !== null &&
            saved.destCompanyId === destCompanyId &&
            sameIds(saved.accountIds, accountIds) &&
            sameIds(saved.movedVoucherIds, movedVoucherIds)
          );
        });
        if (!audit) return next();
        const saved = savedMigration(audit.changes);
        if (!saved) return next();

        const [alreadyUndone] = await db
          .select({ id: auditLog.id })
          .from(auditLog)
          .where(and(eq(auditLog.action, UNDO_ACTION), eq(auditLog.recordIdentifier, saved.migrationId)))
          .limit(1);
        if (alreadyUndone) {
          return res.status(409).json({ message: "This migration has already been undone." });
        }

        await db.transaction(async (tx) => {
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
          const customerLedgerClosings = await snapshotMigrationCustomerLedgerClosings(
            tx,
            destCompanyId,
            customerLinks
          );

          const sourceCodes = await tx
            .select({ id: ledgerAccounts.id, code: ledgerAccounts.code })
            .from(ledgerAccounts)
            .where(eq(ledgerAccounts.companyId, srcCompanyId));
          const sourceCodeOwners = new Map(sourceCodes.map((account) => [account.code, account.id]));
          const validateSavedAccounts = () => {
            for (const account of saved.accounts) {
              const owner = sourceCodeOwners.get(account.originalCode);
              if (owner !== undefined && owner !== account.accountId) {
                throw new AccountMigrationConflict(
                  `Another source-company account now uses code ${account.originalCode}.`
                );
              }
            }
          };
          validateSavedAccounts();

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

          const recordMigrationUndo = () =>
            tx.insert(auditLog).values({
              userId: String(req.session?.userId ?? "system"),
              username: String(req.session?.username ?? "system"),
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

        return res.json({ success: true, restoredAccountCount: accountIds.length });
      } catch (error: unknown) {
        return respondWithError(res, error);
      }
    }
  );
}
