import {
  inspectMigrationVouchersTx,
  clearingEntry,
  destinationEntries,
} from "../../services/admin/migrationVoucherPlan";
// Extracted from ./accountMigrationSafeRoutes.ts to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { randomUUID } from "crypto";
import type { Express, Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { executeAccountMigrationInput } from "./accountMigrationWriteSchemas";
import { logger } from "../../lib/logger";
import {
  infrastructurePostingIdentity,
  insertInfrastructureVoucherTx,
} from "../../services/accounting/infrastructureVoucherIdentity";
import { ledgerAccounts } from "@shared/schema";
import { detachAccountMigrationControlReferences } from "../../services/admin/accountMigrationControlReferences";
import { detachMigrationCustomerLinks } from "../../services/accounting/accountMigration/customerLinks";
import { migrationDestinationTotal } from "./accountMigrationBalancePlan";
import {
  AccountMigrationConflict,
  applyAccountMigrationDatabaseScope,
  getOrCreateMigrationClearingAccount,
  idArray,
  lockCompanies,
  migrationClearingCode,
  resolveAccountMigrationDatabaseScope,
  respondWithError,
  type SplitVoucherSnapshot,
  type AccountMigrationFailureStage,
} from "./registerAccountMigrationPendingRoutes";
import { finishAccountMigrationExecuteTx, loadAccountMigrationExecutePlanTx } from "./accountMigrationExecuteTx";
import { executePropertiesFreightHandoverTx } from "../../services/intercompany/propertiesFreightHandover";
import { withTradeScope } from "../../services/intercompany/tradeSync";
import { defined } from "@shared/defined";
import {
  insertVoucherEntriesTx,
  updateVoucherEntriesTx,
} from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";
import { parseId } from "../../lib/parseId";

export function registerAccountMigrationExecuteRoutes(app: Express) {
  app.post(
    "/api/admin/account-migration/execute",
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(executeAccountMigrationInput),
    async (req: Request, res: Response) => {
      const accountIds = idArray(req.body?.accountIds);
      const srcCompanyId = parseId(req.body?.srcCompanyId);
      const destCompanyId = parseId(req.body?.destCompanyId);
      if (!accountIds || !srcCompanyId || !destCompanyId) {
        return res.status(400).json({ message: "Valid accountIds, srcCompanyId and destCompanyId are required." });
      }
      if (srcCompanyId === destCompanyId) {
        return res.status(400).json({ message: "Source and destination must be different companies." });
      }

      let stage: AccountMigrationFailureStage = "authorize";
      try {
        const databaseScope = await resolveAccountMigrationDatabaseScope(req, srcCompanyId, destCompanyId);
        if (req.body.expectedFreightHandoverDigest) {
          if (
            !hasRolePermission(req.session.currentRole, "system.developer") ||
            !req.session.userId ||
            ![srcCompanyId, destCompanyId].includes(databaseScope.activeCompanyId)
          )
            return res.status(403).json({
              message: "Select the original parent or Properties as Developer for this isolated-test handover",
            });
          const actor = {
            initiatingCompanyId: databaseScope.activeCompanyId,
            actorUserId: String(req.session.userId),
            actorRole: "Developer",
          };
          stage = "pass-freight-handover";
          const result = await withTradeScope(actor, [srcCompanyId, destCompanyId], () =>
            db.transaction(
              async (tx) => {
                await applyAccountMigrationDatabaseScope(tx, databaseScope);
                await lockCompanies(tx, srcCompanyId, destCompanyId);
                return executePropertiesFreightHandoverTx(
                  tx,
                  {
                    formerParentId: srcCompanyId,
                    propertiesId: destCompanyId,
                    accountIds,
                    expectedDigest: req.body.expectedFreightHandoverDigest,
                  },
                  { userId: actor.actorUserId, username: String(req.session.username ?? ""), role: actor.actorRole }
                );
              },
              { isolationLevel: "serializable" }
            )
          );
          return res.json(result);
        }
        stage = "lock-and-check-protection";
        const result = await db.transaction(async (tx) => {
          await applyAccountMigrationDatabaseScope(tx, databaseScope);
          await lockCompanies(tx, srcCompanyId, destCompanyId);

          const historicalFreight = await tx.execute<{ protected: boolean }>(sql`
            SELECT EXISTS(SELECT 1 FROM public.intercompany_audit_events e
              WHERE e.event_type='properties-historical-otw-converted'
                AND e.payload#>>'{manifest,originalPo,freightPaidBy}'='parent'
                AND e.payload#>>'{manifest,periodicEvidence,freightAccountId}' IN (${sql.join(
                  accountIds.map((id) => sql`${String(id)}`),
                  sql`,`
                )})) AS protected`);
          if (historicalFreight.rows[0]?.protected)
            throw new AccountMigrationConflict(
              "Use the historical Properties freight handover mode; ordinary migration must not rewrite converted freight history"
            );
          stage = "load-source-balances";
          const { sourceCompany, destinationCompany, sourceClosingById, accountPlans, customerLinks } =
            await loadAccountMigrationExecutePlanTx(tx, { accountIds, srcCompanyId, destCompanyId });

          const touchedVoucherIds = [...new Set(accountPlans.flatMap((plan) => plan.touchedVoucherIds))];
          // Protected cutover vouchers cannot be rewritten (the database refuses with
          // P0001); such accounts move by the audited statement handover instead.
          const protectedHistory = touchedVoucherIds.length
            ? await tx.execute<{ id: number }>(sql`
            SELECT voucher_id AS id FROM public.properties_cutover_voucher_history
             WHERE voucher_id IN (${sql.join(
               touchedVoucherIds.map((id) => sql`${id}`),
               sql`,`
             )}) ORDER BY voucher_id LIMIT 1`)
            : { rows: [] };
          if (protectedHistory.rows[0])
            throw new AccountMigrationConflict(
              `Voucher #${protectedHistory.rows[0].id} is protected cutover history. Use Statement handover for this account; it keeps the original vouchers and mirrors the statement.`
            );
          const selectedAccountSet = new Set(accountIds);
          const migrationIdentityAccountIds = [...accountIds].sort((left, right) => left - right).join(",");
          const migrationId = randomUUID();
          let exclusiveVoucherIds: number[] = [];
          const splitSnapshots: SplitVoucherSnapshot[] = [];

          // POS cash-account mappings detach first (the tenant guard refuses to move a
          // referenced account); accounts then move before any line references them
          // there, since the ledger integrity guard checks each line's account company.
          stage = "move-account-ownership";
          const controls = await detachAccountMigrationControlReferences(tx, srcCompanyId, accountIds);
          await detachMigrationCustomerLinks(tx, srcCompanyId, customerLinks);
          controls.customerLedgerLinks = customerLinks;
          for (const plan of accountPlans) {
            await tx
              .update(ledgerAccounts)
              .set({ companyId: destCompanyId, code: plan.finalCode, parentId: null })
              .where(and(eq(ledgerAccounts.id, plan.account.id), eq(ledgerAccounts.companyId, srcCompanyId)));
          }

          stage = "inspect-voucher-history";
          if (touchedVoucherIds.length > 0) {
            const executeVoucherPlans = async () => {
              const voucherPlans = await inspectMigrationVouchersTx(
                tx,
                touchedVoucherIds,
                srcCompanyId,
                destCompanyId,
                selectedAccountSet
              );
              exclusiveVoucherIds = voucherPlans.filter((item) => item.moveIntact).map((item) => item.plan.voucherId);
              const sharedPlans = voucherPlans.filter((item) => !item.moveIntact);

              let sourceClearingAccountId: number | null = null;
              let destinationClearingAccountId: number | null = null;
              stage = "load-clearing-ledgers";
              if (sharedPlans.length > 0) {
                const sourceClearing = await getOrCreateMigrationClearingAccount(tx, {
                  companyId: srcCompanyId,
                  code: migrationClearingCode("AM-TO", destinationCompany.code),
                  name: `Account Migration Clearing - ${destinationCompany.name}`,
                  accountType: "Asset",
                  selectedAccountIds: selectedAccountSet,
                });
                const destinationClearing = await getOrCreateMigrationClearingAccount(tx, {
                  companyId: destCompanyId,
                  code: migrationClearingCode("AM-FROM", sourceCompany.code),
                  name: `Account Migration Clearing - ${sourceCompany.name}`,
                  accountType: "Liability",
                  selectedAccountIds: selectedAccountSet,
                });
                sourceClearingAccountId = sourceClearing.id;
                destinationClearingAccountId = destinationClearing.id;
              }

              stage = "post-shared-vouchers";
              for (const item of sharedPlans) {
                if (sourceClearingAccountId === null || destinationClearingAccountId === null) {
                  throw new AccountMigrationConflict("Account-migration clearing accounts were not initialized.");
                }
                const { plan, sourceVoucher } = item;
                const voucherNumber = `AM-${migrationId.slice(0, 8)}-${sourceVoucher.id}`;
                const sourceIdentity = infrastructurePostingIdentity(
                  "account-migration",
                  `${srcCompanyId}:${destCompanyId}:${migrationIdentityAccountIds}:${sourceVoucher.id}`,
                  "shared-voucher"
                );
                const { voucher: destinationVoucher } = await insertInfrastructureVoucherTx(
                  tx,
                  {
                    companyId: destCompanyId,
                    locationId: null,
                    locationName: sourceVoucher.locationName,
                    voucherNumber,
                    voucherType: "Journal",
                    voucherDate: sourceVoucher.voucherDate,
                    description: /* data-business-value */ `Account migration from ${sourceCompany.name}: ${sourceVoucher.description || sourceVoucher.voucherNumber}`,
                    totalAmount: migrationDestinationTotal(plan),
                    currency: sourceVoucher.currency || "USD",
                    // Keep archived/optional history archived/optional after splitting.
                    // Making an excluded voucher live changes the receiving balance.
                    optional: sourceVoucher.optional ?? false,
                    deletedAt: sourceVoucher.deletedAt,
                    exchangeRate: sourceVoucher.exchangeRate,
                    sourceModule: "ERP",
                    isCreditSale: false,
                    effectiveDate: sourceVoucher.effectiveDate,
                  },
                  sourceIdentity,
                  {
                    selectedEntryIds: plan.selectedEntries.map((entry) => entry.id).sort((left, right) => left - right),
                    destinationClearingAccountId,
                  }
                );

                if (plan.selectedEntries.length > 0) {
                  await insertVoucherEntriesTx(
                    tx,
                    destinationEntries(plan, destinationVoucher.id, sourceVoucher.voucherNumber)
                  );
                }

                const clearing = clearingEntry(
                  plan,
                  destinationVoucher.id,
                  destinationClearingAccountId,
                  sourceVoucher.voucherNumber
                );
                if (clearing) await insertVoucherEntriesTx(tx, clearing);

                const remappedEntries = plan.selectedEntries.map((entry) => ({
                  entryId: entry.id,
                  originalLedgerAccountId: defined(entry.ledgerAccountId, "selected entry ledger account"),
                }));
                if (remappedEntries.length > 0) {
                  await updateVoucherEntriesTx(
                    tx,
                    remappedEntries.map((entry) => entry.entryId),
                    { ledgerAccountId: sourceClearingAccountId }
                  );
                }
                splitSnapshots.push({
                  sourceVoucherId: sourceVoucher.id,
                  destinationVoucherId: destinationVoucher.id,
                  sourceClearingAccountId,
                  remappedEntries,
                });
              }
            };
            await executeVoucherPlans();
          }

          stage = "reconcile-and-record";
          const report = await finishAccountMigrationExecuteTx(tx, req, {
            srcCompanyId,
            destCompanyId,
            accountIds,
            exclusiveVoucherIds,
            sourceClosingById,
            migrationId,
            accountPlans,
            controls,
            splitSnapshots,
          });
          stage = "commit";
          return report;
        });

        logger.info("[AccountMigration] Safe migration completed", {
          migrationId: result.migrationId,
          accountCount: result.accounts.length,
          movedVoucherCount: result.movedVoucherCount,
          splitVoucherCount: result.splitVoucherCount,
          detachedRoleCashAccountCount: result.detachedRoleCashAccountCount,
          detachedLocationCashAccountCount: result.detachedLocationCashAccountCount,
        });
        return res.json(result);
      } catch (error: unknown) {
        return respondWithError(res, error, stage);
      }
    }
  );
}
