import { expect } from "vitest";
import { eq } from "drizzle-orm";
import { poLineItems } from "@shared/schema";
import { collectCutoverCompanyControls } from "../../server/services/intercompany/payment-core/collectCutoverCompanyControls";
import { loadTradeTx } from "../../server/services/intercompany/tradeSyncLoadTradeTx";
import { rehearseHistoricalLinkedTradeEditTx } from "../../server/services/intercompany/historical-linked-trade-edit/historicalLinkedTradeEdit";
import { assertOriginalVoucherEvidence } from "../../server/services/intercompany/payment-core/assertOriginalVoucherEvidence";
import { assertTransactionCompanyScope } from "../../server/services/security/transactionCompanyScope";
import type { DbTransaction } from "../../server/db";
import type { HistoricalOtwContext, HistoricalOtwState } from "./historicalOtwRehearsalSetup";

export async function rehearseHistoricalGoodsAdjustment(
  tx: DbTransaction,
  c: HistoricalOtwContext,
  state: HistoricalOtwState
) {
  const { w, erp, properties, purchaseAccount, freightAccount, goods, ids, baseline, result, trade, link } = c;
  let verifiedTrade = state.verifiedTrade;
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

export async function rehearseHistoricalChargeEdit(
  tx: DbTransaction,
  c: HistoricalOtwContext,
  state: HistoricalOtwState
) {
  const { w, erp, properties, freightAccount, goods, freight, ids, baseline, trade, link } = c;
  let verifiedTrade = state.verifiedTrade;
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

export async function rehearseHistoricalIdentityEdit(
  tx: DbTransaction,
  c: HistoricalOtwContext,
  state: HistoricalOtwState
) {
  const { w, erp, properties, sourceCash, goods, lineId, ids, baseline, result, trade, link } = c;
  let verifiedTrade = state.verifiedTrade;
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
