import { expect } from "vitest";
import { sql } from "drizzle-orm";
import { adjustInventory } from "../../../server/inventoryHelper";
import { holdLinkedReceiptTx } from "../../../server/services/intercompany/holdLinkedReceiptTx";
import { postStockMovementTx } from "../../../server/services/inventory/stockMovementIntegrityService";
import { createDatabaseStockMovementAdapter } from "../../../server/services/inventory/databaseStockMovementAdapter";
import type { RehearsalContext, RehearsalState } from "./context";

export async function rehearseHoldAfterConsumption(
  ctx: RehearsalContext,
  state: RehearsalState,
  receiptId: number,
  day: string
) {
  const { tx, w, erp, properties, locationId, trade } = ctx;
  const { expectedStockItemId, expectedQty } = state;
  await tx.execute(
    sql`SELECT set_config('app.authorized_company_ids',${[properties, erp].sort((a, b) => a - b).join(",")},true)`
  );
  // A later receipt changes the average used by a downstream issue.
  await adjustInventory(tx, locationId, expectedStockItemId, 1, erp, 200);
  const issue = await adjustInventory(tx, locationId, expectedStockItemId, -(Number(expectedQty) + 3), erp);
  await postStockMovementTx(
    tx,
    {
      companyId: erp,
      stockItemId: expectedStockItemId,
      kind: "adjustment",
      quantity: "1.000",
      unitCost: "200.000000",
      toLocationId: locationId,
      occurredAt: day + "T13:00:00Z",
      source: {
        sourceType: "test-hold-cost-change",
        sourceId: String(receiptId),
        idempotencyKey: "test-hold-cost-change:" + receiptId,
      },
      actor: { userId: w.userId, reason: "Exercise later receipt before hold" },
    },
    createDatabaseStockMovementAdapter()
  );
  await postStockMovementTx(
    tx,
    {
      companyId: erp,
      stockItemId: expectedStockItemId,
      kind: "adjustment",
      quantity: (Number(expectedQty) + 3).toFixed(3),
      unitCost: String(issue.averageRate),
      fromLocationId: locationId,
      occurredAt: day + "T14:00:00Z",
      allowNegativeStock: true,
      source: {
        sourceType: "test-hold-consumption",
        sourceId: String(receiptId),
        idempotencyKey: "test-hold-consumption:" + receiptId,
      },
      actor: { userId: w.userId, reason: "Exercise shortage before hold" },
    },
    createDatabaseStockMovementAdapter()
  );
  const snapshot = async () => ({
    inventory: await w.q(
      "SELECT quantity,total_value,average_rate FROM inventory WHERE company_id=$1 AND location_id=$2 AND stock_item_id=$3",
      [erp, locationId, expectedStockItemId]
    ),
    layers: await w.q(
      "SELECT id,qty,provisional_rate,source_voucher_type FROM inventory_negative_layers WHERE company_id=$1 AND location_id=$2 AND stock_item_id=$3 ORDER BY id",
      [erp, locationId, expectedStockItemId]
    ),
    charges: await w.q(
      "SELECT v.id,v.optional FROM vouchers v JOIN intercompany_receipt_local_charge_vouchers c ON c.voucher_id=v.id WHERE c.trade_id=$1 ORDER BY v.id",
      [trade.tradeId]
    ),
  });
  const before = await snapshot();
  expect(before.inventory).toEqual([expect.objectContaining({ quantity: "-2.000", total_value: "-320.00" })]);
  expect(before.layers).toHaveLength(1);
  const hold = {
    companyId: erp,
    receiptId,
    expectedPostingDate: day,
    businessDate: day,
    actor: { userId: w.userId, reason: "Verify exact temporary hold after later stock usage" },
  };
  await holdLinkedReceiptTx(tx, { ...hold, expectedVersion: 1, action: "suspend" });
  const suspended = await snapshot();
  expect(suspended.inventory).toEqual([expect.objectContaining({ quantity: "-3.000", total_value: "-440.00" })]);
  expect(suspended.layers).toHaveLength(2);
  expect(suspended.charges).toEqual(before.charges.map((row) => ({ ...row, optional: true })));
  await holdLinkedReceiptTx(tx, { ...hold, expectedVersion: 2, action: "restore" });
  expect(await snapshot()).toEqual(before);
  await tx.execute(sql`SET CONSTRAINTS ALL IMMEDIATE`);
}
