/**
 * The admin stock repairs keep every figure and now leave evidence.
 *
 * The expected balances were recorded from the direct writes the inventory
 * service replaced (same scenarios, old code). What the service adds is the
 * before and after of every repaired row in inventory_valuation_overrides.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { applyRebuiltInventory } from "../server/services/inventory/admin-stock-repair/applyRebuiltInventory";

let seq = 0;

const item = (w: FactoryWorld) =>
  w.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2::varchar, $2::text, 'PCS') RETURNING id`,
    [w.companyId, `${w.tag}-W${++seq}`]
  );

const stock = (w: FactoryWorld, stockItemId: number, [quantity, rate, value]: readonly string[]) =>
  w.one(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [w.companyId, w.locationId, stockItemId, quantity, rate, value]
  );

/** "quantity @ average rate = value", exactly as stored. */
async function balance(w: FactoryWorld, stockItemId: number) {
  const [row] = await w.q<{ balance: string }>(
    `SELECT quantity || ' @ ' || average_rate || ' = ' || total_value AS balance
       FROM inventory WHERE company_id = $1 AND location_id = $2 AND stock_item_id = $3`,
    [w.companyId, w.locationId, stockItemId]
  );
  return row?.balance ?? null;
}

const overrides = async (w: FactoryWorld) =>
  (
    await w.q<{ entry: string }>(
      `SELECT source_type || ': ' || trim_scale(before_quantity) || ' @ ' || trim_scale(before_average_rate)
              || ' = ' || trim_scale(before_total_value) || ' -> ' || trim_scale(after_quantity)
              || ' @ ' || trim_scale(after_average_rate) || ' = ' || trim_scale(after_total_value) AS entry
         FROM inventory_valuation_overrides WHERE company_id = $1 ORDER BY id`,
      [w.companyId]
    )
  ).map((row) => row.entry);

const saleVoucher = (w: FactoryWorld, locationId: number | null = w.locationId) =>
  w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, location_id)
     VALUES ($1, $2, 'Sales', '2026-05-01', 0, $3) RETURNING id`,
    [w.companyId, `${w.tag}-S${++seq}`, locationId]
  );

describe("the admin stock repairs", () => {
  it("resets negative stock no sale explains, once, and leaves the rest", () =>
    withFactoryWorld(async (w) => {
      const orphan = await item(w);
      const sold = await item(w);
      const held = await item(w);
      await stock(w, orphan, ["-4", "2.1234567", "-8.49"]);
      await stock(w, sold, ["-1", "3", "-3"]);
      await stock(w, held, ["5", "3", "15"]);
      await w.q(
        `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, selling_price, total_sales, cost_price, total_cost, profit) VALUES ($1, $2, 1, 5, 5, 3, 3, 2)`,
        [await saleVoucher(w), sold]
      );
      const fix = async () => {
        const res = await w.agent.post("/api/admin/fix-sales-inventory").send({});
        expect(res.status, res.text).toBe(200);
        return res.body;
      };
      const summary = await fix();
      expect(summary).toMatchObject({
        message: "Fixed 1 orphaned negative inventory records",
        salesVoucherCount: 1,
        negativeInventoryFound: 2,
        cleaned: [{ oldQuantity: "-4.000", action: "Reset to 0 (orphaned negative inventory)" }],
      });
      const balances = [await balance(w, orphan), await balance(w, sold), await balance(w, held)];
      expect(await fix()).toMatchObject({ cleaned: [], negativeInventoryFound: 1 });
      expect([await balance(w, orphan), await balance(w, sold), await balance(w, held)]).toEqual(balances);
      expect(balances).toMatchInlineSnapshot(`
        [
          "0.000 @ 2.1234567 = 0.00",
          "-1.000 @ 3.0000000 = -3.00",
          "5.000 @ 3.0000000 = 15.00",
        ]
      `);
      expect(await overrides(w)).toEqual(["fix-sales-inventory: -4 @ 2.123457 = -8.49 -> 0 @ 2.123457 = 0"]);
    }));

  it("clears impossible values, once, and records what each row held", () =>
    withFactoryWorld(async (w) => {
      const starts = [
        ["0", "3", "12"],
        ["4", "2", "-8"],
        ["4", "-2", "8.05"],
        ["-3", "2.5", "-7.5"],
        ["5", "2.1234567", "10.62"],
      ];
      const items: number[] = [];
      for (const start of starts) {
        const stockItemId = await item(w);
        items.push(stockItemId);
        await stock(w, stockItemId, start);
      }
      const repair = async () => (await w.agent.post("/api/admin/repair-inventory-values").send({})).body.corrected;
      expect(await repair()).toBe(4);
      expect(await repair()).toBe(0);
      const after = [];
      for (const stockItemId of items) after.push(await balance(w, stockItemId));
      expect(after).toMatchInlineSnapshot(`
        [
          "0.000 @ 0.0000000 = 0.00",
          "4.000 @ 0.0000000 = 0.00",
          "4.000 @ 0.0000000 = 8.05",
          "-3.000 @ 0.0000000 = 0.00",
          "5.000 @ 2.1234567 = 10.62",
        ]
      `);
      expect(await overrides(w)).toEqual([
        "repair-inventory-values: 0 @ 3 = 12 -> 0 @ 0 = 0",
        "repair-inventory-values: 4 @ 2 = -8 -> 4 @ 0 = 0",
        "repair-inventory-values: 4 @ -2 = 8.05 -> 4 @ 0 = 8.05",
        "repair-inventory-values: -3 @ 2.5 = -7.5 -> -3 @ 0 = 0",
      ]);
    }));

  it("leaves a balance whose rate the evidence cannot hold, says so, and repairs the others", () =>
    withFactoryWorld(async (w) => {
      const [tooLarge, first, second] = [await item(w), await item(w), await item(w)];
      await stock(w, tooLarge, ["1", "-1234567890123.5", "5"]);
      await stock(w, first, ["0", "3", "12"]);
      await stock(w, second, ["9", "9", "81"]);
      const res = await w.agent.post("/api/admin/repair-inventory-values").send({});
      expect(res.status, res.text).toBe(200);
      expect(res.body).toMatchObject({
        message: "Repaired 1 corrupted inventory rows",
        corrected: 1,
        rows: [{ stockItemId: first }],
        failed: [{ locationId: w.locationId, stockItemId: tooLarge, code: "INVENTORY_RATE_TOO_LARGE" }],
        failure: { code: "STOCK_REPAIR_INCOMPLETE", params: { count: 1 } },
      });
      const read = { averageRate: "-1234567890123.5000000", quantity: "1.000", totalValue: "5.00" };
      const toRebuild = { locationId: w.locationId, expectedQty: "3", expectedValue: "10" };
      const rebuilt = await applyRebuiltInventory(w.companyId, [
        { ...toRebuild, stockItemId: tooLarge, read },
        {
          ...toRebuild,
          stockItemId: second,
          read: { quantity: "9.000", averageRate: "9.0000000", totalValue: "81.00" },
        },
      ]);
      expect(rebuilt).toMatchObject({ applied: 1, failed: [{ stockItemId: tooLarge }] });
      expect([await balance(w, tooLarge), await balance(w, first), await balance(w, second)]).toEqual([
        "1.000 @ -1234567890123.5000000 = 5.00",
        "0.000 @ 0.0000000 = 0.00",
        "3.000 @ 3.3333330 = 10.00",
      ]);
      expect(await overrides(w)).toEqual([
        "repair-inventory-values: 0 @ 3 = 12 -> 0 @ 0 = 0",
        "rebuild-inventory: 9 @ 9 = 81 -> 3 @ 3.333333 = 10",
      ]);
    }));

  it("rebuilds balances from the documents, once, and records what each row held", () =>
    withFactoryWorld(async (w) => {
      const wrong = await item(w);
      const missing = await item(w);
      const undocumented = await item(w);
      await stock(w, wrong, ["9", "9", "81"]);
      await stock(w, undocumented, ["2", "1.5", "3"]);
      const supplierId = await w.one(
        `INSERT INTO suppliers (company_id, code, legal_name, email, active) VALUES ($1, $2::varchar, $2::text, 'b@example.test', true) RETURNING id`,
        [w.companyId, `${w.tag}SUP`]
      );
      const containerId = await w.one(
        `INSERT INTO containers (company_id, container_number, supplier_id, status, import_date)
         VALUES ($1, $2, $3, 'OFFLOADED', '2026-05-01') RETURNING id`,
        [w.companyId, `${w.tag}C`, supplierId]
      );
      const offloadId = await w.one(
        `INSERT INTO container_offloads (container_id, location_id, total_charges, total_bales, additional_cost_per_bale)
         VALUES ($1, $2, 0, 10, 0) RETURNING id`,
        [containerId, w.locationId]
      );
      for (const [stockItemId, quantity, value] of [
        [wrong, 3, "10.00"],
        [missing, 7, "22.05"],
      ] as const) {
        await w.q(
          `INSERT INTO container_offload_items (offload_id, stock_item_id, quantity, rate, total_value) VALUES ($1, $2, $3, 1, $4)`,
          [offloadId, stockItemId, quantity, value]
        );
      }
      // Applying is a privileged operation: a confirmed password and the company's token.
      await w.agent.post("/api/auth/confirm-password").send({ password: "rolledback-pass-123" });
      const applied = () => ({
        dryRun: false,
        confirmationToken: `REBUILD-INVENTORY:${w.companyId}`,
        reason: "recorded rebuild",
        idempotencyKey: `${w.tag}-rebuild-${++seq}`,
        sourceId: `${w.tag}-rebuild-${seq}`,
      });
      const rebuild = async (dryRun: boolean) => {
        const res = await w.agent.post("/api/admin/rebuild-inventory").send(dryRun ? { dryRun } : applied());
        expect(res.status, res.text).toBe(200);
        return [res.body.discrepanciesFound, res.body.fixesApplied];
      };
      expect(await rebuild(true)).toEqual([3, 0]);
      expect(await rebuild(false)).toEqual([3, 3]);
      expect(await rebuild(false)).toEqual([0, 0]);
      expect([await balance(w, wrong), await balance(w, missing), await balance(w, undocumented)])
        .toMatchInlineSnapshot(`
        [
          "3.000 @ 3.3333330 = 10.00",
          "7.000 @ 3.1500000 = 22.05",
          "0.000 @ 0.0000000 = 0.00",
        ]
      `);
      expect((await overrides(w)).sort()).toEqual([
        "rebuild-inventory: 0 @ 0 = 0 -> 7 @ 3.15 = 22.05",
        "rebuild-inventory: 2 @ 1.5 = 3 -> 0 @ 0 = 0",
        "rebuild-inventory: 9 @ 9 = 81 -> 3 @ 3.333333 = 10",
      ]);
    }));
});
