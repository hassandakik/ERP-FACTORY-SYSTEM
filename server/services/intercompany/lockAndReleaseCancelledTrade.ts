// Extracted from ./cancel.ts
import { eq, inArray, sql } from "drizzle-orm";
import {
  intercompanyDestinationReceipts,
  intercompanyPaymentAllocations,
  intercompanySharedChargeAllocations,
  intercompanySharedChargeInvoices,
  intercompanyTradeCancellations,
  intercompanyTrades,
} from "@shared/schema";
import { MoneyDecimal } from "../../lib/money";
import { INTERCOMPANY_PAYMENT_LOCK_NAMESPACE } from "./payment-core/paymentAllocationCore";
import { loadTradeTx, rejectEdit, requireUnreceived, type EditIdentity } from "./tradeSync";
import { cents } from "./payment-core/tradeRevisionMath";
import { assertHistoricalReceiptAccountingTx } from "./historical-receipt/historicalReceiptAccounting";
import type { DbTransaction } from "../../db";
import type { loadCancellableTrade } from "./loadCancellableTrade";
import { type CancelIntercompanyTradeInput } from "./loadCancellableTrade";

function replayedCancellation(
  fresh: typeof intercompanyTrades.$inferSelect,
  oldCancel: typeof intercompanyTradeCancellations.$inferSelect,
  input: CancelIntercompanyTradeInput,
  fingerprint: string
) {
  if (
    fresh.state !== "canceled" ||
    oldCancel.requestKey !== input.requestKey ||
    oldCancel.requestFingerprint !== fingerprint
  ) {
    rejectEdit("Already canceled with different evidence. No second reversal is permitted", "IC_CANCEL_REPLAY");
  }
  return {
    done: true as const,
    value: {
      tradeId: input.tradeId,
      canceled: true,
      replayed: true,
      cancellationId: oldCancel.id,
      releasedCredit: oldCancel.releasedCredit,
    },
  };
}

export async function lockAndReleaseCancelledTrade(
  { trade, fingerprint }: Pick<Awaited<ReturnType<typeof loadCancellableTrade>>, "trade" | "fingerprint">,
  tx: DbTransaction,
  input: CancelIntercompanyTradeInput,
  actor: EditIdentity,
  historicalCancellationRehearsal = false
) {
  // Same source-company lock order as import, edits, shared invoices and Phase 4 cash.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${INTERCOMPANY_PAYMENT_LOCK_NAMESPACE}, ${trade.sourceCompanyId})`);
  const [fresh] = await tx
    .select()
    .from(intercompanyTrades)
    .where(eq(intercompanyTrades.id, input.tradeId))
    .for("update");
  if (!fresh) rejectEdit("Linked trade disappeared");
  const [oldCancel] = await tx
    .select()
    .from(intercompanyTradeCancellations)
    .where(eq(intercompanyTradeCancellations.tradeId, input.tradeId));
  if (oldCancel) return replayedCancellation(fresh, oldCancel, input, fingerprint);
  validateTradeVersion(fresh, input);
  const data = await loadTradeTx(tx, input.tradeId, false);
  const applyOriginKindHistoricalPo = () => {
    if (data.originKind === "historical-po" && (!historicalCancellationRehearsal || process.env.NODE_ENV !== "test"))
      rejectEdit(
        "Historical PO cancellation requires coordinated migration reconciliation",
        "IC_HISTORICAL_LIFECYCLE_HELD"
      );
  };
  applyOriginKindHistoricalPo();
  const applyHistoricalCancellationRehearsalOrigin = () => {
    if (historicalCancellationRehearsal && data.originKind !== "historical-po")
      rejectEdit("Historical cancellation requires historical conversion evidence");
  };
  applyHistoricalCancellationRehearsalOrigin();
  requireUnreceived(data);
  const [received] = await tx
    .select({ id: intercompanyDestinationReceipts.id })
    .from(intercompanyDestinationReceipts)
    .where(eq(intercompanyDestinationReceipts.tradeId, fresh.id));
  rejectReceivedStock(received);

  // Original external supplier invoices must NOT be deleted or debited merely
  // because the internal sale was canceled. Confirmed shared charge invoice
  // face amounts are immutable. An authorized Shared Charge Editor must first
  // redistribute any share to other active containers using Phase 3's audited
  // shared invoice revision; a zero amount alone is not sufficient evidence.
  const shared = await tx
    .select()
    .from(intercompanySharedChargeAllocations)
    .where(eq(intercompanySharedChargeAllocations.tradeId, fresh.id));
  rejectSharedCharges(shared);
  if (shared.length) {
    if (input.sharedChargeDecision !== "redistributed") {
      rejectEdit(
        "Confirm the authorized shared-invoice redistribution before removing this container",
        "IC_CANCEL_SHARED_CHARGE"
      );
    }
    const invoices = await tx
      .select()
      .from(intercompanySharedChargeInvoices)
      .where(
        inArray(
          intercompanySharedChargeInvoices.id,
          shared.map((s) => s.invoiceId)
        )
      );
    const applyInvoicesSharedInvState = () => {
      if (invoices.length !== shared.length || invoices.some((inv) => inv.state !== "confirmed" || inv.version < 2)) {
        rejectEdit(
          "The shared invoice requires a completed audited redistribution, preserving its full face amount",
          "IC_CANCEL_SHARED_CHARGE"
        );
      }
    };
    applyInvoicesSharedInvState();
  } else if (input.sharedChargeDecision !== "none") {
    rejectEdit("No shared external invoice applies to this container", "IC_CANCEL_SHARED_CHARGE", 422);
  }

  const accountingBasis =
    data.originKind === "historical-po"
      ? await assertHistoricalReceiptAccountingTx(tx, data, input.postingDate)
      : ("git" as const);
  const destinationBasisAccountId =
    accountingBasis === "historical-periodic"
      ? data.historicalReceiptBasis?.accountId
      : data.policy.destinationGitAccountId;
  requireBasisAccount(destinationBasisAccountId);
  const amount = cents(data.imported.confirmedLandedCost ?? "0");
  requirePositiveCost(amount);
  // Return every confirmed PO allocation to exactly the original payment
  // row/pair. This changes NO bank or cash voucher.
  const events = await tx
    .select()
    .from(intercompanyPaymentAllocations)
    .where(eq(intercompanyPaymentAllocations.tradeId, fresh.id));
  const net = new Map<number, ReturnType<typeof cents>>();
  for (const entry of events) {
    net.set(entry.paymentId, (net.get(entry.paymentId) ?? new MoneyDecimal(0)).plus(entry.amount));
  }
  await tx.execute(sql`SELECT set_config('erp.ic_phase5_cancel', ${String(fresh.id)}, true)`);
  let totalReleased = new MoneyDecimal(0);
  for (const [paymentId, money] of [...net].sort((a, b) => a[0] - b[0])) {
    validatePaymentAllocation(money);
    if (money.isZero()) continue;
    await tx.insert(intercompanyPaymentAllocations).values({
      paymentId,
      tradeId: fresh.id,
      amount: money.negated().toFixed(2),
      allocationKind: "cancel_release",
      requestKey: "ic-cancel-credit:" + fresh.id + ":" + paymentId,
      createdBy: actor.actorUserId,
      reason: "Canceled unreceived sale: return credit to ORIGINAL paired actual payment",
    });
    totalReleased = totalReleased.plus(money);
  }
  return { done: false as const, fresh, data, amount, totalReleased, accountingBasis, destinationBasisAccountId };
}

function rejectSharedCharges(
  shared: { id: number; invoiceId: number; tradeId: number; amount: string; containerChargeId: number | null }[]
) {
  if (shared.some((row) => cents(row.amount).gt(0))) {
    rejectEdit(
      "Confirmed external shared charges must first be explicitly redistributed by a Shared Charge Editor",
      "IC_CANCEL_SHARED_CHARGE"
    );
  }
}

function rejectReceivedStock(received: { id: number }) {
  if (received)
    rejectEdit(
      "ERP stock has already been received. Cancellation requires a separately approved inventory/COGS correction",
      "IC_CANCEL_RECEIVED"
    );
}

function validateTradeVersion(fresh: { state: string; version: number }, input: CancelIntercompanyTradeInput) {
  if (fresh.state !== "active" || fresh.version !== input.expectedVersion) {
    rejectEdit("Trade changed or is no longer active; refresh before cancellation", "IC_CANCEL_STALE");
  }
}

function validatePaymentAllocation(money: import("decimal.js").default) {
  if (money.lt(0)) rejectEdit("Original payment allocation has a negative balance", "IC_CANCEL_CREDIT");
}

function requireBasisAccount(
  destinationBasisAccountId: number | null | undefined
): asserts destinationBasisAccountId is number {
  if (!destinationBasisAccountId) rejectEdit("Destination accounting basis missing");
}

function requirePositiveCost(amount: import("decimal.js").default) {
  if (!amount.gt(0)) rejectEdit("Original landed cost is not verified");
}
