// Extracted from ./accountMigrationRoundTripRoutes.ts to keep that module under the source-size cap.
import type { Express, NextFunction, Request, Response } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { logger } from "../../lib/logger";

import {
  infrastructurePostingIdentity,
  insertInfrastructureVoucherTx,
} from "../../services/accounting/infrastructureVoucherIdentity";
import { assertCompaniesAccess, getCompanyAccessContext } from "../../security/companyAccessBoundary";
import { ledgerAccounts, voucherEntries } from "@shared/schema";
import { detachAccountMigrationControlReferences } from "./accountMigrationControlReferences";
import { migrationClearingAmounts, migrationDestinationTotal } from "./accountMigrationBalancePlan";
import {
  AccountMigrationRoundTripConflict,
  applyDatabaseScope,
  baseAmount,
  findMatchingMigration,
  getOrCreateMigrationClearingAccount,
  idArray,
  lockCompanies,
  migrationClearingCode,
  positiveInt,
  respondWithError,
} from "./getOrCreateMigrationClearingAccount";
import {
  finishRoundTripReturnTx,
  loadRoundTripReturnTx,
  planRoundTripVouchersTx,
} from "./registerAccountMigrationRoundTripRoutesSteps";
import { validateRequest } from "../../lib/validateRequest";
import { undoAccountMigrationInput } from "./accountMigrationWriteSchemas";

/**
 * Intercepts the normal account-migration undo only when the account received
 * new destination-company accounting activity after it was migrated.
 *
 * A literal undo is only safe before new activity exists. Once the user posts a
 * transaction in the temporary company, moving only the original vouchers back
 * leaves that new voucher pointing at an account owned by another company. That
 * is the cross-company history condition that previously produced zero/wrong
 * balances and read-only history on the next migration.
 *
 * In that case we perform a real reverse migration of the account's CURRENT
 * history. Exclusive vouchers move intact; shared vouchers are split through
 * clearing accounts, exactly like the safe forward migration. This makes the
 * supported workflow:
 *   Properties -> LSHI -> post transaction -> Move Back -> Properties.
 */
export function registerAccountMigrationRoundTripRoutes(app: Express) {
  app.post(
    "/api/admin/account-migration/undo",
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(undoAccountMigrationInput),
    async (req: Request, res: Response, next: NextFunction) => {
      const accountIds = idArray(
        Array.isArray(req.body?.accounts)
          ? req.body.accounts.map((account: { accountId?: unknown } | null | undefined) => account?.accountId)
          : null
      );
      const movedVoucherIds = idArray(req.body?.movedVoucherIds, true);
      const srcCompanyId = positiveInt(req.body?.srcCompanyId);
      const destCompanyId = positiveInt(req.body?.destCompanyId);
      if (!accountIds || !movedVoucherIds || !srcCompanyId || !destCompanyId) return next();

      try {
        const saved = await findMatchingMigration(srcCompanyId, destCompanyId, accountIds, movedVoucherIds);
        if (!saved) return next();

        const currentAccounts = await db
          .select({ id: ledgerAccounts.id, companyId: ledgerAccounts.companyId })
          .from(ledgerAccounts)
          .where(inArray(ledgerAccounts.id, accountIds));
        if (
          currentAccounts.length !== accountIds.length ||
          currentAccounts.some((account) => account.companyId !== destCompanyId)
        ) {
          return next();
        }

        const linkedEntries = await db
          .select({ voucherId: voucherEntries.voucherId })
          .from(voucherEntries)
          .where(inArray(voucherEntries.ledgerAccountId, accountIds));
        const currentVoucherIds = [...new Set(linkedEntries.map((entry) => entry.voucherId))];
        const originalDestinationVoucherIds = new Set<number>([
          ...saved.movedVoucherIds,
          ...(saved.version === 2 ? (saved.splitVouchers ?? []).map((item) => item.destinationVoucherId) : []),
        ]);
        const postMigrationVoucherIds = currentVoucherIds.filter((id) => !originalDestinationVoucherIds.has(id));

        // No new destination-company transaction exists: let the exact legacy
        // undo restore the original split vouchers byte-for-byte.
        if (postMigrationVoucherIds.length === 0) return next();

        const context = getCompanyAccessContext(req);
        await assertCompaniesAccess(context.userId, [srcCompanyId, destCompanyId]);
        const authorizedCompanyIds = [...new Set([srcCompanyId, destCompanyId])].sort((a, b) => a - b).join(",");

        const result = await db.transaction(async (tx) => {
          await applyDatabaseScope(tx, context.activeCompanyId, authorizedCompanyIds);
          await lockCompanies(tx, srcCompanyId, destCompanyId);

          const { originalCompany, temporaryCompany, beforeClosingById } = await loadRoundTripReturnTx(tx, {
            saved,
            accountIds,
            srcCompanyId,
            destCompanyId,
          });

          const selectedEntries = await tx
            .select()
            .from(voucherEntries)
            .where(inArray(voucherEntries.ledgerAccountId, accountIds));
          const touchedVoucherIds = [...new Set(selectedEntries.map((entry) => entry.voucherId))];
          const selectedAccountSet = new Set(accountIds);
          const movedBackVoucherIds: number[] = [];
          const splitBackVoucherIds: number[] = [];

          // POS cash-account mappings detach first (the tenant guard refuses to move a
          // referenced account); accounts then move before any line references them
          // there, since the ledger integrity guard checks each line's account company.
          const temporaryControls = await detachAccountMigrationControlReferences(tx, destCompanyId, accountIds);
          for (const savedAccount of saved.accounts) {
            await tx
              .update(ledgerAccounts)
              .set({ companyId: srcCompanyId, code: savedAccount.originalCode, parentId: null })
              .where(and(eq(ledgerAccounts.id, savedAccount.accountId), eq(ledgerAccounts.companyId, destCompanyId)));
          }

          if (touchedVoucherIds.length > 0) {
            const reconcileVoucherPlans = async () => {
              const { intactPlans, sharedPlans } = await planRoundTripVouchersTx(tx, {
                touchedVoucherIds,
                destCompanyId,
                temporaryCompany,
                selectedAccountSet,
              });
              movedBackVoucherIds.push(...intactPlans.map((item) => item.plan.voucherId));

              let temporaryClearingAccountId: number | null = null;
              let originalClearingAccountId: number | null = null;
              if (sharedPlans.length > 0) {
                const temporaryClearing = await getOrCreateMigrationClearingAccount(tx, {
                  companyId: destCompanyId,
                  code: migrationClearingCode("AM-TO", originalCompany.code),
                  name: `Account Migration Clearing - ${originalCompany.name}`,
                  accountType: "Asset",
                  selectedAccountIds: selectedAccountSet,
                });
                const originalClearing = await getOrCreateMigrationClearingAccount(tx, {
                  companyId: srcCompanyId,
                  code: migrationClearingCode("AM-FROM", temporaryCompany.code),
                  name: `Account Migration Clearing - ${temporaryCompany.name}`,
                  accountType: "Liability",
                  selectedAccountIds: selectedAccountSet,
                });
                temporaryClearingAccountId = temporaryClearing.id;
                originalClearingAccountId = originalClearing.id;
              }

              for (const item of sharedPlans) {
                if (temporaryClearingAccountId === null || originalClearingAccountId === null) {
                  throw new AccountMigrationRoundTripConflict(
                    "Account-migration clearing accounts were not initialized."
                  );
                }
                const { plan, sourceVoucher } = item;
                const voucherNumber = `AMR-${saved.migrationId.slice(0, 8)}-${sourceVoucher.id}`;
                const identity = infrastructurePostingIdentity(
                  "account-migration",
                  `return:${saved.migrationId}:${sourceVoucher.id}`,
                  "round-trip-voucher"
                );
                const { voucher: destinationVoucher } = await insertInfrastructureVoucherTx(
                  tx,
                  {
                    companyId: srcCompanyId,
                    locationId: null,
                    locationName: sourceVoucher.locationName,
                    voucherNumber,
                    voucherType: "Journal",
                    voucherDate: sourceVoucher.voucherDate,
                    description: /* data-business-value */ `Account migration return from ${temporaryCompany.name}: ${sourceVoucher.description || sourceVoucher.voucherNumber}`,
                    totalAmount: migrationDestinationTotal(plan),
                    currency: sourceVoucher.currency || "USD",
                    optional: sourceVoucher.optional ?? false,
                    deletedAt: sourceVoucher.deletedAt,
                    exchangeRate: sourceVoucher.exchangeRate,
                    sourceModule: "ERP",
                    isCreditSale: false,
                    effectiveDate: sourceVoucher.effectiveDate,
                  },
                  identity,
                  {
                    selectedEntryIds: plan.selectedEntries.map((entry) => entry.id).sort((a, b) => a - b),
                    originalClearingAccountId,
                  }
                );

                if (plan.selectedEntries.length > 0) {
                  await tx.insert(voucherEntries).values(
                    plan.selectedEntries.map((entry) => ({
                      voucherId: destinationVoucher.id,
                      ledgerAccountId: entry.ledgerAccountId,
                      debitAmount: entry.debitAmount ?? "0",
                      creditAmount: entry.creditAmount ?? "0",
                      narration: entry.narration
                        ? `Returned from ${sourceVoucher.voucherNumber} - ${entry.narration}`
                        : `Returned from ${sourceVoucher.voucherNumber}`,
                      transactionCurrency: entry.transactionCurrency,
                      transactionDebitAmount: entry.transactionDebitAmount,
                      transactionCreditAmount: entry.transactionCreditAmount,
                      baseDebitAmount: entry.baseDebitAmount ?? baseAmount(entry.debitAmount),
                      baseCreditAmount: entry.baseCreditAmount ?? baseAmount(entry.creditAmount),
                      historicalExchangeRate: entry.historicalExchangeRate,
                      rateConvention: entry.rateConvention,
                    }))
                  );
                }

                const clearing = migrationClearingAmounts(plan);
                if (clearing) {
                  await tx.insert(voucherEntries).values({
                    voucherId: destinationVoucher.id,
                    ledgerAccountId: originalClearingAccountId,
                    debitAmount: clearing.debitAmount,
                    creditAmount: clearing.creditAmount,
                    narration: `Account migration return clearing for ${sourceVoucher.voucherNumber}`,
                    transactionCurrency: "USD",
                    transactionDebitAmount: baseAmount(clearing.debitAmount),
                    transactionCreditAmount: baseAmount(clearing.creditAmount),
                    baseDebitAmount: baseAmount(clearing.debitAmount),
                    baseCreditAmount: baseAmount(clearing.creditAmount),
                    historicalExchangeRate: "1.0000000000",
                    rateConvention: "IDENTITY",
                  });
                }

                const selectedEntryIds = plan.selectedEntries.map((entry) => entry.id);
                if (selectedEntryIds.length > 0) {
                  await tx
                    .update(voucherEntries)
                    .set({ ledgerAccountId: temporaryClearingAccountId })
                    .where(inArray(voucherEntries.id, selectedEntryIds));
                }
                splitBackVoucherIds.push(destinationVoucher.id);
              }
            };
            await reconcileVoucherPlans();
          }

          return await finishRoundTripReturnTx(tx, req, {
            srcCompanyId,
            destCompanyId,
            accountIds,
            saved,
            beforeClosingById,
            postMigrationVoucherIds,
            movedBackVoucherIds,
            splitBackVoucherIds,
            temporaryControls,
          });
        });

        logger.info("[AccountMigration] Round-trip return completed", {
          migrationId: saved.migrationId,
          postMigrationVoucherCount: postMigrationVoucherIds.length,
          ...result,
        });

        return res.json({
          success: true,
          roundTrip: true,
          postMigrationVoucherCount: postMigrationVoucherIds.length,
          ...result,
        });
      } catch (error: unknown) {
        return respondWithError(res, error);
      }
    }
  );
}
