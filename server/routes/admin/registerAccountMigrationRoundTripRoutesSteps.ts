// Extracted from ./registerAccountMigrationRoundTripRoutes.ts
import type { Request } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { toMoney } from "../../lib/money";
import { getPartyBalances } from "../../services/accounting/balances/ledgerBalanceEngine";
import {
  isGoldenCoastProgrammeVoucher,
  READONLY_MIGRATED_VOUCHER_MESSAGE,
  voucherMutationBlockReason,
} from "../../lib/migratedVoucherGuard";
import { auditLog, companies, ledgerAccounts, voucherEntries, vouchers } from "@shared/schema";
import {
  assertDestinationControlReferencesAreClear,
  type detachAccountMigrationControlReferences,
  restoreAccountMigrationControlReferences,
} from "../../services/admin/accountMigrationControlReferences";
import { buildMigrationVoucherPlan, type MigrationEntryLike } from "./accountMigrationBalancePlan";
import { restoreMigrationCustomerLinks } from "../../services/accounting/accountMigration/customerLinks";
import {
  AccountMigrationRoundTripConflict,
  UNDO_ACTION,
  type findMatchingMigration,
  type lockCompanies,
} from "../../services/admin/getOrCreateMigrationClearingAccount";
import { defined } from "@shared/defined";

type RoundTripTransaction = Parameters<typeof lockCompanies>[0];
type SavedRoundTripMigration = NonNullable<Awaited<ReturnType<typeof findMatchingMigration>>>;

/** Checks the migration can still be moved back and snapshots the balances it must keep. */
export async function loadRoundTripReturnTx(
  tx: RoundTripTransaction,
  {
    saved,
    accountIds,
    srcCompanyId,
    destCompanyId,
  }: { saved: SavedRoundTripMigration; accountIds: number[]; srcCompanyId: number; destCompanyId: number }
) {
  const [alreadyUndone] = await tx
    .select({ id: auditLog.id })
    .from(auditLog)
    .where(and(eq(auditLog.action, UNDO_ACTION), eq(auditLog.recordIdentifier, saved.migrationId)))
    .limit(1);
  if (alreadyUndone) {
    throw new AccountMigrationRoundTripConflict("This migration has already been moved back.");
  }

  const accountRows = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, destCompanyId), inArray(ledgerAccounts.id, accountIds)));
  if (accountRows.length !== accountIds.length) {
    throw new AccountMigrationRoundTripConflict(
      "One or more accounts are no longer in the temporary destination company. Refresh and retry."
    );
  }

  const companyRows = await tx
    .select({ id: companies.id, code: companies.code, name: companies.name })
    .from(companies)
    .where(inArray(companies.id, [srcCompanyId, destCompanyId]));
  if (companyRows.length !== 2) {
    throw new AccountMigrationRoundTripConflict("Source or destination company no longer exists.", 404);
  }
  const originalCompany = defined(
    companyRows.find((company) => company.id === srcCompanyId),
    "original company row"
  );
  const temporaryCompany = defined(
    companyRows.find((company) => company.id === destCompanyId),
    "temporary company row"
  );

  const beforeReturn = await getPartyBalances(tx, {
    companyId: destCompanyId,
    kind: "ledger",
    ids: accountIds,
  });
  const beforeClosingById = new Map(beforeReturn.parties.map((party) => [party.id, party.closing]));
  for (const accountId of accountIds) {
    if (!beforeClosingById.has(accountId)) {
      throw new AccountMigrationRoundTripConflict(
        `Account ${accountId} has no independent ledger balance in the temporary company.`
      );
    }
  }

  await assertDestinationControlReferencesAreClear(tx, srcCompanyId, accountIds);

  const originalCodes = await tx
    .select({ id: ledgerAccounts.id, code: ledgerAccounts.code })
    .from(ledgerAccounts)
    .where(eq(ledgerAccounts.companyId, srcCompanyId));
  const codeOwners = new Map(originalCodes.map((account) => [account.code, account.id]));
  for (const account of saved.accounts) {
    const owner = codeOwners.get(account.originalCode);
    if (owner !== undefined && owner !== account.accountId) {
      throw new AccountMigrationRoundTripConflict(
        `Another ${originalCompany.name} account now uses code ${account.originalCode}.`
      );
    }
  }
  return { originalCompany, temporaryCompany, beforeClosingById };
}

type RoundTripReturnPlan = Awaited<ReturnType<typeof loadRoundTripReturnTx>>;

/** Loads the vouchers that reference the accounts and decides which move intact and which split. */
export async function planRoundTripVouchersTx(
  tx: RoundTripTransaction,
  {
    touchedVoucherIds,
    destCompanyId,
    temporaryCompany,
    selectedAccountSet,
  }: {
    touchedVoucherIds: number[];
    destCompanyId: number;
    temporaryCompany: RoundTripReturnPlan["temporaryCompany"];
    selectedAccountSet: Set<number>;
  }
) {
  const [voucherRows, allEntries] = await Promise.all([
    tx.select().from(vouchers).where(inArray(vouchers.id, touchedVoucherIds)),
    tx.select().from(voucherEntries).where(inArray(voucherEntries.voucherId, touchedVoucherIds)),
  ]);
  if (voucherRows.length !== touchedVoucherIds.length) {
    throw new AccountMigrationRoundTripConflict("One or more account vouchers no longer exist.");
  }
  const foreignVoucher = voucherRows.find((voucher) => voucher.companyId !== destCompanyId);
  if (foreignVoucher) {
    throw new AccountMigrationRoundTripConflict(
      `Voucher ${foreignVoucher.voucherNumber} does not belong to ${temporaryCompany.name}. ` +
        "The account already contains cross-company history and needs reconciliation before moving back."
    );
  }
  const protectedVoucher = voucherRows.find((voucher) => isGoldenCoastProgrammeVoucher(voucher));
  if (protectedVoucher) {
    throw new AccountMigrationRoundTripConflict(
      `Voucher ${protectedVoucher.voucherNumber} is controlled by the Golden Coast accounting programme and cannot be moved by account migration.`
    );
  }

  const entriesByVoucher = new Map<number, MigrationEntryLike[]>();
  for (const entry of allEntries) {
    const rows = entriesByVoucher.get(entry.voucherId) ?? [];
    rows.push(entry);
    entriesByVoucher.set(entry.voucherId, rows);
  }
  const voucherById = new Map(voucherRows.map((voucher) => [voucher.id, voucher]));
  const voucherPlans = touchedVoucherIds.map((voucherId) => {
    const plan = buildMigrationVoucherPlan(voucherId, entriesByVoucher.get(voucherId) ?? [], selectedAccountSet);
    const sourceVoucher = defined(voucherById.get(voucherId), "touched voucher");
    const mutationReason = voucherMutationBlockReason(sourceVoucher);
    return {
      plan,
      sourceVoucher,
      moveIntact: plan.isExclusive && mutationReason !== READONLY_MIGRATED_VOUCHER_MESSAGE,
    };
  });

  const intactPlans = voucherPlans.filter((item) => item.moveIntact);
  const sharedPlans = voucherPlans.filter((item) => !item.moveIntact);
  return { intactPlans, sharedPlans };
}

/** Moves the intact vouchers back, restores controls, checks balances and records the audit entry. */
export async function finishRoundTripReturnTx(
  tx: RoundTripTransaction,
  req: Request,
  {
    srcCompanyId,
    destCompanyId,
    accountIds,
    saved,
    beforeClosingById,
    postMigrationVoucherIds,
    movedBackVoucherIds,
    splitBackVoucherIds,
    temporaryControls,
  }: {
    srcCompanyId: number;
    destCompanyId: number;
    accountIds: number[];
    saved: SavedRoundTripMigration;
    beforeClosingById: RoundTripReturnPlan["beforeClosingById"];
    postMigrationVoucherIds: number[];
    movedBackVoucherIds: number[];
    splitBackVoucherIds: number[];
    temporaryControls: Awaited<ReturnType<typeof detachAccountMigrationControlReferences>>;
  }
) {
  if (movedBackVoucherIds.length > 0) {
    await tx
      .update(vouchers)
      .set({ companyId: srcCompanyId })
      .where(and(eq(vouchers.companyId, destCompanyId), inArray(vouchers.id, movedBackVoucherIds)));
  }

  await restoreAccountMigrationControlReferences(tx, srcCompanyId, saved.controls);

  const afterReturn = await getPartyBalances(tx, {
    companyId: srcCompanyId,
    kind: "ledger",
    ids: accountIds,
  });
  const afterClosingById = new Map(afterReturn.parties.map((party) => [party.id, party.closing]));
  for (const accountId of accountIds) {
    const expected = defined(beforeClosingById.get(accountId), "closing balance before return");
    const actual = afterClosingById.get(accountId);
    if (actual === undefined || !toMoney(expected).eq(toMoney(actual))) {
      throw new AccountMigrationRoundTripConflict(
        `Account ${accountId} return would change the closing balance from ${expected} to ${actual ?? "missing"}. Return rolled back.`
      );
    }
  }

  // The ledger closing must be checked before restoring its customer owner;
  // afterwards the balance engine attributes it to the customer, not the ledger.
  await restoreMigrationCustomerLinks(tx, srcCompanyId, saved.controls.customerLedgerLinks ?? []);

  await tx.insert(auditLog).values({
    userId: String(req.session?.userId ?? "system"),
    username: String(req.session?.username ?? "system"),
    companyId: srcCompanyId,
    action: UNDO_ACTION,
    tableName: "ledger_accounts",
    recordIdentifier: saved.migrationId,
    changes: {
      mode: "round_trip_return",
      restoredAccountIds: accountIds,
      postMigrationVoucherIds,
      movedBackVoucherIds,
      splitBackVoucherIds,
      detachedTemporaryRoleCashAccounts: temporaryControls.roleCashAccounts.length,
      detachedTemporaryLocationCashAccounts: temporaryControls.locationCashAccounts.length,
      restoredOriginalRoleCashAccounts: saved.controls.roleCashAccounts.length,
      restoredOriginalLocationCashAccounts: saved.controls.locationCashAccounts.length,
    },
  });

  return {
    restoredAccountCount: accountIds.length,
    movedBackVoucherCount: movedBackVoucherIds.length,
    splitBackVoucherCount: splitBackVoucherIds.length,
  };
}
