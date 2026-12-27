// Extracted from ./registerAccountMigrationExecuteRoutes.ts
import type { Request } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { toMoney } from "../../lib/money";
import { getPartyBalances } from "../../services/accounting/balances/ledgerBalanceEngine";
import { auditLog, companies, ledgerAccounts, voucherEntries, vouchers } from "@shared/schema";
import type { detachAccountMigrationControlReferences } from "../../services/admin/accountMigrationControlReferences";
import {
  AccountMigrationConflict,
  EXECUTE_ACTION,
  uniqueDestinationCode,
  type SavedMigrationV2,
  type SplitVoucherSnapshot,
} from "./registerAccountMigrationPendingRoutes";
import type { AccountMigrationTransaction } from "../../services/admin/accountMigrationTypes";
import { loadMigrationAccountBalances } from "../../services/accounting/accountMigration/customerLinks";
import { defined } from "@shared/defined";

/** Loads and checks the accounts being migrated, inside the migration transaction. */
export async function loadAccountMigrationExecutePlanTx(
  tx: AccountMigrationTransaction,
  { accountIds, srcCompanyId, destCompanyId }: { accountIds: number[]; srcCompanyId: number; destCompanyId: number }
) {
  const companyRows = await tx
    .select({ id: companies.id, code: companies.code, name: companies.name })
    .from(companies)
    .where(inArray(companies.id, [srcCompanyId, destCompanyId]));
  if (companyRows.length !== 2) {
    throw new AccountMigrationConflict("Source or destination company no longer exists.", 404);
  }
  const sourceCompany = defined(
    companyRows.find((company) => company.id === srcCompanyId),
    "source company row"
  );
  const destinationCompany = defined(
    companyRows.find((company) => company.id === destCompanyId),
    "destination company row"
  );

  const sourceAccounts = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, srcCompanyId), inArray(ledgerAccounts.id, accountIds)));
  const sourceById = new Map(sourceAccounts.map((account) => [account.id, account]));
  const missingId = accountIds.find((id) => !sourceById.has(id));
  if (missingId) {
    throw new AccountMigrationConflict(
      `Account ${missingId} is no longer in the source company. Refresh and preview again.`,
      404
    );
  }

  // Snapshot the same closing balances the statement/trial balance report.
  // Post-condition below runs before commit, so any difference rolls back
  // the entire migration rather than silently changing the user's balance.
  const { balances, customerLinks } = await loadMigrationAccountBalances(tx, srcCompanyId, accountIds, true);
  const sourceClosingById = new Map([...balances].map(([id, party]) => [id, party.closing]));

  const destinationAccounts = await tx
    .select({ code: ledgerAccounts.code })
    .from(ledgerAccounts)
    .where(eq(ledgerAccounts.companyId, destCompanyId));
  const occupiedCodes = new Set(destinationAccounts.map((account) => account.code));

  const selectedEntries = await tx
    .select()
    .from(voucherEntries)
    .where(inArray(voucherEntries.ledgerAccountId, accountIds));
  const entryCount = new Map<number, number>();
  const voucherIdsByAccount = new Map<number, Set<number>>();
  for (const entry of selectedEntries) {
    if (entry.ledgerAccountId === null) continue;
    entryCount.set(entry.ledgerAccountId, (entryCount.get(entry.ledgerAccountId) ?? 0) + 1);
    const voucherIds = voucherIdsByAccount.get(entry.ledgerAccountId) ?? new Set<number>();
    voucherIds.add(entry.voucherId);
    voucherIdsByAccount.set(entry.ledgerAccountId, voucherIds);
  }

  const accountPlans = accountIds.map((accountId) => {
    const account = defined(sourceById.get(accountId), "source account");
    return {
      account,
      originalCode: account.code,
      finalCode: uniqueDestinationCode(account.code, occupiedCodes),
      entryCount: entryCount.get(accountId) ?? 0,
      touchedVoucherIds: [...(voucherIdsByAccount.get(accountId) ?? new Set<number>())],
    };
  });
  return { sourceCompany, destinationCompany, sourceClosingById, accountPlans, customerLinks };
}

type ExecutePlan = Awaited<ReturnType<typeof loadAccountMigrationExecutePlanTx>>;

/** Moves the exclusive vouchers, checks balances, records the audit entry and builds the result. */
export async function finishAccountMigrationExecuteTx(
  tx: AccountMigrationTransaction,
  req: Request,
  {
    srcCompanyId,
    destCompanyId,
    accountIds,
    exclusiveVoucherIds,
    sourceClosingById,
    migrationId,
    accountPlans,
    controls,
    splitSnapshots,
  }: {
    srcCompanyId: number;
    destCompanyId: number;
    accountIds: number[];
    exclusiveVoucherIds: number[];
    sourceClosingById: ExecutePlan["sourceClosingById"];
    migrationId: string;
    accountPlans: ExecutePlan["accountPlans"];
    controls: Awaited<ReturnType<typeof detachAccountMigrationControlReferences>>;
    splitSnapshots: SplitVoucherSnapshot[];
  }
) {
  if (exclusiveVoucherIds.length > 0) {
    await tx
      .update(vouchers)
      .set({ companyId: destCompanyId })
      .where(and(eq(vouchers.companyId, srcCompanyId), inArray(vouchers.id, exclusiveVoucherIds)));
  }

  const destinationPartyBalances = await getPartyBalances(tx, {
    companyId: destCompanyId,
    kind: "ledger",
    ids: accountIds,
  });
  const destinationClosingById = new Map(destinationPartyBalances.parties.map((party) => [party.id, party.closing]));
  for (const accountId of accountIds) {
    const expected = defined(sourceClosingById.get(accountId), "source closing balance");
    const actual = destinationClosingById.get(accountId);
    if (actual === undefined || !toMoney(expected).eq(toMoney(actual))) {
      throw new AccountMigrationConflict(
        `Account ${accountId} closing-balance mismatch (source ${expected}, destination ${actual ?? "missing"}). No accounts or vouchers were moved.`
      );
    }
  }

  const changes: SavedMigrationV2 = {
    version: 2,
    migrationId,
    srcCompanyId,
    destCompanyId,
    accountIds,
    movedVoucherIds: exclusiveVoucherIds,
    accounts: accountPlans.map((plan) => ({
      accountId: plan.account.id,
      originalCode: plan.originalCode,
      finalCode: plan.finalCode,
    })),
    controls,
    splitVouchers: splitSnapshots,
  };
  await tx.insert(auditLog).values({
    userId: String(req.session?.userId ?? "system"),
    username: String(req.session?.username ?? "system"),
    companyId: srcCompanyId,
    action: EXECUTE_ACTION,
    tableName: "ledger_accounts",
    recordIdentifier: migrationId,
    changes,
  });

  return {
    success: true,
    migrationId,
    srcCompanyId,
    destCompanyId,
    totalEntries: accountPlans.reduce((sum, plan) => sum + plan.entryCount, 0),
    movedVoucherIds: exclusiveVoucherIds,
    movedVoucherCount: exclusiveVoucherIds.length + splitSnapshots.length,
    sharedVoucherCount: splitSnapshots.length,
    splitVoucherCount: splitSnapshots.length,
    balances: accountIds.map((accountId) => ({
      accountId,
      sourceClosing: defined(sourceClosingById.get(accountId), "source closing balance"),
      destinationClosing: defined(destinationClosingById.get(accountId), "destination closing balance"),
    })),
    detachedRoleCashAccountCount: controls.roleCashAccounts.length,
    detachedLocationCashAccountCount: controls.locationCashAccounts.length,
    accounts: accountPlans.map((plan) => ({
      accountId: plan.account.id,
      accountName: plan.account.name,
      originalCode: plan.originalCode,
      finalCode: plan.finalCode,
      entryCount: plan.entryCount,
      wasRenamed: plan.originalCode !== plan.finalCode,
    })),
  };
}
