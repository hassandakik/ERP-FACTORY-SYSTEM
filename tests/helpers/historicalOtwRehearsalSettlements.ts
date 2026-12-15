import { expect } from "vitest";
import { eq } from "drizzle-orm";
import { intercompanyPaymentAllocations, intercompanyTradeCancellations } from "@shared/schema";
import { collectCutoverCompanyControls } from "../../server/services/intercompany/payment-core/collectCutoverCompanyControls";
import { rehearseHistoricalCancellationTx } from "../../server/services/intercompany/cancel";
import { rehearseHistoricalMirroredPaymentTx } from "../../server/services/intercompany/confirmMirroredPayment";
import { rehearseHistoricalPaymentReversalTx } from "../../server/services/intercompany/paymentSync";
import { assertOriginalVoucherEvidence } from "../../server/services/intercompany/payment-core/assertOriginalVoucherEvidence";
import { assertTransactionCompanyScope } from "../../server/services/security/transactionCompanyScope";
import type { DbTransaction } from "../../server/db";
import type { HistoricalOtwContext, HistoricalOtwState } from "./historicalOtwRehearsalSetup";

export async function rehearseHistoricalPaymentReversal(
  tx: DbTransaction,
  c: HistoricalOtwContext,
  state: HistoricalOtwState
) {
  const { w, erp, properties, cash, sourceCash, ids, baseline, result, trade } = c;
  const verifiedTrade = state.verifiedTrade;
  const actor = w.identity(erp, "Developer");
  const paymentInput = {
    relationshipId: w.relationshipId,
    requestKey: w.tag + "-new-cash",
    paymentDate: "2026-06-10",
    currency: "USD" as const,
    transactionAmount: "40.00",
    historicalRate: "1",
    sourceReceiptAccount: { type: "cash" as const, id: sourceCash },
    destinationPaymentAccount: { type: "cash" as const, id: cash },
    transferReference: w.tag + "-actual",
    confirmationEvidence: "Both new cash movements verified for disposable test",
    reason: "New linked resale payment",
    confirmedSourceReceipt: true,
    confirmedDestinationPayment: true,
    allocations: [{ tradeId: trade.tradeId, expectedVersion: verifiedTrade.version, amount: "40.00" }],
  };
  const paid = await rehearseHistoricalMirroredPaymentTx(tx, paymentInput, actor);
  expect(paid).toMatchObject({ usdAmount: "40.00", unallocatedCredit: "0.00", replayed: false });
  expect(await rehearseHistoricalMirroredPaymentTx(tx, paymentInput, actor)).toMatchObject({
    paymentId: paid.paymentId,
    replayed: true,
  });
  const reverseInput = {
    paymentId: paid.paymentId,
    requestKey: w.tag + "-cash-reverse",
    reversalDate: "2026-06-11",
    reason: "Both new cash movements reversed",
    confirmedSourceReversal: true,
    confirmedDestinationReversal: true,
  };
  await expect(
    rehearseHistoricalPaymentReversalTx(tx, { ...reverseInput, reversalDate: "2026-06-09" }, actor)
  ).rejects.toThrow();
  const reversed = await rehearseHistoricalPaymentReversalTx(tx, reverseInput, actor);
  expect(reversed).toMatchObject({ paymentId: paid.paymentId, reversed: true, replayed: false });
  expect(await rehearseHistoricalPaymentReversalTx(tx, reverseInput, actor)).toMatchObject({
    paymentId: paid.paymentId,
    replayed: true,
  });
  await expect(
    rehearseHistoricalPaymentReversalTx(tx, { ...reverseInput, reason: "Changed proof" }, actor)
  ).rejects.toThrow();
  const events = await tx
    .select()
    .from(intercompanyPaymentAllocations)
    .where(eq(intercompanyPaymentAllocations.paymentId, paid.paymentId));
  expect(events.map((e) => e.allocationKind).sort()).toEqual(["manual", "reversal_release"]);
  expect(events.reduce((sum, e) => sum + Number(e.amount), 0)).toBe(0);
  await assertTransactionCompanyScope(tx, erp);
  const final = await collectCutoverCompanyControls(tx, erp, "2026-06-20");
  expect(final.ledger.find((l) => l.kind === "ledger" && l.id === cash)?.historicalBaseClosing).toBe("-70.00");
  expect(final.ledger.find((l) => l.kind === "supplier" && l.id === w.partnerSupplierId)?.historicalBaseClosing).toBe(
    "-100.00"
  );
  await assertTransactionCompanyScope(tx, properties);
  const parent = await collectCutoverCompanyControls(tx, properties, "2026-06-20");
  expect(parent.ledger.find((l) => l.kind === "ledger" && l.id === sourceCash)?.historicalBaseClosing ?? "0.00").toBe(
    "0.00"
  );
  expect(
    parent.ledger.find((l) => l.kind === "supplier" && l.id === result.supplierResults.results[0].targetSupplierId)
      ?.historicalBaseClosing
  ).toBe("-30.00");
  await assertOriginalVoucherEvidence(tx, baseline, ids);
}

export async function rehearseHistoricalOtwCancellation(
  tx: DbTransaction,
  c: HistoricalOtwContext,
  state: HistoricalOtwState
) {
  const { w, erp, properties, cash, purchaseAccount, freightAccount, ids, baseline, result, trade } = c;
  const verifiedTrade = state.verifiedTrade;
  const cancellationInput = {
    tradeId: trade.tradeId,
    expectedVersion: verifiedTrade.version,
    requestKey: w.tag + "-cancel",
    postingDate: "2026-06-20",
    reason: "Cancel only the new internal resale",
    cancellationEvidence: "Verified goods not received; preserve historical supplier invoice and migration balances",
    sharedChargeDecision: "none" as const,
    confirmGoodsNotReceived: true,
    confirmNoRealCashReversal: true,
  };
  const actor = w.identity(erp, "Developer");
  const canceled = await rehearseHistoricalCancellationTx(tx, cancellationInput, actor, verifiedTrade);
  expect(canceled).toMatchObject({
    tradeId: trade.tradeId,
    canceled: true,
    replayed: false,
    releasedCredit: "0.00",
  });
  await assertTransactionCompanyScope(tx, erp);
  const [record] = await tx
    .select()
    .from(intercompanyTradeCancellations)
    .where(eq(intercompanyTradeCancellations.tradeId, trade.tradeId));
  expect(record.landedCost).toBe("100.00");
  const final = await collectCutoverCompanyControls(tx, erp, "2026-06-20");
  const balance = (kind: string, id: number) =>
    final.ledger.find((l) => l.kind === kind && l.id === id)?.historicalBaseClosing ?? "0.00";
  expect(balance("ledger", purchaseAccount)).toBe("0.00");
  expect(balance("supplier", w.partnerSupplierId)).toBe("0.00");
  expect(balance("ledger", cash)).toBe("-70.00");
  if (freightAccount !== null) expect(balance("ledger", freightAccount)).toBe("-20.00");
  const source = await collectCutoverCompanyControls(tx, properties, "2026-06-20");
  expect(
    source.ledger.find((l) => l.kind === "supplier" && l.id === result.supplierResults.results[0].targetSupplierId)
      ?.historicalBaseClosing
  ).toBe(freightAccount === null ? "-30.00" : "-10.00");
  expect(
    source.ledger.find((l) => l.kind === "ledger" && l.id === w.accounts.sourceReceivableAccountId)
      ?.historicalBaseClosing ?? "0.00"
  ).toBe("0.00");
  expect(await rehearseHistoricalCancellationTx(tx, cancellationInput, actor, verifiedTrade)).toMatchObject({
    cancellationId: record.id,
    replayed: true,
  });
  await expect(
    rehearseHistoricalCancellationTx(
      tx,
      { ...cancellationInput, reason: "Changed cancel evidence" },
      actor,
      verifiedTrade
    )
  ).rejects.toThrow();
  await assertOriginalVoucherEvidence(tx, baseline, ids);
}
