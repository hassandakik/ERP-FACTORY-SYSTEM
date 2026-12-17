import { createHash } from "node:crypto";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { ledgerAccounts, propertyMonthlyLedger, propertyPayments } from "@shared/schema";
import Decimal from "decimal.js";
import type { DbTransaction } from "../../db";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { assertDepotOwner, getDepotContract, type DepotActor } from "./depotHistoricalRentReview";
import { depotVoucherDigest, lockDepotVoucherSnapshot } from "./depotHistoricalVoucherSnapshot";
import { isRentRecognitionHeld } from "./rentRecognitionHold";
import { refuseHistoricalRentConversion as refuse } from "./historicalRentAllocation";

export type DepotLifecycleInput = {
  contractId: number;
  expenseAccountId: number;
  through: string;
  reason: string;
};
type Allocation = typeof propertyPayments.$inferSelect;
type Month = typeof propertyMonthlyLedger.$inferSelect;

export function monthEnd(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function checkMonth(month: Month | undefined, payment: Allocation) {
  if (
    !month ||
    month.year !== payment.forYear ||
    month.month !== payment.forMonth ||
    month.unitId !== payment.unitId ||
    month.contractId !== payment.contractId
  ) {
    return refuse("DEPOT_HISTORICAL_MONTH_WRONG_SOURCE");
  }
  if (
    !payment.sourceMonthPreimage ||
    !isRentRecognitionHeld(month.notes) ||
    !month.usedPrepaidAccount ||
    month.usedAdvanceAccount ||
    !new Decimal(month.paidAmount).eq(payment.amount) ||
    !new Decimal(month.expectedAmount).eq(payment.amount)
  ) {
    return refuse("DEPOT_HISTORICAL_MONTH_CHANGED");
  }
  return month;
}

function checkAnchor(anchor: Allocation | undefined) {
  if (
    !anchor?.voucherId ||
    !anchor.sourceVoucherEntryId ||
    !anchor.sourceOriginalRentAccountId ||
    !anchor.sourcePrepaidAccountId ||
    !anchor.sourceVoucherDigest ||
    !anchor.sourceCfaPerUsd
  ) {
    return refuse("DEPOT_HISTORICAL_SOURCE_PREIMAGE_REQUIRED");
  }
  return {
    voucherId: anchor.voucherId,
    entryId: anchor.sourceVoucherEntryId,
    originalAccount: anchor.sourceOriginalRentAccountId,
    prepaidAccount: anchor.sourcePrepaidAccountId,
    originalDigest: anchor.sourceVoucherDigest,
    rate: anchor.sourceCfaPerUsd,
  };
}

async function loadGroup(
  tx: DbTransaction,
  companyId: number,
  groupId: string,
  payments: Allocation[],
  months: Month[]
) {
  const anchor = payments.find((p) => p.sourceVoucherEntryId !== null);
  const source = checkAnchor(anchor);
  if (
    payments.length !== 3 ||
    payments.some(
      (p) =>
        p.voucherId !== source.voucherId ||
        p.postingStatus !== "POSTED" ||
        !p.sourceBookUsd ||
        p.sourceCfaPerUsd !== source.rate
    )
  ) {
    refuse("DEPOT_HISTORICAL_GROUP_CHANGED_OR_VOIDED");
  }
  const original = await lockDepotVoucherSnapshot(tx, companyId, source.voucherId);
  const moved = original.entries.find((e) => e.id === source.entryId);
  const restored = original.entries.map((e) =>
    e.id === source.entryId ? { ...e, ledgerAccountId: source.originalAccount } : e
  );
  if (
    moved?.ledgerAccountId !== source.prepaidAccount ||
    depotVoucherDigest(original.voucher, restored) !== source.originalDigest
  ) {
    refuse("DEPOT_HISTORICAL_ORIGINAL_VOUCHER_CHANGED");
  }
  return {
    groupId,
    source,
    voucherNumber: original.voucher.voucherNumber,
    allocations: payments.map((payment) => ({
      payment,
      month: checkMonth(
        months.find((row) => row.id === payment.ledgerRowId),
        payment
      ),
    })),
  };
}

export async function reviewDepotLifecycle(
  tx: DbTransaction,
  companyId: number,
  actor: DepotActor,
  input: DepotLifecycleInput,
  operation: "recognize" | "reverse"
) {
  await assertDepotOwner(tx, companyId, actor);
  await getDepotContract(tx, companyId, { contractId: input.contractId });
  if (input.through > (await companyBusinessDate(companyId, tx))) refuse("DEPOT_HISTORICAL_DATE_IN_FUTURE");
  const [expense] = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.id, input.expenseAccountId)))
    .for("share");
  if (
    !expense?.active ||
    expense.deletedAt ||
    expense.accountType !== "Indirect Expense" ||
    !/^rental expenses?\s*[-–]\s*mali$/i.test(expense.name.trim())
  ) {
    return refuse("DEPOT_HISTORICAL_EXPENSE_ACCOUNT_UNVERIFIED");
  }
  const payments = await tx
    .select()
    .from(propertyPayments)
    .where(
      and(
        eq(propertyPayments.companyId, companyId),
        eq(propertyPayments.module, "ERP"),
        eq(propertyPayments.contractId, input.contractId),
        isNotNull(propertyPayments.sourceBookUsd)
      )
    )
    .orderBy(propertyPayments.id)
    .for("update");
  const grouped = new Map<string, Allocation[]>();
  for (const payment of payments) {
    if (!payment.paymentGroupId) return refuse("DEPOT_HISTORICAL_GROUP_MISSING");
    const group = grouped.get(payment.paymentGroupId) ?? [];
    group.push(payment);
    grouped.set(payment.paymentGroupId, group);
  }
  if (grouped.size !== 4) return refuse("DEPOT_HISTORICAL_COMPLETE_BATCH_REQUIRED");
  const months = await tx
    .select()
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
  const groups = [];
  for (const [id, group] of grouped) groups.push(await loadGroup(tx, companyId, id, group, months));
  // Detect other use of these rows, including a scheduled payment that has
  // not yet updated paid_amount. No downstream allocation is silently voided.
  const conflicting = await tx.execute(sql`SELECT 1 FROM property_payments p
    WHERE p.company_id=${companyId} AND p.contract_id=${input.contractId}
      AND p.source_book_usd IS NULL AND p.posting_status <> 'VOID'
      AND p.ledger_row_id IN (SELECT q.ledger_row_id FROM property_payments q
        WHERE q.company_id=${companyId} AND q.contract_id=${input.contractId}
        AND q.source_book_usd IS NOT NULL) LIMIT 1`);
  if (conflicting.rows.length) refuse("DEPOT_HISTORICAL_DOWNSTREAM_PAYMENT_FOUND");
  const plan = { companyId, actorId: actor.userId, input, operation, groups };
  return { ...plan, planHash: createHash("sha256").update(JSON.stringify(plan)).digest("hex") };
}
