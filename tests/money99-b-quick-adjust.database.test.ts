/** The reviewed plan of a quick stock adjustment, and what the adjustment then writes. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { utcToday } from "../server/lib/dateUtils";
import {
  applyQuickAdjustmentCoreTx,
  planQuickAdjustmentCoreTx,
  QuickAdjustmentInvariantError,
  type QuickAdjustmentPlanInput,
} from "../server/services/inventory/inventoryQuickAdjustCore";
import { startPerpetualInventory } from "./helpers/characterizationStock";
import { failStatements, stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function adjustWorld(w: FactoryWorld) {
  const s = await stockRows(w);
  const item = await s.item("Shirts");
  await s.hold(w.locationId, item, "10", "2", "20");
  const plan = (over: Partial<QuickAdjustmentPlanInput> = {}, lock = false) =>
    db.transaction((tx) =>
      planQuickAdjustmentCoreTx(
        tx,
        {
          companyId: w.companyId,
          stockItemId: item,
          locationId: w.locationId,
          direction: "add",
          quantity: "5",
          businessDate: utcToday(),
          ...over,
        },
        { lock }
      )
    );
  return { ...s, shirts: item, plan };
}

const blocked = (code: string) => ({ status: "blocked", code });

describe("planning a quick stock adjustment", () => {
  it("refuses another day, a quantity that is not positive, and places or items of no company", async () => {
    await withFactoryWorld(
      async (w) => {
        const s = await adjustWorld(w);
        expect(await s.plan({ businessDate: "2020-01-01" })).toEqual(blocked("invalid_period"));
        expect(await s.plan({ businessDate: "today" })).toEqual(blocked("invalid_period"));
        expect(await s.plan({ quantity: "-1" })).toEqual(blocked("invalid_item"));
        expect(await s.plan({ locationId: 2_147_481_900 })).toEqual(blocked("invalid_location"));
        expect(await s.plan({ stockItemId: 2_147_481_900 })).toEqual(blocked("invalid_item"));
        expect(await s.plan({ direction: "subtract", quantity: "10.001" })).toEqual(blocked("insufficient_stock"));
        await w.q("UPDATE companies SET company_type = 'supplier_partner' WHERE id = $1", [w.companyId]);
        expect(await s.plan()).toEqual(blocked("unsupported_workflow"));
      },
      { companyType: "erp" }
    );
  });

  it("needs perpetual inventory and an asset Inventory account when the value changes", async () => {
    await withFactoryWorld(
      async (w) => {
        const s = await adjustWorld(w);
        expect(await s.plan()).toEqual(blocked("unsupported_workflow"));
        const free = await s.item("Free sample");
        expect(await s.plan({ stockItemId: free })).toMatchObject({
          status: "ready",
          beforeQuantity: "0.000",
          afterQuantity: "5.000",
          valueDelta: "0.00",
          journal: null,
        });
        await startPerpetualInventory(w);
        await w.q("DELETE FROM ledger_accounts WHERE company_id = $1 AND code LIKE 'INVENTORY%'", [w.companyId]);
        expect(await s.plan()).toEqual(blocked("invalid_account"));
        const inventory = await s.account("INVENTORY", "Expense");
        await s.account("INVENTORY_ADJUSTMENT", "Expense");
        expect(await s.plan()).toEqual(blocked("invalid_account"));
        await w.q("UPDATE ledger_accounts SET account_type = 'Asset' WHERE id = $1", [inventory]);
        expect(await s.plan()).toMatchObject({ status: "ready" });
      },
      { companyType: "erp" }
    );
  });

  it.each([
    { direction: "add", quantity: "5", afterQuantity: "15.000", afterValue: "30.00", delta: "10.00", side: "debit" },
    {
      direction: "subtract",
      quantity: "4",
      afterQuantity: "6.000",
      afterValue: "12.00",
      delta: "-8.00",
      side: "credit",
    },
  ] as const)("the $direction plan is exactly what the adjustment writes to stock and ledger", async (c) => {
    await withFactoryWorld(
      async (w) => {
        const s = await adjustWorld(w);
        await startPerpetualInventory(w);
        await w.q("DELETE FROM ledger_accounts WHERE company_id = $1 AND code LIKE 'INVENTORY%'", [w.companyId]);
        const inventoryAccountId = await s.account("INVENTORY", "Asset");
        const adjustmentAccountId = await s.account("INVENTORY_ADJUSTMENT", "Expense");
        const amount = c.delta.replace("-", "");
        expect(await s.plan({ direction: c.direction, quantity: c.quantity }, true)).toMatchObject({
          status: "ready",
          location: { id: w.locationId, name: "Yard" },
          beforeQuantity: "10.000",
          beforeValue: "20.00",
          afterQuantity: c.afterQuantity,
          afterValue: c.afterValue,
          valueDelta: c.delta,
          journal: { inventoryAccountId, adjustmentAccountId, amount, inventorySide: c.side },
        });
        const reply = await w.agent
          .post("/api/inventory/quick-adjust")
          .send({ stockItemId: s.shirts, locationId: w.locationId, type: c.direction, quantity: Number(c.quantity) });
        expect(reply.status, reply.text).toBe(200);
        expect(await s.balance(w.locationId, s.shirts)).toEqual({
          quantity: Number(c.afterQuantity),
          value: Number(c.afterValue),
          rate: 2,
        });
        const [line] = await w.q(
          `SELECT debit_amount::float8 AS debit, credit_amount::float8 AS credit FROM voucher_entries WHERE ledger_account_id = $1`,
          [inventoryAccountId]
        );
        expect(line).toEqual({ debit: 0, credit: 0, [c.side]: Number(amount) });
      },
      { companyType: "erp" }
    );
  });
});

describe("saving a quick stock adjustment", () => {
  it("refuses a quantity below a thousandth and changes nothing", async () => {
    await withFactoryWorld(
      async (w) => {
        const s = await adjustWorld(w);
        const save = db.transaction((tx) =>
          applyQuickAdjustmentCoreTx(tx, {
            companyId: w.companyId,
            stockItem: { id: s.shirts, code: "S" },
            location: { id: w.locationId, name: "Yard" },
            direction: "add",
            quantity: "0.0004",
            actor: { userId: w.userId, username: w.username },
            operationId: "tiny",
            occurredAt: new Date().toISOString(),
            allowNegative: false,
          })
        );
        await expect(save).rejects.toMatchObject({ message: "Quantity must be at least 0.001 units." });
        expect(await s.balance(w.locationId, s.shirts)).toMatchObject({ quantity: 10, value: 20 });
      },
      { companyType: "erp" }
    );
  });

  it("refuses another company's location and keeps the balance when the database fails half-way", async () => {
    await withFactoryWorld(
      async (w) => {
        const s = await adjustWorld(w);
        const other = await s.insert("companies", { code: `${w.tag}O`, name: `${w.tag}O`, company_type: "erp" });
        const foreign = await s.insert("locations", { company_id: other, code: `${w.tag}F`, name: "Foreign" });
        const send = (locationId: number) =>
          w.agent
            .post("/api/inventory/quick-adjust")
            .send({ stockItemId: s.shirts, locationId, type: "add", quantity: 1 });
        expect((await send(foreign)).status).toBe(403);
        const recover = failStatements(w, /insert into "?canonical_stock_movements/i);
        const failed = await send(w.locationId);
        recover();
        expect(failed.status).toBe(500);
        expect(await s.balance(w.locationId, s.shirts)).toMatchObject({ quantity: 10, value: 20 });
      },
      { companyType: "erp" }
    );
  });

  it("a broken internal rule carries its machine code", () => {
    expect(new QuickAdjustmentInvariantError("QUICK_ADJUST_MOVEMENT_NOT_RECORDED")).toMatchObject({
      name: "QuickAdjustmentInvariantError",
      code: "QUICK_ADJUST_MOVEMENT_NOT_RECORDED",
      message: "QUICK_ADJUST_MOVEMENT_NOT_RECORDED",
    });
  });
});
