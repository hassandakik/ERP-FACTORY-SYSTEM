import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { propertyMonthlyLedger, propertyPayments, voucherEntries, vouchers } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { writeAuditEvent } from "../audit";
import { RENT_RECOGNITION_HOLD_PREFIX } from "./rentRecognitionHold";
import { HistoricalRentConversionConflict, refuseHistoricalRentConversion as refuse } from "./historicalRentAllocation";
import {
  assertDepotBatch,
  getPristineDepotMonths,
  assertDepotOwner,
  getDepotAccounts,
  getDepotContract,
  reviewDepotVoucher,
  type DepotActor,
  type DepotBatchInput,
} from "./depotHistoricalRentReview";

import { depotVoucherDigest } from "./depotHistoricalVoucherSnapshot";

type ReviewedPayment = Awaited<ReturnType<typeof reviewDepotVoucher>>;

async function makePlan(tx: DbTransaction, companyId: number, actor: DepotActor, input: DepotBatchInput) {
  await assertDepotOwner(tx, companyId, actor);
  assertDepotBatch(input);
  const contract = await getDepotContract(tx, companyId, input);
  const accounts = await getDepotAccounts(tx, companyId, input);
  const existingMonths = await getPristineDepotMonths(tx, companyId, input);
  const payments: ReviewedPayment[] = [];
  for (const p of [...input.payments].sort((a, b) => a.voucherId - b.voucherId)) {
    payments.push(await reviewDepotVoucher(tx, companyId, p, input, contract.rentalAmount, actor));
  }
  const plan = { companyId, actorId: actor.userId, contract, accounts, reason: input.reason, existingMonths, payments };
  // Validated HTTP bodies and service callers may order object keys differently.
  const canonicalPlan = JSON.stringify(plan, (_key, value: unknown) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : value
  );
  const planHash = createHash("sha256").update(canonicalPlan).digest("hex");
  return { ...plan, planHash };
}

export function previewDepotHistoricalRent(companyId: number, actor: DepotActor, input: DepotBatchInput) {
  // The same row locks and predicates are also used on apply; this route does
  // not create accounts, vouchers, payment rows, periods, or audit events.
  return db.transaction((tx) => makePlan(tx, companyId, actor, input));
}

async function recordAllocations(
  tx: DbTransaction,
  plan: Awaited<ReturnType<typeof makePlan>>,
  payment: ReviewedPayment
) {
  const { companyId, contract, accounts } = plan;
  const { snapshot, allocations, p } = payment;
  const paymentGroupId = `HISTORICAL-RENT-${companyId}-${snapshot.target.id}`;
  const result: {
    ledgerRowId: number;
    rentalPaymentId: number;
    year: number;
    month: number;
    cfa: string;
    bookUsd: string;
  }[] = [];
  for (const [i, month] of allocations.entries()) {
    const flags = {
      paidAmount: month.cfa,
      usedPrepaidAccount: true,
      // Ordinary scheduled recognition cannot use the booked historic USD.
      notes: `${RENT_RECOGNITION_HOLD_PREFIX} Historical source payment; review booked USD recognition separately.`,
    };
    const existing = plan.existingMonths.find((r) => r.year === month.year && r.month === month.month);
    const [row] = existing
      ? await tx
          .update(propertyMonthlyLedger)
          .set(flags)
          .where(and(eq(propertyMonthlyLedger.id, existing.id), eq(propertyMonthlyLedger.companyId, companyId)))
          .returning({ id: propertyMonthlyLedger.id })
      : await tx
          .insert(propertyMonthlyLedger)
          .values({
            companyId,
            module: "ERP",
            unitId: contract.unitId,
            contractId: contract.id,
            year: month.year,
            month: month.month,
            expectedAmount: month.cfa,
            ...flags,
          })
          .returning({ id: propertyMonthlyLedger.id });
    if (!row) refuse("MALI_DEPOT_MONTH_CHANGED");
    const [linked] = await tx
      .insert(propertyPayments)
      .values({
        companyId,
        module: "ERP",
        unitId: contract.unitId,
        contractId: contract.id,
        ledgerRowId: row.id,
        cashAccountId: accounts.cash.id,
        voucherId: snapshot.voucher.id,
        sourceVoucherEntryId: i === 0 ? snapshot.target.id : null,
        sourceBookUsd: month.bookUsd,
        sourceCfaPerUsd: p.historicalCfaPerUsd,
        sourceRoundingResidualCfa: i === 0 ? payment.pricing.roundingResidualCfa : null,
        sourceOriginalRentAccountId: i === 0 ? accounts.rent.id : null,
        sourcePrepaidAccountId: i === 0 ? accounts.prepaid.id : null,
        sourceVoucherDigest: i === 0 ? depotVoucherDigest(snapshot.voucher, snapshot.entries) : null,
        sourceMonthPreimage: { existed: !!existing },
        amount: month.cfa,
        currency: "CFA",
        exchangeRate: p.historicalCfaPerUsd,
        paymentDate: snapshot.voucher.voucherDate,
        forYear: month.year,
        forMonth: month.month,
        postingStatus: "POSTED",
        postedAt: new Date(),
        paymentGroupId,
        notes: "Historical payment linked to its original cash voucher; no cash was posted.",
      })
      .returning({ id: propertyPayments.id });
    result.push({ ledgerRowId: row.id, rentalPaymentId: linked.id, ...month });
  }
  return { paymentGroupId, allocations: result };
}

async function preserveOriginalVoucher(
  tx: DbTransaction,
  plan: Awaited<ReturnType<typeof makePlan>>,
  payment: ReviewedPayment
) {
  const { snapshot } = payment;
  const { companyId, accounts } = plan;
  const [updated] = await tx
    .update(voucherEntries)
    .set({ ledgerAccountId: accounts.prepaid.id })
    .where(
      and(
        eq(voucherEntries.companyId, companyId),
        eq(voucherEntries.voucherId, snapshot.voucher.id),
        eq(voucherEntries.id, snapshot.target.id),
        eq(voucherEntries.ledgerAccountId, accounts.rent.id)
      )
    )
    .returning({ id: voucherEntries.id });
  if (!updated) refuse("HISTORICAL_PAYMENT_SOURCE_ENTRY_CHANGED");
  return reconcileOriginalVoucher(tx, companyId, payment, accounts.prepaid.id);
}

async function reconcileOriginalVoucher(
  tx: DbTransaction,
  companyId: number,
  payment: ReviewedPayment,
  prepaidId: number
) {
  const { snapshot } = payment;
  const [header] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, snapshot.voucher.id)));
  const rows = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, snapshot.voucher.id)))
    .orderBy(voucherEntries.id);
  const expected = snapshot.entries.map((entry) =>
    entry.id === snapshot.target.id ? { ...entry, ledgerAccountId: prepaidId } : entry
  );
  if (
    JSON.stringify(rows) !== JSON.stringify(expected) ||
    JSON.stringify(header) !== JSON.stringify(snapshot.voucher)
  ) {
    refuse("HISTORICAL_PAYMENT_RECONCILIATION_FAILED");
  }
  return { old: snapshot.target, new: expected.find((e) => e.id === snapshot.target.id) };
}

async function applyReviewedPayment(
  tx: DbTransaction,
  actor: DepotActor,
  plan: Awaited<ReturnType<typeof makePlan>>,
  payment: ReviewedPayment
) {
  const entry = await preserveOriginalVoucher(tx, plan, payment);
  const link = await recordAllocations(tx, plan, payment);
  // Verify after inserting allocations as well (including effects of database triggers).
  await reconcileOriginalVoucher(tx, plan.companyId, payment, plan.accounts.prepaid.id);
  await writeAuditEvent(
    {
      action: "migrate",
      tableName: "property_payments",
      recordId: link.allocations[0].rentalPaymentId,
      companyId: plan.companyId,
      ...actor,
      reason: plan.reason,
      recordIdentifier: payment.snapshot.voucher.voucherNumber,
      changes: {
        sourceEntry: entry,
        sourceVoucher: { new: payment.snapshot.voucher },
        cashCreditPreserved: { new: payment.snapshot.cash },
        rentalAllocation: { new: link },
        voucherProvenance: { new: payment.provenance },
        historicalCfaPerUsd: { new: payment.p.historicalCfaPerUsd },
        historicalFxEvidence: {
          new: {
            operatorReference: payment.p.fxEvidence,
            ...payment.fx,
            ...(payment.fx.type === "OWNER_ATTESTATION" ? { recordedAt: new Date().toISOString() } : {}),
          },
        },
        settlementCfa: { new: payment.pricing.settlementCfa },
        roundingResidualCfa: { new: payment.pricing.roundingResidualCfa },
        reviewedPlanHash: { new: plan.planHash },
      },
    },
    tx
  );
  return {
    voucherId: payment.snapshot.voucher.id,
    sourceVoucherEntryId: payment.snapshot.target.id,
    cashCreditUsd: payment.snapshot.cash,
    bookUsd: payment.p.rentUsd,
    ...link,
  };
}

export function applyDepotHistoricalRent(
  companyId: number,
  actor: DepotActor,
  input: DepotBatchInput,
  approvedHash: string
) {
  return db.transaction(
    async (tx) => {
      const plan = await makePlan(tx, companyId, actor, input);
      if (plan.planHash !== approvedHash) throw new HistoricalRentConversionConflict("MALI_DEPOT_PLAN_CHANGED");
      const payments = [];
      for (const payment of plan.payments) payments.push(await applyReviewedPayment(tx, actor, plan, payment));
      return { payments, cashMovementUsd: "0.00", newVouchers: 0, planHash: plan.planHash };
    },
    { isolationLevel: "serializable" }
  );
}
