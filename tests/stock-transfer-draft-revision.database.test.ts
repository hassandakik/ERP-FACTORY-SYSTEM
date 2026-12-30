/**
 * Revising a charged stock transfer order that is still a draft, sent through
 * the real route. Nothing is posted: only the draft's lines and charges move on.
 */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { changeStockTransferChargeLifecycleTx } from "../server/services/inventory/stock-transfer-charges/stockTransferChargeLifecycle";
import { getOrCreateInventoryControlAccount } from "../server/services/accounting/inventoryControlAccount";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DATE = "2026-06-15";

/** A draft of 4 bales with a freight charge, from a yard holding 10. */
async function chargedDraft(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const shop = await insert("locations", { company_id, code: "DRS", name: "Shop" });
  const item = await insert("stock_items", { company_id, code: "DRI", name: "Shirts", uom: "BL" });
  await insert("inventory", {
    company_id,
    location_id: w.locationId,
    stock_item_id: item,
    quantity: 10,
    average_rate: 5,
    total_value: 50,
  });
  const voucherId = await insert("vouchers", {
    company_id,
    voucher_number: "STO-DRAFT-1",
    voucher_type: "Stock Transfer",
    voucher_date: DATE,
    total_amount: 20,
    optional: true,
  });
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
    rate: 5,
    total_amount: 20,
  });
  const carrier = await insert("ledger_accounts", {
    company_id,
    code: "DRC",
    name: "Carrier",
    account_type: "Liability",
  });
  await db.transaction(async (tx) => {
    const control = await getOrCreateInventoryControlAccount(tx, company_id);
    await changeStockTransferChargeLifecycleTx(tx, {
      companyId: company_id,
      transferId,
      userId: w.userId,
      date: DATE,
      action: "attach",
      expectedRevision: 0,
      requestId: "attach",
      digest: "attach",
      keepDraft: true,
      expectedOrder: {
        voucherDate: DATE,
        destinationLocationId: shop,
        optional: true,
        lines: `${w.locationId}:${item}:4`,
      },
      charges: [
        {
          description: "Freight",
          debitAccountId: control.id,
          creditAccountId: carrier,
          amount: "7",
          currency: "USD",
          fxRateToUsd: "1",
        },
      ],
    });
  });
  const body = {
    voucherId,
    chargeRevision: 1,
    destinationLocationId: shop,
    voucherDate: DATE,
    note: "Two more bales",
    items: [
      {
        stockItemId: item,
        stockItemName: "Shirts",
        sourceLocationId: w.locationId,
        sourceLocationName: "Yard",
        originalQuantity: 4,
        newQuantity: 6,
        delta: 2,
      },
    ],
  };
  const state = async () => {
    const [row] = await w.q(
      `SELECT i.quantity::float8 AS lines, s.charge_lifecycle->>'status' AS charges, v.optional, s.inventory_applied AS applied,
              (SELECT sum(quantity)::float8 FROM inventory WHERE stock_item_id = $2 AND location_id = $3) AS yard,
              (SELECT count(*)::int FROM stock_transfer_revisions WHERE transfer_id = s.id) AS revisions
         FROM stock_transfer_vouchers s JOIN vouchers v ON v.id = s.voucher_id
         JOIN stock_transfer_items i ON i.transfer_id = s.id WHERE s.id = $1`,
      [transferId, item, w.locationId]
    );
    return row;
  };
  return { transferId, body, state, url: `/api/stock-transfers/${transferId}/draft-revisions` };
}

const UNTOUCHED = { lines: 4, charges: "draft", optional: true, applied: false, yard: 10, revisions: 0 };

describe("revising a charged draft transfer", () => {
  it("changes the draft's lines and posts nothing", () =>
    withFactoryWorld(async (w) => {
      const draft = await chargedDraft(w);
      expect(await draft.state()).toEqual(UNTOUCHED);
      const saved = await w.agent.post(draft.url).send(draft.body);
      expect(saved.status, saved.text).toBe(201);
      expect(saved.body).toMatchObject({ success: true, transferId: draft.transferId });
      expect(await draft.state()).toEqual({ ...UNTOUCHED, lines: 6, revisions: 1 });

      const repeated = await w.agent.post(draft.url).send(draft.body);
      expect(repeated.status, repeated.text).toBe(409);
      expect(repeated.body.code).toBe("STOCK_TRANSFER_REVISION_STALE");
    }));

  it("is refused while someone else's change waits for review", () =>
    withFactoryWorld(async (w) => {
      const draft = await chargedDraft(w);
      await rowInserter(w.one)("stock_transfer_revisions", {
        transfer_id: draft.transferId,
        revision_number: 1,
        status: "pending",
      });
      const refused = await w.agent.post(draft.url).send(draft.body);
      expect(refused.status, refused.text).toBe(409);
      expect(refused.body.code).toBe("STOCK_TRANSFER_REVISION_STATUS");
      expect(await draft.state()).toEqual({ ...UNTOUCHED, revisions: 1 });
    }));
});
