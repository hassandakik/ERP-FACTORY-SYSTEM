/**
 * Editing an optional stock transfer that carries draft charges, through the
 * access boundary and the real routes: a direct revision and a versioned save
 * both move the draft to its next revision without touching stock, and both
 * refuse a draft that changed since it was opened.
 */
import { describe, expect, it } from "vitest";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { line, revisionCount, transferQuantities } from "./helpers/stockTransferRevisionWorld";

const DAY = "2026-01-10";

async function chargedDraft(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const shop = await insert("locations", { company_id: w.companyId, code: `${w.tag}S`, name: "Shop" });
  const item = await insert("stock_items", {
    company_id: w.companyId,
    code: `${w.tag}A`,
    name: "Bale A",
    uom: "PCS",
    active: true,
  });
  await insert("inventory", {
    company_id: w.companyId,
    location_id: w.locationId,
    stock_item_id: item,
    quantity: 10,
    average_rate: 2,
    total_value: 20,
  });
  const voucherId = await insert("vouchers", {
    company_id: w.companyId,
    voucher_number: `${w.tag}V`,
    voucher_type: "Stock Transfer",
    voucher_date: DAY,
    total_amount: 8,
    optional: true,
  });
  const charge = {
    description: "Freight",
    debitAccountId: 1,
    creditAccountId: 2,
    amount: "7",
    amountUsd: "7",
    currency: "USD",
    fxRateToUsd: "1",
  };
  const transferId = await insert("stock_transfer_vouchers", {
    voucher_id: voucherId,
    source_location_id: w.locationId,
    destination_location_id: shop,
    workflow_origin: "stock_transfer_order",
    inventory_applied: false,
  });
  await insert("stock_transfer_items", {
    transfer_id: transferId,
    stock_item_id: item,
    source_location_id: w.locationId,
    quantity: 4,
    rate: 2,
    total_amount: 8,
  });
  await w.q(`UPDATE stock_transfer_vouchers SET charge_lifecycle = $2::jsonb WHERE id = $1`, [
    transferId,
    JSON.stringify({ status: "draft", revision: 1, charges: [charge] }),
  ]);
  const chargeState = async () => {
    const [row] = await w.q<{ status: string; revision: number }>(
      `SELECT charge_lifecycle->>'status' AS status, (charge_lifecycle->>'revision')::int AS revision
         FROM stock_transfer_vouchers WHERE id = $1`,
      [transferId]
    );
    return row;
  };
  const sourceStock = async () => {
    const [row] = await w.q<{ quantity: string }>(
      `SELECT quantity FROM inventory WHERE location_id = $1 AND stock_item_id = $2`,
      [w.locationId, item]
    );
    return Number(row.quantity);
  };
  const revise = (chargeRevision: number, newQuantity: number) =>
    w.agent.post(`/api/stock-transfers/${transferId}/draft-revisions`).send({
      voucherId,
      chargeRevision,
      destinationLocationId: shop,
      voucherDate: DAY,
      note: "Three bales only",
      items: [line(w, item, 4, newQuantity)],
    });
  return { shop, item, voucherId, transferId, chargeState, sourceStock, revise };
}

describe("editing a charged draft transfer", () => {
  it("applies a direct revision once, records it and leaves the stock alone", async () => {
    await withFactoryWorld(async (w) => {
      const d = await chargedDraft(w);
      const saved = await d.revise(1, 3);
      expect(saved.status, saved.text).toBe(201);
      expect(saved.body).toMatchObject({ success: true });
      expect(await transferQuantities(w, d.transferId)).toEqual([3]);
      expect(await d.chargeState()).toEqual({ status: "draft", revision: 2 });
      expect(await d.sourceStock()).toBe(10);
      const audits = await w.q<{ action: string }>(
        `SELECT action FROM audit_log WHERE table_name = 'stock_transfer_revisions' AND company_id = $1 ORDER BY id`,
        [w.companyId]
      );
      expect(audits.map((row) => row.action)).toEqual(["create", "approve"]);

      const stale = await d.revise(1, 2);
      expect(stale.status).toBe(409);
      expect(stale.body.code).toBe("STOCK_TRANSFER_REVISION_STALE");
      expect(await revisionCount(w, d.transferId)).toBe(1);
      expect(await transferQuantities(w, d.transferId)).toEqual([3]);
    });
  });

  it("refuses a direct revision from a POS user", async () => {
    await withFactoryWorld(async (w) => {
      const d = await chargedDraft(w);
      const pos = await w.agentFor("POS");
      const refused = await pos.post(`/api/stock-transfers/${d.transferId}/draft-revisions`).send({
        voucherId: d.voucherId,
        chargeRevision: 1,
        destinationLocationId: d.shop,
        voucherDate: DAY,
        items: [line(w, d.item, 4, 3)],
      });
      expect(refused.status).toBe(403);
      expect(await revisionCount(w, d.transferId)).toBe(0);
    });
  });

  it("refuses an unversioned save of the draft and changes nothing", async () => {
    await withFactoryWorld(async (w) => {
      const d = await chargedDraft(w);
      const refused = await w.agent.put(`/api/stock-transfers/${d.transferId}`).send({
        destinationLocationId: d.shop,
        items: [{ stockItemId: d.item, sourceLocationId: w.locationId, quantity: "3", rate: "2" }],
      });
      expect(refused.status).toBe(409);
      expect(refused.body.message).toBe("Use a versioned online edit for a charged transfer.");
      expect(await d.chargeState()).toEqual({ status: "draft", revision: 1 });
      expect(await transferQuantities(w, d.transferId)).toEqual([4]);
    });
  });
});
