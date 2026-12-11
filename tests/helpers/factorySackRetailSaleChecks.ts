import { expect } from "vitest";
import { db } from "../../server/db";
import { changeSackContents } from "../../server/services/retail/change-sack-contents/changeSackContents";
import { offloadSubmittedSacks, readOffloadSource } from "../../server/services/retail/offloadSubmittedSack";
import { previewSackSubmission } from "../../server/services/retail/planSackSubmission";
import { readPendingSackControl } from "../../server/services/retail/readPendingSackControl";
import { readSackProfitability } from "../../server/services/retail/read-sack-profitability/readSackProfitability";
import { submitPendingSack } from "../../server/services/retail/submitPendingSack";
import type { FactoryWorld } from "./rolledBackFactoryApp";

export async function checkFactorySackRetailSale(
  w: FactoryWorld,
  companyId: number,
  sackId: number,
  receivingId: number,
  shopId: number,
  version: number
) {
  const actor = { userId: w.userId, username: w.username };
  await expect(readPendingSackControl(db, companyId)).resolves.toMatchObject({
    pendingSacks: 1,
    expected: "200.00",
    ledger: "200.00",
    reconciled: true,
  });
  const item = (name: string, quantity: number) => ({
    name,
    quantity,
    category: "Clothing",
    brand: "Other / No Brand",
    size: "One Size",
    color: "Default",
    sellingPrice: 5,
    sku: "",
    barcode: "",
    imageUrls: [],
  });
  await changeSackContents(companyId, sackId, w.userId, {
    kind: "append",
    source: "excel",
    expectedVersion: version,
    requestId: w.tag + "-acceptance-contents",
    fileDigest: "a".repeat(64),
    lines: [item("Shirt", 150), item("Trouser", 50)],
  });
  const plan = await previewSackSubmission(companyId, sackId);
  expect(plan).toMatchObject({ quantity: 200, averageCost: "1.000000", ledgerValue: "200.00" });
  const saved = await submitPendingSack(companyId, sackId, plan.version, actor, plan.fingerprint);
  const source = readOffloadSource(sackId, saved);
  expect(source.batches.map((batch) => batch.quantity)).toEqual([150, 50]);
  await expect(readPendingSackControl(db, companyId)).resolves.toMatchObject({
    pendingSacks: 0,
    expected: "0.00",
    ledger: "0.00",
    reconciled: true,
  });

  const shirt = source.batches[0].variantId;
  const partial = {
    companyId,
    toLocationId: shopId,
    idempotencyKey: w.tag + "-acceptance-80",
    sacks: [{ sackId, expectedVersion: source.version, mode: "partial", lines: [{ variantId: shirt, quantity: 80 }] }],
  };
  const first = await offloadSubmittedSacks(companyId, partial, actor);
  expect(first.movedQuantity).toBe(80);
  await expect(offloadSubmittedSacks(companyId, partial, actor)).resolves.toMatchObject({
    operationId: first.operationId,
    replayed: true,
  });
  const rest = {
    companyId,
    toLocationId: shopId,
    idempotencyKey: w.tag + "-acceptance-120",
    sacks: [{ sackId, expectedVersion: first.sacks[0].version, mode: "all" }],
  };
  const second = await offloadSubmittedSacks(companyId, rest, actor);
  expect(second.movedQuantity).toBe(120);
  await expect(offloadSubmittedSacks(companyId, rest, actor)).resolves.toMatchObject({
    operationId: second.operationId,
    replayed: true,
  });

  await w.q(
    "INSERT INTO user_locations(user_id,company_id,location_id) VALUES($1,$2,$3),($1,$2,$4) ON CONFLICT DO NOTHING",
    [w.userId, companyId, receivingId, shopId]
  );
  const selectCompany = (id: number) => w.agent.post("/api/auth/set-company").send({ companyId: id });
  expect((await selectCompany(companyId)).status).toBe(200);
  try {
    const sold = await w.agent.post("/api/pos/retail/sales").send({
      locationId: shopId,
      idempotencyKey: w.tag + "-acceptance-sale",
      items: [{ variantId: shirt, quantity: 120 }],
      payments: [{ method: "cash", amount: 600 }],
    });
    expect(sold.status, JSON.stringify(sold.body)).toBe(201);
    const sale = sold.body.sale;
    expect(sale.items[0].sackOrigin.sacks).toMatchObject([{ sackId, quantity: 120 }]);
    const profit = () => readSackProfitability(companyId, { sackId });
    expect((await profit()).summary).toMatchObject({
      originalQuantity: 200,
      salesRevenue: "600.00",
      costOfGoodsSold: "120.00",
      grossProfit: "480.00",
      remainingQuantity: 80,
      remainingCost: "80.00",
    });
    const refund = await w.agent.post(`/api/pos/retail/sales/${sale.id}/returns`).send({
      locationId: shopId,
      idempotencyKey: w.tag + "-acceptance-return",
      refundDestination: "original",
      items: [{ saleItemId: sale.items[0].id, quantity: 1, restock: true }],
    });
    expect(refund.status, JSON.stringify(refund.body)).toBe(201);
    expect(refund.body.costValue).toBe(1);
    expect((await profit()).summary).toMatchObject({
      salesRevenue: "595.00",
      costOfGoodsSold: "119.00",
      grossProfit: "476.00",
      remainingQuantity: 81,
      remainingCost: "81.00",
    });
  } finally {
    expect((await selectCompany(w.companyId)).status).toBe(200);
  }
}
