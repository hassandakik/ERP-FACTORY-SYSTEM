import { expect } from "vitest";
import { eq } from "drizzle-orm";
import { intercompanyPaymentAllocations, intercompanyTradeCancellations, poLineItems } from "@shared/schema";
import { collectCutoverCompanyControls } from "../../../server/services/intercompany/payment-core/collectCutoverCompanyControls";
import { loadTradeTx } from "../../../server/services/intercompany/tradeSyncLoadTradeTx";
import { rehearseHistoricalCancellationTx } from "../../../server/services/intercompany/cancel";
import { rehearseHistoricalLinkedTradeEditTx } from "../../../server/services/intercompany/historical-linked-trade-edit/historicalLinkedTradeEdit";
import { rehearseHistoricalMirroredPaymentTx } from "../../../server/services/intercompany/confirmMirroredPayment";
import { rehearseHistoricalPaymentReversalTx } from "../../../server/services/intercompany/paymentSync";
import { assertOriginalVoucherEvidence } from "../../../server/services/intercompany/payment-core/assertOriginalVoucherEvidence";
import { assertTransactionCompanyScope } from "../../../server/services/security/transactionCompanyScope";
import type { RehearsalContext, RehearsalState } from "./context";

/** New mirrored payment and its reversal leave the converted balances unchanged. */
export async function rehearsePaymentReverse(ctx: RehearsalContext, state: RehearsalState) {
  const { tx, w, erp, properties, cash, sourceCash, trade, result, baseline, ids } = ctx;
  const { verifiedTrade } = state;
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
  return;
}

/** Supplier quantity/price increase then decrease, preserving the original basis. */
export async function rehearseAdjustReceive(ctx: RehearsalContext, state: RehearsalState): Promise<RehearsalState> {
  const { tx, w, erp, properties, goods, purchaseAccount, freightAccount, trade, link, result, baseline, ids } = ctx;
  let { verifiedTrade } = state;
  const actor = w.identity(erp, "Developer");
  const first = {
    tradeId: trade.tradeId,
    expectedVersion: verifiedTrade.version,
    requestKey: w.tag + "-goods-increase",
    postingDate: "2026-06-10",
    reason: "New supplier quantity and price correction",
    supplierAdjustmentReference: w.tag + "-debit-note",
    documentEvidence: "New supplier invoice correction confirmed in rehearsal",
    confirmedNewSupplierAdjustment: true as const,
    lines: [{ lineLinkId: link.id, quantity: "2", rate: ((goods + 20) / 2).toFixed(2), itemName: "Bales" }],
  };
  const increased = await rehearseHistoricalLinkedTradeEditTx(tx, first, actor, verifiedTrade);
  expect(increased).toMatchObject({ landedCost: "120.00", replayed: false });
  expect(await rehearseHistoricalLinkedTradeEditTx(tx, first, actor, verifiedTrade)).toMatchObject({
    revisionId: increased.revisionId,
    replayed: true,
  });
  await expect(
    rehearseHistoricalLinkedTradeEditTx(
      tx,
      { ...first, documentEvidence: "Different original evidence" },
      actor,
      verifiedTrade
    )
  ).rejects.toThrow();
  verifiedTrade = (await loadTradeTx(tx, trade.tradeId, false)).trade;
  const second = {
    ...first,
    expectedVersion: verifiedTrade.version,
    requestKey: w.tag + "-goods-decrease",
    postingDate: "2026-06-11",
    supplierAdjustmentReference: w.tag + "-credit-note",
    documentEvidence: "New supplier credit note separately confirmed",
    lines: [{ ...first.lines[0], rate: ((goods + 10) / 2).toFixed(2) }],
  };
  expect(await rehearseHistoricalLinkedTradeEditTx(tx, second, actor, verifiedTrade)).toMatchObject({
    landedCost: "110.00",
    replayed: false,
  });
  verifiedTrade = (await loadTradeTx(tx, trade.tradeId, false)).trade;
  const expectedCost = "110.00";
  const expectedQty = 2;
  await assertTransactionCompanyScope(tx, erp);
  const revised = await collectCutoverCompanyControls(tx, erp, "2026-06-20");
  expect(revised.ledger.find((l) => l.kind === "ledger" && l.id === purchaseAccount)?.historicalBaseClosing).toBe(
    expectedCost
  );
  if (freightAccount !== null)
    expect(revised.ledger.find((l) => l.kind === "ledger" && l.id === freightAccount)?.historicalBaseClosing).toBe(
      "-20.00"
    );
  await assertTransactionCompanyScope(tx, properties);
  const parent = await collectCutoverCompanyControls(tx, properties, "2026-06-20");
  expect(
    parent.ledger.find((l) => l.kind === "supplier" && l.id === result.supplierResults.results[0].targetSupplierId)
      ?.historicalBaseClosing
  ).toBe(freightAccount === null ? "-40.00" : "-20.00");
  await assertOriginalVoucherEvidence(tx, baseline, ids);
  return { ...state, verifiedTrade, expectedCost, expectedQty };
}

/** Charge revisions mirrored on both POs without migrating original parent freight. */
export async function rehearseChargeReceive(ctx: RehearsalContext, state: RehearsalState): Promise<RehearsalState> {
  const { tx, w, erp, properties, goods, freight, freightAccount, trade, link, baseline, ids } = ctx;
  let { verifiedTrade } = state;
  const charges = {
    freight: freight.toFixed(2),
    surcharge: "10.00",
    fumigation: "2.00",
    documentCharges: "5.00",
    discount: "3.00",
    otherCharges: "6.00",
  };
  const first = {
    tradeId: trade.tradeId,
    expectedVersion: verifiedTrade.version,
    requestKey: w.tag + "-charges-increase",
    postingDate: "2026-06-10",
    reason: "Verified revised charges",
    supplierAdjustmentReference: w.tag + "-charges-debit",
    documentEvidence: "Verified new invoice charges",
    confirmedNewSupplierAdjustment: true as const,
    lines: [{ lineLinkId: link.id, quantity: "1", rate: goods.toFixed(2), itemName: "Bales" }],
    charges,
  };
  if (freightAccount !== null)
    await expect(
      tx.transaction((nested) =>
        rehearseHistoricalLinkedTradeEditTx(
          nested,
          { ...first, charges: { ...charges, freight: "21.00" } },
          w.identity(erp, "Developer"),
          verifiedTrade
        )
      )
    ).rejects.toThrow(/migrate original parent freight/i);
  const edited = await rehearseHistoricalLinkedTradeEditTx(tx, first, w.identity(erp, "Developer"), verifiedTrade);
  expect(edited).toMatchObject({ landedCost: "120.00", replayed: false });
  expect(
    await rehearseHistoricalLinkedTradeEditTx(tx, first, w.identity(erp, "Developer"), verifiedTrade)
  ).toMatchObject({ revisionId: edited.revisionId, replayed: true });
  verifiedTrade = (await loadTradeTx(tx, trade.tradeId, false)).trade;
  const second = {
    ...first,
    expectedVersion: verifiedTrade.version,
    requestKey: w.tag + "-charges-decrease",
    postingDate: "2026-06-11",
    supplierAdjustmentReference: w.tag + "-charges-credit",
    charges: { ...charges, surcharge: "0.00" },
  };
  expect(
    await rehearseHistoricalLinkedTradeEditTx(tx, second, w.identity(properties, "Developer"), verifiedTrade)
  ).toMatchObject({ landedCost: "110.00", replayed: false });
  const latest = await loadTradeTx(tx, trade.tradeId, false);
  verifiedTrade = latest.trade;
  const expectedCost = "110.00";
  const expectedQty = 1;
  for (const po of [latest.source[0].po, latest.destination.po]) {
    expect(po.freight).toBe(freight.toFixed(2));
    expect(po.surcharge).toBe("0.00");
    expect(po.fumigation).toBe("2.00");
    expect(po.documentCharges).toBe("5.00");
    expect(po.discount).toBe("3.00");
    expect(po.otherCharges).toBe("6.00");
  }
  await assertOriginalVoucherEvidence(tx, baseline, ids);
  return { ...state, verifiedTrade, expectedCost, expectedQty };
}

/** Freight payer, freight amount and article identity corrections. */
export async function rehearseIdentityReceive(ctx: RehearsalContext, state: RehearsalState): Promise<RehearsalState> {
  const { tx, w, erp, properties, goods, sourceCash, lineId, trade, link, result, baseline, ids } = ctx;
  let { verifiedTrade } = state;
  const charges = {
    freight: "20.00",
    surcharge: "0.00",
    fumigation: "0.00",
    documentCharges: "0.00",
    discount: "0.00",
    otherCharges: "0.00",
  };
  const base = {
    tradeId: trade.tradeId,
    postingDate: "2026-06-10",
    reason: "Reviewed historical correction",
    documentEvidence: "Verified supplier correction and full unpaid freight document",
    confirmedNewSupplierAdjustment: true as const,
    lines: [{ lineLinkId: link.id, quantity: "1", rate: goods.toFixed(2), itemName: "Bales" }],
    charges,
  };
  const edit = async (
    suffix: string,
    companyId: number,
    patch: Partial<Parameters<typeof rehearseHistoricalLinkedTradeEditTx>[1]>
  ) => {
    const input = {
      ...base,
      ...patch,
      expectedVersion: verifiedTrade.version,
      requestKey: w.tag + "-identity-" + suffix,
      supplierAdjustmentReference: w.tag + "-doc-" + suffix,
    };
    const result = await rehearseHistoricalLinkedTradeEditTx(
      tx,
      input,
      w.identity(companyId, "Developer"),
      verifiedTrade
    );
    expect(
      await rehearseHistoricalLinkedTradeEditTx(tx, input, w.identity(companyId, "Developer"), verifiedTrade)
    ).toMatchObject({ revisionId: result.revisionId, replayed: true });
    verifiedTrade = (await loadTradeTx(tx, trade.tradeId, false)).trade;
    return result;
  };
  const creditor = await w.ledger(properties, "OTW-NEW-FREIGHT", "Liability");
  const creditor2 = await w.ledger(properties, "OTW-NEW-FREIGHT-2", "Liability");
  expect(await edit("initial-freight", erp, {})).toMatchObject({ landedCost: "120.00" });
  const invalid = {
    ...base,
    expectedVersion: verifiedTrade.version,
    requestKey: w.tag + "-invalid-creditor",
    supplierAdjustmentReference: w.tag + "-invalid-doc",
    freightPayerChange: {
      creditor: { payer: "parent" as const, accountId: sourceCash },
      confirmedUnpaidFreight: true as const,
    },
  };
  await expect(
    tx.transaction((nested) =>
      rehearseHistoricalLinkedTradeEditTx(nested, invalid, w.identity(properties, "Developer"), verifiedTrade)
    )
  ).rejects.toThrow(/eligible Properties freight liability/i);
  expect(
    await edit("supplier-to-agent", erp, {
      freightPayerChange: {
        creditor: { payer: "parent", accountId: creditor },
        confirmedUnpaidFreight: true,
      },
    })
  ).toMatchObject({ landedCost: "120.00" });
  const balance = async (kind: string, id: number) => {
    await assertTransactionCompanyScope(tx, properties);
    const controls = await collectCutoverCompanyControls(tx, properties, "2026-06-20");
    return controls.ledger.find((l) => l.kind === kind && l.id === id)?.historicalBaseClosing ?? "0.00";
  };
  const targetSupplierId = result.supplierResults.results[0].targetSupplierId;
  expect(await balance("ledger", creditor)).toBe("-20.00");
  expect(await balance("supplier", targetSupplierId)).toBe("-30.00");
  expect(
    await edit("agent-to-agent", properties, {
      freightPayerChange: {
        creditor: { payer: "parent", accountId: creditor2 },
        confirmedUnpaidFreight: true,
      },
    })
  ).toMatchObject({ landedCost: "120.00" });
  expect(await balance("ledger", creditor)).toBe("0.00");
  expect(await balance("ledger", creditor2)).toBe("-20.00");
  const moreFreight = { ...charges, freight: "25.00" };
  expect(await edit("increase", erp, { charges: moreFreight })).toMatchObject({ landedCost: "125.00" });
  expect(await balance("ledger", creditor2)).toBe("-25.00");
  expect(await balance("supplier", targetSupplierId)).toBe("-30.00");
  expect(
    await edit("return-supplier", properties, {
      charges: moreFreight,
      freightPayerChange: { creditor: { payer: "supplier", accountId: null }, confirmedUnpaidFreight: true },
    })
  ).toMatchObject({ landedCost: "125.00" });
  expect(await balance("ledger", creditor2)).toBe("0.00");
  expect(await balance("supplier", targetSupplierId)).toBe("-55.00");
  const current = await loadTradeTx(tx, trade.tradeId, false);
  const sourceStock = current.source[0].lines[0].stockItemId;
  await assertTransactionCompanyScope(tx, erp);
  const nextErpStock = await w.one(
    "INSERT INTO stock_items(company_id,code,name,uom) SELECT $1,$2,'Corrected Bales',uom FROM stock_items WHERE id=$3 RETURNING id",
    [erp, w.tag + "-CORRECTED", w.stockItemId]
  );
  await assertTransactionCompanyScope(tx, properties);
  const nextSourceStock = await w.one(
    "INSERT INTO stock_items(company_id,code,name,uom) SELECT $1,$2,'Corrected Bales',uom FROM stock_items WHERE id=$3 RETURNING id",
    [properties, w.tag + "-CORRECTED", sourceStock]
  );
  await expect(
    tx.transaction((nested) =>
      nested
        .update(poLineItems)
        .set({ stockItemId: nextSourceStock, itemName: "Corrected Bales" })
        .where(eq(poLineItems.id, link.sourceLineId))
    )
  ).rejects.toMatchObject({
    cause: expect.objectContaining({ message: expect.stringContaining("synchronized editing workflow") }),
  });
  const originalLink = {
    ...base.lines[0],
    itemName: "Corrected Bales",
    replacementStockItemId: nextErpStock,
  };
  expect(await edit("article", erp, { charges: moreFreight, lines: [originalLink] })).toMatchObject({
    landedCost: "125.00",
  });
  const corrected = await loadTradeTx(tx, trade.tradeId, false);
  expect(corrected.source[0].lines[0]).toMatchObject({
    id: link.sourceLineId,
    stockItemId: nextSourceStock,
    itemName: "Corrected Bales",
  });
  expect(corrected.destination.lines[0]).toMatchObject({
    id: lineId,
    stockItemId: nextErpStock,
    itemName: "Corrected Bales",
  });
  expect(await balance("supplier", targetSupplierId)).toBe("-55.00");
  await w.q("SET CONSTRAINTS properties_historical_identity_revision_chain IMMEDIATE");
  await w.q("SET CONSTRAINTS properties_historical_identity_revision_chain DEFERRED");
  const expectedCost = "125.00";
  const expectedStockItemId = nextErpStock;
  await assertOriginalVoucherEvidence(tx, baseline, ids);
  return { ...state, verifiedTrade, expectedCost, expectedStockItemId };
}

/** Cancels only the new internal resale and keeps historical balances. */
export async function rehearseCancel(ctx: RehearsalContext, state: RehearsalState) {
  const { tx, w, erp, properties, cash, purchaseAccount, freightAccount, trade, result, baseline, ids } = ctx;
  const { verifiedTrade } = state;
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
  return;
}
