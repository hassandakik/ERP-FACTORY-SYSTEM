import { createHash } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  propertyContracts,
  propertyUnits,
  propertyMonthlyLedger,
  propertyPayments,
  propertyUnitDocuments,
  vouchers,
  ledgerAccounts,
  voucherEntries,
} from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { runWithAutoTransferCounterparties } from "./autoTransferScope";
import { getDuePeriods, getRentalBillingDay } from "./rentalPeriodService";
import { HADI_UNLINK_CONTRACT_IDS, isReviewedHadiLegacyPayment } from "./hadiRentalUnlinkPolicy";
import { check, copySourceRentalTx, RentalUnlinkConflict, sum } from "./hadiRentalUnlinkCopy";

export { RentalUnlinkConflict } from "./hadiRentalUnlinkCopy";
const ids = [...HADI_UNLINK_CONTRACT_IDS];
const normalizeUnit = (s: string) => s.trim().replace(/\s+/g, " ").toUpperCase();

async function loadRentalEvidenceTx(tx: DbTransaction, lock: boolean) {
  if (lock) {
    // Payment allocation uses the same contract advisory lock.
    for (const id of ids) await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"rental-contract:13:" + id}))`);
    const idList = sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `
    );
    await tx.execute(sql`SELECT id FROM property_contracts WHERE id IN (${idList}) ORDER BY id FOR UPDATE`);
    await tx.execute(
      sql`SELECT id FROM property_monthly_ledger WHERE contract_id IN (${idList}) ORDER BY id FOR UPDATE`
    );
    await tx.execute(sql`SELECT id FROM property_payments WHERE contract_id IN (${idList}) ORDER BY id FOR UPDATE`);
  }
  const asOf = await companyBusinessDate(1, tx);
  const source = await tx
    .select({ contract: propertyContracts, unit: propertyUnits })
    .from(propertyContracts)
    .innerJoin(propertyUnits, eq(propertyContracts.unitId, propertyUnits.id))
    .where(
      and(
        inArray(propertyContracts.id, ids),
        eq(propertyContracts.companyId, 13),
        eq(propertyContracts.module, "PROPERTIES"),
        eq(propertyContracts.linkedCompanyId, 1),
        eq(propertyContracts.status, "ACTIVE")
      )
    )
    .orderBy(propertyContracts.id);
  check(
    source.length === ids.length,
    "The five reviewed shared rentals are not all active and linked. Nothing changed."
  );
  const months = await tx
    .select()
    .from(propertyMonthlyLedger)
    .where(inArray(propertyMonthlyLedger.contractId, ids))
    .orderBy(propertyMonthlyLedger.id);
  const payments = await tx
    .select()
    .from(propertyPayments)
    .where(inArray(propertyPayments.contractId, ids))
    .orderBy(propertyPayments.id);
  const voucherIds = [
    ...new Set(
      [...months.map((m) => m.accrualVoucherId), ...payments.map((p) => p.voucherId)].filter(
        (id): id is number => id !== null
      )
    ),
  ];
  const proofVouchers = voucherIds.length
    ? await tx
        .select({
          id: vouchers.id,
          companyId: vouchers.companyId,
          deletedAt: vouchers.deletedAt,
          optional: vouchers.optional,
          voucherType: vouchers.voucherType,
        })
        .from(vouchers)
        .where(inArray(vouchers.id, voucherIds))
        .orderBy(vouchers.id)
    : [];
  const proof = new Map(proofVouchers.map((v) => [v.id, v]));
  const cashIds = [...new Set(payments.map((p) => p.cashAccountId).filter((id): id is number => id !== null))];
  const cash = cashIds.length
    ? await tx
        .select({ id: ledgerAccounts.id, companyId: ledgerAccounts.companyId })
        .from(ledgerAccounts)
        .where(inArray(ledgerAccounts.id, cashIds))
        .orderBy(ledgerAccounts.id)
    : [];
  const cashOwner = new Map(cash.map((a) => [a.id, a.companyId]));
  const accrualIds = [...new Set(months.map((m) => m.accrualVoucherId).filter((id): id is number => id !== null))];
  const accrualEntries = accrualIds.length
    ? await tx
        .select({
          voucherId: voucherEntries.voucherId,
          accountId: voucherEntries.ledgerAccountId,
          debit: voucherEntries.debitAmount,
          credit: voucherEntries.creditAmount,
          narration: voucherEntries.narration,
        })
        .from(voucherEntries)
        .where(and(eq(voucherEntries.companyId, 1), inArray(voucherEntries.voucherId, accrualIds)))
        .orderBy(voucherEntries.id)
    : [];
  const destinationUnits = await tx
    .select({ id: propertyUnits.id, unitNumber: propertyUnits.unitNumber })
    .from(propertyUnits)
    .where(and(eq(propertyUnits.companyId, 1), eq(propertyUnits.module, "ERP")))
    .orderBy(propertyUnits.id);
  const documents = await tx
    .select()
    .from(propertyUnitDocuments)
    .where(
      and(
        eq(propertyUnitDocuments.companyId, 13),
        eq(propertyUnitDocuments.module, "PROPERTIES"),
        inArray(
          propertyUnitDocuments.unitId,
          source.map((s) => s.unit.id)
        )
      )
    )
    .orderBy(propertyUnitDocuments.id);

  return {
    asOf,
    source,
    months,
    payments,
    proofVouchers,
    proof,
    cash,
    cashOwner,
    accrualIds,
    accrualEntries,
    destinationUnits,
    documents,
  };
}
function verifyRentalEvidence(evidence: Awaited<ReturnType<typeof loadRentalEvidenceTx>>) {
  const { asOf, source, months, payments, proof, cashOwner, accrualIds, accrualEntries, destinationUnits } = evidence;
  for (const { contract, unit } of source) {
    check(
      unit.companyId === 13 &&
        unit.module === "PROPERTIES" &&
        unit.active &&
        unit.unitType === "WAREHOUSE" &&
        !contract.isInternal &&
        contract.currency === "USD" &&
        toMoney(contract.guaranteeAmount).isZero() &&
        toMoney(contract.guaranteePostedAmount ?? 0).isZero() &&
        !contract.guaranteePostedToStatement,
      "Lease type, currency or guarantee changed. Review required."
    );
    check(
      !destinationUnits.some((u) => normalizeUnit(u.unitNumber) === normalizeUnit(unit.unitNumber)),
      "A destination shop already has this unit number: " + unit.unitNumber
    );
    const rows = months.filter((m) => m.contractId === contract.id);
    const pmt = payments.filter((p) => p.contractId === contract.id);
    const due = getDuePeriods(contract.startDate, getRentalBillingDay(contract.startDate), asOf);
    check(
      rows.length === due.length &&
        due.every((period) => rows.some((m) => m.year === period.year && m.month === period.month)),
      "Missing or future rental months for " + unit.unitNumber + ". Run the normal rental reconciliation first."
    );
    for (const p of pmt) {
      const v = p.voucherId === null ? undefined : proof.get(p.voucherId);
      check(
        p.companyId === 13 &&
          p.unitId === unit.id &&
          p.postingStatus === "POSTED" &&
          p.paymentDate <= asOf &&
          p.currency === "USD" &&
          toMoney(p.exchangeRate).eq(1) &&
          toMoney(p.amount).gt(0) &&
          p.ledgerRowId !== null &&
          !p.notes?.includes("[Guarantee") &&
          rows.some((m) => m.id === p.ledgerRowId && m.year === p.forYear && m.month === p.forMonth),
        "Unsupported scheduled, guarantee, future or unallocated payment on " + unit.unitNumber
      );
      check(
        v &&
          !v.deletedAt &&
          !v.optional &&
          p.cashAccountId !== null &&
          cashOwner.get(p.cashAccountId) === v.companyId &&
          ((p.module === "PROPERTIES" && v.companyId === 13) || (v.companyId === 1 && isReviewedHadiLegacyPayment(p))),
        "Original payment voucher evidence changed: payment " + p.id
      );
    }
    for (const m of rows) {
      const paid = sum(pmt.filter((p) => p.ledgerRowId === m.id).map((p) => p.amount));
      const expected = toMoney(m.expectedAmount);
      check(
        m.companyId === 13 &&
          m.module === "PROPERTIES" &&
          m.unitId === unit.id &&
          !m.usedAdvanceAccount &&
          !m.usedPrepaidAccount &&
          expected.gt(0) &&
          paid.eq(toMoney(m.paidAmount)) &&
          (paid.isZero() || paid.eq(expected)),
        "Unsupported partial/prepaid or unreconciled month on " + unit.unitNumber
      );
      const v = m.accrualVoucherId === null ? undefined : proof.get(m.accrualVoucherId);
      check(
        v &&
          v.companyId === 1 &&
          !v.optional &&
          (!v.deletedAt || (paid.eq(expected) && v.id === 8565 && m.year * 100 + m.month <= 202606)),
        "Original tenant accrual evidence changed for " + unit.unitNumber
      );
      if (paid.isZero()) {
        const lines = accrualEntries.filter((e) => e.voucherId === m.accrualVoucherId);
        const narration = "Rent accrual - " + unit.unitNumber + " - " + String(m.month).padStart(2, "0") + "/" + m.year;
        const expense = sum(lines.filter((e) => e.accountId === 1007 && e.narration === narration).map((e) => e.debit));
        const payable = sum(lines.filter((e) => e.accountId === 1021).map((e) => e.credit));
        check(
          v?.voucherType === "Journal" && expense.eq(expected) && payable.gte(expected),
          "The unpaid month lacks its original HADI payable evidence: " + unit.unitNumber
        );
      }
    }
  }
  for (const id of accrualIds) {
    const outstanding = sum(
      months.filter((m) => m.accrualVoucherId === id && toMoney(m.paidAmount).isZero()).map((m) => m.expectedAmount)
    );
    const credited = sum(accrualEntries.filter((e) => e.voucherId === id && e.accountId === 1021).map((e) => e.credit));
    check(credited.gte(outstanding), "Unpaid rental months exceed the original payable voucher credit.");
  }
}
async function loadPlan(tx: DbTransaction, lock: boolean) {
  const evidence = await loadRentalEvidenceTx(tx, lock);
  verifyRentalEvidence(evidence);
  const { asOf, source, months, payments, proofVouchers, proof, cash, accrualEntries, destinationUnits, documents } =
    evidence;
  const planHash = createHash("sha256")
    .update(
      JSON.stringify({
        asOf,
        source,
        months,
        payments,
        proofVouchers,
        cash,
        accrualEntries,
        destinationUnits,
        documents,
      })
    )
    .digest("hex");
  const summaries = source.map(({ contract, unit }) => {
    const expected = sum(months.filter((m) => m.contractId === contract.id).map((m) => m.expectedAmount));
    const paid = sum(payments.filter((p) => p.contractId === contract.id).map((p) => p.amount));
    return {
      contractId: contract.id,
      unitNumber: unit.unitNumber,
      tenantName: contract.tenantName,
      monthlyRent: contract.rentalAmount,
      expected: expected.toFixed(2),
      paid: paid.toFixed(2),
      outstanding: expected.minus(paid).toFixed(2),
    };
  });
  return { asOf, planHash, summaries, source, months, payments, proof, documents };
}

export async function previewHadiRentalUnlink(companyId: number) {
  check(companyId === 1, "Only HADI L'SHI can detach these reviewed rentals.");
  return runWithAutoTransferCounterparties([13], async () => {
    try {
      const plan = await db.transaction((tx) => loadPlan(tx, false));
      return { canApply: true as const, asOf: plan.asOf, planHash: plan.planHash, contracts: plan.summaries };
    } catch (error) {
      if (error instanceof RentalUnlinkConflict)
        return { canApply: false as const, reason: error.message, contracts: [] };
      throw error;
    }
  });
}

export async function applyHadiRentalUnlink(
  companyId: number,
  planHash: string,
  actor: { userId: string; username: string }
) {
  check(companyId === 1, "Only HADI L'SHI can detach these reviewed rentals.");
  return runWithAutoTransferCounterparties([13], () =>
    db.transaction(async (tx) => {
      const plan = await loadPlan(tx, true);
      check(plan.planHash === planHash, "Rental history changed after review. Refresh the unlink preview.");
      const created: Array<{ sourceContractId: number; contractId: number; unitId: number }> = [];
      for (const source of plan.source) created.push(await copySourceRentalTx(tx, plan, source, { actor, planHash }));
      return { ok: true, created, contracts: plan.summaries };
    })
  );
}
