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
import { MoneyDecimal, toMoney } from "../../lib/money";
import { writeAuditEvent } from "../audit";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { runWithAutoTransferCounterparties } from "./autoTransferScope";
import { getDuePeriods, getRentalBillingDay } from "./rentalPeriodService";
import {
  HADI_UNLINK_CONTRACT_IDS,
  historyGroupId,
  isReviewedHadiLegacyPayment,
  RENTAL_HISTORY_STATUS,
} from "./hadiRentalUnlinkPolicy";
import { defined } from "@shared/defined";

export class RentalUnlinkConflict extends Error {
  readonly status = 409;
}
const ids = [...HADI_UNLINK_CONTRACT_IDS];
function check(condition: unknown, message: string): void {
  if (!condition) throw new RentalUnlinkConflict(message);
}
const normalizeUnit = (s: string) => s.trim().replace(/\s+/g, " ").toUpperCase();
const sum = (values: (string | null)[]) =>
  values.reduce((total, value) => total.plus(toMoney(value ?? 0)), new MoneyDecimal(0));

async function loadPlan(tx: DbTransaction, lock: boolean) {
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
      for (const { contract, unit } of plan.source) {
        const { id: sourceUnitId, ...unitData } = unit;
        const { id: sourceContractId, ...contractData } = contract;
        const [newUnit] = await tx
          .insert(propertyUnits)
          .values({ ...unitData, companyId: 1, module: "ERP", unitType: "SHOP" })
          .returning();
        const [newContract] = await tx
          .insert(propertyContracts)
          .values({ ...contractData, companyId: 1, module: "ERP", unitId: newUnit.id, linkedCompanyId: null })
          .returning();
        const newMonths = new Map<number, number>();
        const sourceMonths = plan.months.filter((m) => m.contractId === sourceContractId);
        for (const m of sourceMonths) {
          const { id: originalId, ...data } = m;
          const v = m.accrualVoucherId === null ? undefined : plan.proof.get(m.accrualVoucherId);
          const [newMonth] = await tx
            .insert(propertyMonthlyLedger)
            .values({
              ...data,
              companyId: 1,
              module: "ERP",
              contractId: newContract.id,
              unitId: newUnit.id,
              accrualVoucherId: v && !v.deletedAt && !v.optional ? v.id : null,
            })
            .returning();
          newMonths.set(originalId, newMonth.id);
        }
        const sourcePayments = plan.payments.filter((p) => p.contractId === sourceContractId);
        if (sourcePayments.length)
          await tx.insert(propertyPayments).values(
            sourcePayments.map((p) => {
              const { id: originalId, ...data } = p;
              return {
                ...data,
                companyId: 1,
                module: "ERP",
                contractId: newContract.id,
                unitId: newUnit.id,
                ledgerRowId: defined(newMonths.get(defined(p.ledgerRowId, "payment ledger row")), "copied ledger row"),
                voucherId: null,
                cashAccountId: null,
                postingStatus: RENTAL_HISTORY_STATUS,
                postedAt: null,
                paymentGroupId: historyGroupId(originalId, defined(p.voucherId, "payment voucher")),
              };
            })
          );
        for (const doc of plan.documents.filter((d) => d.unitId === sourceUnitId)) {
          await tx
            .insert(propertyUnitDocuments)
            .values({ ...doc, id: undefined, companyId: 1, module: "ERP", unitId: newUnit.id });
        }
        // Only the original contract's sharing relationship changes. Its
        // original history, voucher pointers and all accounting journals stay.
        const detached = await tx
          .update(propertyContracts)
          .set({ linkedCompanyId: null })
          .where(
            and(
              eq(propertyContracts.id, sourceContractId),
              eq(propertyContracts.companyId, 13),
              eq(propertyContracts.linkedCompanyId, 1)
            )
          )
          .returning({ id: propertyContracts.id });
        check(detached.length === 1, "Source rental changed while unlinking.");
        const savedMonths = await tx
          .select()
          .from(propertyMonthlyLedger)
          .where(eq(propertyMonthlyLedger.contractId, newContract.id));
        const savedHistory = await tx
          .select()
          .from(propertyPayments)
          .where(eq(propertyPayments.contractId, newContract.id));
        check(
          savedMonths.length === sourceMonths.length &&
            savedHistory.length === sourcePayments.length &&
            sum(savedMonths.map((m) => m.expectedAmount)).eq(sum(sourceMonths.map((m) => m.expectedAmount))) &&
            sum(savedMonths.map((m) => m.paidAmount)).eq(sum(sourceMonths.map((m) => m.paidAmount))) &&
            sum(savedHistory.map((p) => p.amount)).eq(sum(sourcePayments.map((p) => p.amount))) &&
            savedHistory.every(
              (p) => p.postingStatus === RENTAL_HISTORY_STATUS && p.voucherId === null && p.cashAccountId === null
            ),
          "Historical statement verification failed. Nothing changed."
        );
        await writeAuditEvent(
          {
            ...actor,
            companyId: 1,
            action: "create",
            tableName: "property_contracts",
            recordId: newContract.id,
            recordIdentifier: unit.unitNumber,
            changes: {
              unlink: {
                new: {
                  sourceContractId,
                  sourceUnitId,
                  sourceCompany: 13,
                  planHash,
                  sourceMonths: sourceMonths.map((m) => ({
                    id: m.id,
                    accrualVoucherId: m.accrualVoucherId,
                    newId: newMonths.get(m.id),
                  })),
                  sourcePaymentIds: sourcePayments.map((p) => p.id),
                  originalVoucherIds: sourcePayments.map((p) => p.voucherId),
                  nonPosting: true,
                },
              },
            },
          },
          tx
        );
        await writeAuditEvent(
          {
            ...actor,
            companyId: 13,
            action: "update",
            tableName: "property_contracts",
            recordId: sourceContractId,
            recordIdentifier: unit.unitNumber,
            changes: {
              linkedCompanyId: { old: 1, new: null },
              detachedContract: { new: { companyId: 1, contractId: newContract.id, planHash } },
            },
          },
          tx
        );
        created.push({ sourceContractId, contractId: newContract.id, unitId: newUnit.id });
      }
      return { ok: true, created, contracts: plan.summaries };
    })
  );
}
