import type { DbTransaction } from "../../../db";
import { db } from "../../../db";
import { sql, eq, and, or, ilike, isNull, inArray } from "drizzle-orm";
import { insuranceMembers, ledgerAccounts, vouchers, insuranceMemberMonthlyAmounts, auditLog } from "@shared/schema";
import { findLedgerAccountByRoleName, ledgerRoleNameMatch } from "../../accounting/ledgerRoleIdentity";
import { retireVouchersTx } from "../../accounting/voucher-retirement/voucherRetirement";
import { CLEAR_CONFIRMATION } from "./factoryInsuranceHelpers";
import type { VoucherRetirementActor } from "../../accounting/voucher-retirement/voucherRetirementHelpers";

interface ClearInsuranceDataInput {
  companyId: number;
  retirementActor: VoucherRetirementActor;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

async function findInsuranceRecords(tx: DbTransaction, { companyId }: { companyId: number }) {
  const members = await tx
    .select({ id: insuranceMembers.id, ledgerAccountId: insuranceMembers.ledgerAccountId })
    .from(insuranceMembers)
    .where(eq(insuranceMembers.companyId, companyId));
  const expenseAccount = await findLedgerAccountByRoleName(tx, companyId, "Insurance Expense");
  const insuranceAccounts = await tx
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        or(ledgerRoleNameMatch("Insurance Expense"), ilike(ledgerAccounts.name, "Insurance - %"))
      )
    );
  const insuranceVouchers = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        ilike(vouchers.voucherNumber, "INS-%"),
        or(eq(vouchers.sourceModule, "ERP"), isNull(vouchers.sourceModule))
      )
    );
  const voucherIds = insuranceVouchers.map((voucher) => voucher.id);
  const accountIds = Array.from(
    new Set([
      ...insuranceAccounts.map((account) => account.id),
      ...(expenseAccount ? [expenseAccount.id] : []),
      ...members.map((member) => member.ledgerAccountId).filter((id): id is number => typeof id === "number"),
    ])
  );
  return { voucherIds, accountIds, members };
}

export function clearInsuranceData({
  companyId,
  retirementActor,
  sessionUserId,
  sessionUsername,
}: ClearInsuranceDataInput) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"insurance-clear:" + companyId}))`);
    const { voucherIds, accountIds, members } = await findInsuranceRecords(tx, { companyId });

    if (voucherIds.length > 0) {
      // Wave 16 (A): retired (soft delete with lines, audited here, numbers
      // and posting identities released), not hard-deleted.
      await retireVouchersTx(tx, {
        companyId,
        voucherIds,
        reason: "insurance-clear-all",
        actor: retirementActor,
      });
    }
    await tx.delete(insuranceMemberMonthlyAmounts).where(eq(insuranceMemberMonthlyAmounts.companyId, companyId));
    await tx.delete(insuranceMembers).where(eq(insuranceMembers.companyId, companyId));
    if (accountIds.length > 0) {
      await tx
        .update(ledgerAccounts)
        .set({ deletedAt: new Date(), active: false })
        .where(and(eq(ledgerAccounts.companyId, companyId), inArray(ledgerAccounts.id, accountIds)));
    }

    await tx.insert(auditLog).values({
      userId: String(sessionUserId ?? "system"),
      username: sessionUsername ?? "unknown",
      companyId,
      action: "delete",
      tableName: "insurance_reset",
      recordIdentifier: CLEAR_CONFIRMATION,
      changes: {
        membersDeleted: { old: members.length, new: 0 },
        vouchersDeleted: { old: voucherIds.length, new: 0 },
        ledgerAccountsArchived: { old: accountIds.length, new: 0 },
      },
    });
    return {
      membersDeleted: members.length,
      vouchersDeleted: voucherIds.length,
      voucherEntriesDeleted: false,
      monthlyAmountsDeleted: true,
      ledgerAccountsArchived: accountIds.length,
    };
  });
}
