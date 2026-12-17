import { and, eq, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import {
  accountingPostingRequests,
  propertyMonthlyLedger,
  propertyPayments,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { reverseVoucherTx } from "../accounting/voucherCorrection";
import { createDatabasePostingDependencies } from "../accounting/database-posting-dependencies/databasePostingDependencies";
import { writeAuditEvent } from "../audit";
import { type DepotActor } from "./depotHistoricalRentReview";
import { type DepotLifecycleInput, monthEnd, reviewDepotLifecycle } from "./depotHistoricalRentLifecycleReview";
import { lockDepotVoucherSnapshot } from "./depotHistoricalVoucherSnapshot";
import { RENT_RECOGNITION_HOLD_PREFIX } from "./rentRecognitionHold";
import { refuseHistoricalRentConversion as refuse } from "./historicalRentAllocation";

const recognitionSource = "rental-depot-historical-book-recognition";
type Plan = Awaited<ReturnType<typeof reviewDepotLifecycle>>;
type Group = Plan["groups"][number];
type Allocation = Group["allocations"][number];
const postingDependencies = createDatabasePostingDependencies();

export function previewDepotHistoricalLifecycle(
  companyId: number,
  actor: DepotActor,
  input: DepotLifecycleInput,
  operation: "recognize" | "reverse"
) {
  return db.transaction((tx) => reviewDepotLifecycle(tx, companyId, actor, input, operation));
}

function allocationBookCost(allocation: Allocation) {
  if (!allocation.payment.sourceBookUsd) return refuse("DEPOT_HISTORICAL_BOOK_COST_REQUIRED");
  return allocation.payment.sourceBookUsd;
}

async function verifiedRecognition(tx: DbTransaction, plan: Plan, group: Group, allocation: Allocation) {
  const { month, payment } = allocation;
  if (!month.accrualVoucherId) return null;
  const [identity] = await tx
    .select({ id: accountingPostingRequests.id })
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, plan.companyId),
        eq(accountingPostingRequests.voucherId, month.accrualVoucherId),
        eq(accountingPostingRequests.sourceType, recognitionSource),
        eq(accountingPostingRequests.sourceId, String(payment.id))
      )
    );
  if (!identity) refuse("DEPOT_HISTORICAL_UNREVIEWED_RECOGNITION");
  const snapshot = await lockDepotVoucherSnapshot(tx, plan.companyId, month.accrualVoucherId);
  const { voucher, entries } = snapshot;
  const amount = new Decimal(allocationBookCost(allocation));
  const debit = entries.find(
    (e) =>
      e.ledgerAccountId === plan.input.expenseAccountId &&
      amount.eq(e.debitAmount ?? 0) &&
      new Decimal(e.creditAmount ?? 0).isZero()
  );
  const credit = entries.find(
    (e) =>
      e.ledgerAccountId === group.source.prepaidAccount &&
      amount.eq(e.creditAmount ?? 0) &&
      new Decimal(e.debitAmount ?? 0).isZero()
  );
  if (
    voucher.currency !== "USD" ||
    voucher.voucherType !== "Journal" ||
    voucher.deletedAt ||
    voucher.optional ||
    !voucher.postedByEngine ||
    !amount.eq(voucher.totalAmount) ||
    entries.length !== 2 ||
    !debit ||
    !credit ||
    voucher.voucherDate !== monthEnd(month.year, month.month)
  ) {
    refuse("DEPOT_HISTORICAL_RECOGNITION_CHANGED");
  }
  const reversed = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      sql`${vouchers.companyId}=${plan.companyId} AND ${vouchers.reversalOfVoucherId}=${voucher.id} AND ${vouchers.deletedAt} IS NULL`
    );
  if (reversed.length) refuse("DEPOT_HISTORICAL_RECOGNITION_ALREADY_REVERSED");
  return voucher;
}

async function recognizeAllocation(
  tx: DbTransaction,
  plan: Plan,
  actor: DepotActor,
  group: Group,
  allocation: Allocation
) {
  const { month, payment } = allocation;
  const date = monthEnd(month.year, month.month);
  if (date > plan.input.through) return;
  if (await verifiedRecognition(tx, plan, group, allocation)) return;
  const amount = allocationBookCost(allocation);
  // This is consumption of a USD book asset, not conversion of CFA at a new
  // rate. CFA settlement/rate remain attached to the source allocation/audit.
  const narration = `Source ${group.voucherNumber}; allocation ${payment.id}; original rate ${group.source.rate} CFA/USD; CFA ${payment.amount}`;
  const posted = await postErpVoucherTx(tx, {
    companyId: plan.companyId,
    voucherType: "Journal",
    voucherDate: date,
    description: "Depot 1 historical prepaid rent recognition",
    currency: "USD",
    sourceModule: "ERP",
    source: { type: recognitionSource, id: payment.id },
    actor: { ...actor, reason: plan.input.reason },
    lines: [
      { ledgerAccountId: plan.input.expenseAccountId, debit: amount, narration },
      { ledgerAccountId: group.source.prepaidAccount, credit: amount, narration },
    ],
  });
  const updated = await tx
    .update(propertyMonthlyLedger)
    .set({ accrualVoucherId: posted.voucher.id })
    .where(
      sql`${propertyMonthlyLedger.id}=${month.id} AND ${propertyMonthlyLedger.companyId}=${plan.companyId}
      AND ${propertyMonthlyLedger.accrualVoucherId} IS NULL`
    )
    .returning({ id: propertyMonthlyLedger.id });
  if (updated.length !== 1) refuse("DEPOT_HISTORICAL_RECOGNITION_RACE");
  await writeAuditEvent(
    {
      ...actor,
      companyId: plan.companyId,
      action: "approve",
      tableName: "property_monthly_ledger",
      recordId: month.id,
      recordIdentifier: group.voucherNumber,
      reason: plan.input.reason,
      changes: {
        voucherId: { new: posted.voucher.id },
        historicalBookUsd: { new: amount },
        originalCfaPerUsd: { new: group.source.rate },
        reviewedPlanHash: { new: plan.planHash },
      },
    },
    tx
  );
  return { monthId: month.id, recognitionVoucherId: posted.voucher.id, bookUsd: amount };
}

async function reverseRecognition(
  tx: DbTransaction,
  plan: Plan,
  actor: DepotActor,
  group: Group,
  allocation: Allocation
) {
  const voucher = await verifiedRecognition(tx, plan, group, allocation);
  if (!voucher) return null;
  await tx.execute(sql`SELECT set_config('app.depot_recognition_reversal_id', ${String(voucher.id)}, true)`);
  const result = await reverseVoucherTx(
    tx,
    {
      companyId: plan.companyId,
      voucherId: voucher.id,
      reversalDate: voucher.voucherDate,
      reason: plan.input.reason,
      actor: { ...actor, reason: plan.input.reason },
      description: "Reverse Depot 1 historical prepaid rent recognition",
    },
    postingDependencies
  );
  await tx.execute(sql`SELECT set_config('app.depot_recognition_reversal_id', '', true)`);
  return result.reversal.id;
}

async function reverseGroup(tx: DbTransaction, plan: Plan, actor: DepotActor, group: Group) {
  const reversals: { monthId: number; recognitionReversalId: number | null }[] = [];
  for (const allocation of group.allocations) {
    const recognitionReversalId = await reverseRecognition(tx, plan, actor, group, allocation);
    reversals.push({ monthId: allocation.month.id, recognitionReversalId });
  }
  const voided = await voidAllocations(tx, plan.companyId, group);
  const restored = await tx
    .update(voucherEntries)
    .set({ ledgerAccountId: group.source.originalAccount })
    .where(
      and(
        eq(voucherEntries.companyId, plan.companyId),
        eq(voucherEntries.id, group.source.entryId),
        eq(voucherEntries.voucherId, group.source.voucherId),
        eq(voucherEntries.ledgerAccountId, group.source.prepaidAccount)
      )
    )
    .returning({ id: voucherEntries.id });
  if (restored.length !== 1) refuse("DEPOT_HISTORICAL_ORIGINAL_ENTRY_NOT_RESTORED");
  const voucher = await lockDepotVoucherSnapshot(tx, plan.companyId, group.source.voucherId);
  if (voucher.digest !== group.source.originalDigest) refuse("DEPOT_HISTORICAL_RESTORE_RECONCILIATION_FAILED");
  await writeAuditEvent(
    {
      ...actor,
      companyId: plan.companyId,
      action: "reverse",
      tableName: "property_payments",
      recordId: voided[0].id,
      recordIdentifier: group.voucherNumber,
      reason: plan.input.reason,
      changes: {
        sourceEntry: { old: group.source.prepaidAccount, new: group.source.originalAccount },
        allocations: { old: group.allocations, new: voided },
        recognitionReversals: { new: reversals },
        originalVoucherDigest: { new: voucher.digest },
        reviewedPlanHash: { new: plan.planHash },
      },
    },
    tx
  );
  return {
    groupId: group.groupId,
    sourceVoucherEntryId: group.source.entryId,
    originalVoucherRestored: true,
    reversals,
  };
}

async function voidAllocations(tx: DbTransaction, companyId: number, group: Group) {
  await tx.execute(sql`SELECT set_config('app.depot_historical_void_group', ${group.groupId}, true)`);
  const voided = await tx
    .update(propertyPayments)
    .set({ postingStatus: "VOID" })
    .where(
      and(
        eq(propertyPayments.companyId, companyId),
        eq(propertyPayments.paymentGroupId, group.groupId),
        eq(propertyPayments.postingStatus, "POSTED")
      )
    )
    .returning();
  if (voided.length !== 3) refuse("DEPOT_HISTORICAL_ALLOCATION_VOID_FAILED");
  await tx.execute(sql`SELECT set_config('app.depot_historical_void_group', '', true)`);
  for (const { month, payment } of group.allocations) {
    await tx
      .update(propertyMonthlyLedger)
      .set({
        paidAmount: "0",
        usedPrepaidAccount: false,
        usedAdvanceAccount: false,
        accrualVoucherId: null,
        notes: payment.sourceMonthPreimage?.existed
          ? null
          : `${RENT_RECOGNITION_HOLD_PREFIX} Source payment reversed; historical obligation requires review.`,
      })
      .where(and(eq(propertyMonthlyLedger.id, month.id), eq(propertyMonthlyLedger.companyId, companyId)));
  }
  return voided;
}

export function applyDepotHistoricalLifecycle(
  companyId: number,
  actor: DepotActor,
  input: DepotLifecycleInput,
  operation: "recognize" | "reverse",
  approvedHash: string
) {
  return db.transaction(
    async (tx) => {
      const plan = await reviewDepotLifecycle(tx, companyId, actor, input, operation);
      if (plan.planHash !== approvedHash) refuse("DEPOT_HISTORICAL_PLAN_CHANGED");
      if (operation === "reverse") {
        const reversed = [];
        for (const group of plan.groups) reversed.push(await reverseGroup(tx, plan, actor, group));
        return { reversed, cashMovementUsd: "0.00" };
      }
      const recognized = [];
      for (const group of plan.groups)
        for (const allocation of group.allocations) {
          const result = await recognizeAllocation(tx, plan, actor, group, allocation);
          if (result) recognized.push(result);
        }
      return { recognized, cashMovementUsd: "0.00" };
    },
    { isolationLevel: "serializable" }
  );
}
