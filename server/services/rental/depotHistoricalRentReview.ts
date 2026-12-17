import { and, eq, sql } from "drizzle-orm";
import {
  ledgerAccounts,
  propertyContracts,
  propertyMonthlyLedger,
  propertyUnits,
  userCompanyRoles,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import Decimal from "decimal.js";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { DbTransaction } from "../../db";
import { reviewDepotVoucherProvenance } from "./depotHistoricalVoucherProvenance";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { buildHistoricalRentAllocation, refuseHistoricalRentConversion as refuse } from "./historicalRentAllocation";

import { verifyDepotHistoricalFx, type DepotFxEvidenceType } from "./depotHistoricalFxEvidence";

export const MALI_DEPOT_COMPANY = 9;
export type DepotActor = { userId: string; username: string };
export type DepotVoucherInput = {
  voucherId: number;
  entryId: number;
  rentUsd: string;
  cashCreditUsd: string;
  historicalCfaPerUsd: string;
  settlementCfa: string;
  fxEvidence: string;
  fxEvidenceType?: DepotFxEvidenceType;
  provenanceType?: "LEGACY_VOUCHER_ADOPTION";
  periods: string[];
};
export type DepotBatchInput = {
  contractId: number;
  originalRentAccountId: number;
  prepaidAccountId: number;
  cashAccountId: number;
  reason: string;
  payments: DepotVoucherInput[];
};

export async function assertDepotOwner(tx: DbTransaction, companyId: number, actor: DepotActor) {
  if (companyId !== MALI_DEPOT_COMPANY) refuse("MALI_DEPOT_COMPANY_REQUIRED");
  await assertTransactionCompanyScope(tx, companyId);
  const membership = await tx
    .select({ role: userCompanyRoles.role })
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.userId, actor.userId), eq(userCompanyRoles.companyId, companyId)))
    .for("share");
  if (membership.length !== 1 || !hasRolePermission(membership[0].role, "company.owner")) {
    refuse("MALI_DEPOT_OWNER_REQUIRED");
  }
}

export async function getDepotContract(
  tx: DbTransaction,
  companyId: number,
  input: Pick<DepotBatchInput, "contractId">
) {
  // Share the canonical Rentals allocation lock so a concurrent cash payment
  // cannot take any of the historical months between preview/validation and write.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`rental-contract:${companyId}:${input.contractId}`}))`);
  const [contract] = await tx
    .select()
    .from(propertyContracts)
    .where(and(eq(propertyContracts.companyId, companyId), eq(propertyContracts.id, input.contractId)))
    .for("update");
  if (
    !contract ||
    contract.module !== "ERP" ||
    contract.status !== "ACTIVE" ||
    contract.isInternal ||
    contract.linkedCompanyId !== null ||
    contract.currency !== "CFA" ||
    contract.billingPolicy !== "CALENDAR_MONTH" ||
    contract.startDate !== "2026-01-28" ||
    contract.openingAmount === null ||
    !new Decimal(contract.openingAmount).isZero() ||
    !new Decimal(contract.rentalAmount).eq(750000)
  ) {
    return refuse("MALI_DEPOT_CONTRACT_NOT_CONFIRMED");
  }
  const [unit] = await tx
    .select()
    .from(propertyUnits)
    .where(and(eq(propertyUnits.companyId, companyId), eq(propertyUnits.id, contract.unitId)))
    .for("share");
  if (
    !unit?.active ||
    unit.module !== "ERP" ||
    unit.unitType !== "SHOP" ||
    unit.unitNumber.trim().toUpperCase() !== "MALI DEPOT 1"
  ) {
    refuse("MALI_DEPOT_UNIT_NOT_CONFIRMED");
  }
  return contract;
}

export async function getDepotAccounts(tx: DbTransaction, companyId: number, input: DepotBatchInput) {
  const accounts = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      sql`
    ${ledgerAccounts.companyId} = ${companyId} AND ${ledgerAccounts.deletedAt} IS NULL AND ${ledgerAccounts.active}
    AND ${ledgerAccounts.id} IN (${input.originalRentAccountId}, ${input.prepaidAccountId}, ${input.cashAccountId})`
    )
    .orderBy(ledgerAccounts.id)
    .for("share");
  const rent = accounts.find((a) => a.id === input.originalRentAccountId);
  const prepaid = accounts.find((a) => a.id === input.prepaidAccountId);
  const cash = accounts.find((a) => a.id === input.cashAccountId);
  if (
    accounts.length !== 3 ||
    rent?.name.trim().toUpperCase() !== "RENT DEPOT" ||
    rent.accountType !== "Indirect Expense" ||
    !prepaid ||
    prepaid.accountType !== "Asset" ||
    !/^prepaid rent(?:\s*[-–]\s*mali)?$/i.test(prepaid.name.trim()) ||
    cash?.name.trim().toUpperCase() !== "MALI CASH" ||
    cash.accountType !== "Cash"
  ) {
    return refuse("MALI_DEPOT_ACCOUNTS_NOT_CONFIRMED");
  }
  return { rent, prepaid, cash };
}

export function assertDepotBatch(input: DepotBatchInput) {
  const { payments } = input;
  if (
    payments.length !== 4 ||
    new Set(payments.map((p) => p.voucherId)).size !== 4 ||
    new Set(payments.map((p) => p.entryId)).size !== 4
  ) {
    refuse("MALI_DEPOT_REQUIRES_FOUR_DISTINCT_ORIGINAL_PAYMENTS");
  }
  const expectedPeriods = Array.from({ length: 12 }, (_, i) =>
    i === 11 ? "2027-01" : `2026-${String(i + 2).padStart(2, "0")}`
  );
  if (
    payments
      .flatMap((payment) => payment.periods)
      .sort()
      .join(",") !== expectedPeriods.join(",")
  ) {
    refuse("MALI_DEPOT_REVIEWED_MONTHS_REQUIRED");
  }
  if (!payments.reduce((total, payment) => total.plus(payment.rentUsd), new Decimal(0)).eq(15404)) {
    refuse("MALI_DEPOT_REVIEWED_PREPAID_TOTAL_REQUIRED");
  }
}

function sum(entries: readonly (typeof voucherEntries.$inferSelect)[], key: "debitAmount" | "creditAmount") {
  return entries.reduce((total, entry) => total.plus(entry[key] ?? "0"), new Decimal(0));
}

type SourceEntry = typeof voucherEntries.$inferSelect;
function exactRentDebit(entries: SourceEntry[], p: DepotVoucherInput, rentAccountId: number) {
  const target = entries.find((e) => e.id === p.entryId);
  if (!target) return refuse("HISTORICAL_PAYMENT_SOURCE_ENTRY_CHANGED");
  const foreignTargets = [
    target.bankAccountId,
    target.fixedAssetId,
    target.supplierId,
    target.factorySupplierId,
    target.employeeId,
    target.customerId,
  ];
  const debitValues = [target.debitAmount ?? "0", target.baseDebitAmount, target.transactionDebitAmount];
  const creditValues = [target.creditAmount, target.baseCreditAmount, target.transactionCreditAmount];
  if (
    target.ledgerAccountId !== rentAccountId ||
    foreignTargets.some((id) => id !== null) ||
    debitValues.some((amount) => amount !== null && !new Decimal(amount).eq(p.rentUsd)) ||
    creditValues.some((amount) => amount !== null && !new Decimal(amount).isZero()) ||
    (target.transactionCurrency !== null && target.transactionCurrency !== "USD")
  ) {
    return refuse("HISTORICAL_PAYMENT_SOURCE_ENTRY_CHANGED");
  }
  return target;
}

function assertBalancedCashVoucher(entries: SourceEntry[], cashAccountId: number, total: string, expectedCash: string) {
  const debit = sum(entries, "debitAmount");
  const credit = sum(entries, "creditAmount");
  const cash = sum(
    entries.filter((entry) => entry.ledgerAccountId === cashAccountId),
    "creditAmount"
  );
  const baseDebit = entries.reduce(
    (n, entry) => n.plus(entry.baseDebitAmount ?? entry.debitAmount ?? 0),
    new Decimal(0)
  );
  const baseCredit = entries.reduce(
    (n, entry) => n.plus(entry.baseCreditAmount ?? entry.creditAmount ?? 0),
    new Decimal(0)
  );
  if (
    !debit.eq(credit) ||
    !debit.eq(total) ||
    !cash.eq(credit) ||
    !cash.eq(expectedCash) ||
    !baseDebit.eq(baseCredit)
  ) {
    refuse("HISTORICAL_PAYMENT_BALANCE_OR_CASH_MISMATCH");
  }
  return { debit: debit.toFixed(2), cash: cash.toFixed(2) };
}

export async function readDepotVoucher(
  tx: DbTransaction,
  companyId: number,
  p: DepotVoucherInput,
  input: DepotBatchInput
) {
  const [voucher] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, p.voucherId)))
    .for("update");
  if (
    !voucher ||
    voucher.voucherType !== "Payment" ||
    voucher.optional ||
    voucher.deletedAt ||
    voucher.currency !== "USD" ||
    voucher.reversalOfVoucherId
  ) {
    return refuse("HISTORICAL_PAYMENT_NOT_ELIGIBLE");
  }
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucher.id)))
    .orderBy(voucherEntries.id)
    .for("update");
  const expectedStartByDate: Record<string, string> = {
    "2026-01-28": "2026-02",
    "2026-04-28": "2026-05",
    "2026-07-28": "2026-08",
    "2026-10-31": "2026-11",
  };
  if (expectedStartByDate[voucher.voucherDate] !== p.periods[0]) refuse("HISTORICAL_PAYMENT_COVERAGE_DATE_MISMATCH");
  const target = exactRentDebit(entries, p, input.originalRentAccountId);
  const amounts = assertBalancedCashVoucher(entries, input.cashAccountId, voucher.totalAmount, p.cashCreditUsd);
  return { voucher, target, entries, ...amounts };
}

export async function reviewDepotVoucher(
  tx: DbTransaction,
  companyId: number,
  p: DepotVoucherInput,
  input: DepotBatchInput,
  monthlyCfa: string,
  actor: DepotActor
) {
  const snapshot = await readDepotVoucher(tx, companyId, p, input);
  await tx.execute(
    sql`SELECT public.erp_assert_accounting_date_open(${companyId}, ${snapshot.voucher.effectiveDate ?? snapshot.voucher.voucherDate}::date)`
  );
  const reversal = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      sql`${vouchers.companyId}=${companyId} AND ${vouchers.reversalOfVoucherId}=${p.voucherId} AND ${vouchers.deletedAt} IS NULL`
    );
  if (reversal.length) refuse("HISTORICAL_PAYMENT_ALREADY_REVERSED");
  const provenance = await reviewDepotVoucherProvenance(tx, {
    companyId,
    voucher: snapshot.voucher,
    entryId: snapshot.target.id,
    rentUsd: p.rentUsd,
    ownerId: actor.userId,
    reason: input.reason,
    adoptLegacy: p.provenanceType === "LEGACY_VOUCHER_ADOPTION",
  });
  const fx = await verifyDepotHistoricalFx(tx, {
    companyId,
    voucherNumber: snapshot.voucher.voucherNumber,
    voucherDate: snapshot.voucher.voucherDate,
    entryNarration: snapshot.target.narration,
    voucherDescription: snapshot.voucher.description,
    settlementCfa: p.settlementCfa,
    historicalCfaPerUsd: p.historicalCfaPerUsd,
    ownerAttestation:
      p.fxEvidenceType === "OWNER_ATTESTATION"
        ? {
            attestingOwnerId: actor.userId,
            sourceVoucherId: snapshot.voucher.id,
            sourceVoucherEntryId: snapshot.target.id,
            statement: p.fxEvidence,
            reason: input.reason,
          }
        : undefined,
  });
  const pricing = buildHistoricalRentAllocation({
    bookUsd: p.rentUsd,
    historicalCfaPerUsd: p.historicalCfaPerUsd,
    monthlyCfa,
    settlementCfa: p.settlementCfa,
    periods: p.periods,
  });
  return { p, snapshot, fx, pricing, provenance, allocations: pricing.months };
}

export async function getPristineDepotMonths(tx: DbTransaction, companyId: number, input: DepotBatchInput) {
  const periods = new Set(input.payments.flatMap((payment) => payment.periods));
  const rows = await tx
    .select({
      id: propertyMonthlyLedger.id,
      year: propertyMonthlyLedger.year,
      month: propertyMonthlyLedger.month,
      expected: propertyMonthlyLedger.expectedAmount,
      paid: propertyMonthlyLedger.paidAmount,
      notes: propertyMonthlyLedger.notes,
      accrued: propertyMonthlyLedger.accrualVoucherId,
      prepaid: propertyMonthlyLedger.usedPrepaidAccount,
      advanced: propertyMonthlyLedger.usedAdvanceAccount,
      hasSource: sql<boolean>`(property_monthly_ledger.voucher_id IS NOT NULL OR EXISTS(
      SELECT 1 FROM property_payments pp WHERE pp.company_id=${companyId} AND pp.ledger_row_id=${propertyMonthlyLedger.id}
    ))`,
    })
    .from(propertyMonthlyLedger)
    .where(
      and(
        eq(propertyMonthlyLedger.companyId, companyId),
        eq(propertyMonthlyLedger.module, "ERP"),
        eq(propertyMonthlyLedger.contractId, input.contractId)
      )
    )
    .orderBy(propertyMonthlyLedger.id)
    .for("update");
  const existing = rows.filter((row) => periods.has(`${row.year}-${String(row.month).padStart(2, "0")}`));
  if (
    existing.some(
      (row) =>
        row.hasSource ||
        row.accrued ||
        row.prepaid ||
        row.advanced ||
        row.notes ||
        !new Decimal(row.expected).eq(750000) ||
        !new Decimal(row.paid).isZero()
    )
  ) {
    refuse("MALI_DEPOT_MONTH_HAS_EXISTING_ACCOUNTING");
  }
  return existing;
}
