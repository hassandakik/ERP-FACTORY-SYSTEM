/**
 * Location cost-price import and inline stock line edits
 * (server/storage/stock-ops/cost-prices.ts), inside one rolled-back company.
 *
 * Pinned: the import skips invalid prices, unknown barcodes and items with no
 * inventory row at the location, and rewrites the rest at quantity x rate with
 * a valuation override and an audit row; once the company's perpetual
 * cut-over exists the whole import refuses and writes nothing. Inline edits of
 * a draft transfer or adjustment line recompute the total from whichever of
 * quantity and rate is supplied; a posted document is refused (409), another
 * company's document is hidden (404), and refusals leave the line unchanged.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import {
  POSTED_STOCK_LINE_EDIT_MESSAGE,
  updateCostPricesByBarcode,
  updateStockAdjustmentItem,
  updateStockTransferItem,
} from "../server/storage/stock-ops/cost-prices";
import { InventoryCutoverRefusalError } from "../server/services/accounting/perpetualInventory/cutoverRefusal";

let seq = 0;

const item = (w: FactoryWorld, companyId = w.companyId) =>
  w.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2::varchar, $2::text, 'PCS') RETURNING id`,
    [companyId, `${w.tag}-I${++seq}`]
  );

async function voucher(w: FactoryWorld, type: string, optional: boolean, companyId = w.companyId) {
  return w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, location_id, optional)
     VALUES ($1, $2, $3, '2026-09-10', 0, $4, $5) RETURNING id`,
    [companyId, `${w.tag}-V${++seq}`, type, companyId === w.companyId ? w.locationId : null, optional]
  );
}

async function transferLine(w: FactoryWorld, opts: { optional: boolean; applied?: boolean; companyId?: number }) {
  const voucherId = await voucher(w, "Stock Transfer", opts.optional, opts.companyId);
  const transfer = await w.one(
    `INSERT INTO stock_transfer_vouchers (voucher_id, source_location_id, destination_location_id, inventory_applied)
     VALUES ($1, $2, $2, $3) RETURNING id`,
    [voucherId, w.locationId, opts.applied ?? false]
  );
  return w.one(
    `INSERT INTO stock_transfer_items (transfer_id, stock_item_id, quantity, rate, total_amount)
     VALUES ($1, $2, 3, 1.115, 3.35) RETURNING id`,
    [transfer, await item(w)]
  );
}

async function adjustmentLine(w: FactoryWorld, opts: { optional: boolean; companyId?: number }) {
  const voucherId = await voucher(w, "Production", opts.optional, opts.companyId);
  const adjustment = await w.one(
    `INSERT INTO stock_adjustment_vouchers (voucher_id, location_id, adjustment_type)
     VALUES ($1, $2, 'Production') RETURNING id`,
    [voucherId, w.locationId]
  );
  return w.one(
    `INSERT INTO stock_adjustment_items (adjustment_id, stock_item_id, quantity, rate, total_amount)
     VALUES ($1, $2, 5, 10, 50) RETURNING id`,
    [adjustment, await item(w)]
  );
}

const line = async (w: FactoryWorld, table: string, id: number) =>
  (
    await w.q(
      `SELECT stock_item_id, quantity::text AS quantity, rate::text AS rate, total_amount::text AS total
         FROM ${table} WHERE id = $1`,
      [id]
    )
  )[0];

const otherCompany = (w: FactoryWorld) =>
  w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
    [`${w.tag}O`.slice(0, 18)]
  );

describe("location cost-price import", () => {
  it("skips unusable rows and revalues the rest with override and audit evidence", () =>
    withFactoryWorld(async (w) => {
      const stocked = await item(w);
      const notHere = await item(w);
      const code = async (id: number) =>
        (await w.q<{ code: string }>(`SELECT code FROM stock_items WHERE id = $1`, [id]))[0].code;
      await w.q(
        `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
         VALUES ($1, $2, $3, 4, 1, 4)`,
        [w.companyId, w.locationId, stocked]
      );
      const result = await updateCostPricesByBarcode(
        w.locationId,
        w.companyId,
        [
          { barcode: await code(stocked), costPrice: "-1" },
          { barcode: await code(stocked), costPrice: "abc" },
          { barcode: `${w.tag}-NOPE`, costPrice: "2" },
          { barcode: await code(notHere), costPrice: "2" },
          { barcode: await code(stocked), costPrice: "2.5" },
        ],
        { userId: w.userId, username: w.username }
      );
      expect(result.updated).toBe(1);
      expect(result.errors).toEqual([
        `Invalid cost price for barcode: ${await code(stocked)}`,
        `Invalid cost price for barcode: ${await code(stocked)}`,
        `Barcode not found: ${w.tag}-NOPE`,
        `Item not found in inventory for barcode: ${await code(notHere)}`,
      ]);
      const [inventory] = await w.q(
        `SELECT quantity::text AS q, average_rate::numeric::text AS rate, total_value::text AS value
           FROM inventory WHERE stock_item_id = $1`,
        [stocked]
      );
      expect([Number(inventory.q), Number(inventory.rate), Number(inventory.value)]).toEqual([4, 2.5, 10]);
      const audits = await w.q<{ username: string; changes: { averageRate: { new: unknown } } }>(
        `SELECT username, changes FROM audit_log WHERE company_id = $1 AND table_name = 'inventory'`,
        [w.companyId]
      );
      expect(audits).toHaveLength(1);
      expect(audits[0].username).toBe(w.username);
      expect(audits[0].changes.averageRate.new).toBe("2.500000");
    }));

  it("refuses the whole import after the perpetual cut-over and writes nothing", () =>
    withFactoryWorld(async (w) => {
      const stocked = await item(w);
      await w.q(
        `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
         VALUES ($1, $2, $3, 4, 1, 4)`,
        [w.companyId, w.locationId, stocked]
      );
      await w.q(
        `INSERT INTO gl_inventory_cutovers (company_id, effective_from, opening_plan, applied_by)
         VALUES ($1, '2026-10-01', '{}'::jsonb, 'test')`,
        [w.companyId]
      );
      const [{ code }] = await w.q<{ code: string }>(`SELECT code FROM stock_items WHERE id = $1`, [stocked]);
      await expect(
        updateCostPricesByBarcode(w.locationId, w.companyId, [{ barcode: code, costPrice: "9" }])
      ).rejects.toBeInstanceOf(InventoryCutoverRefusalError);
      const [inventory] = await w.q(`SELECT total_value::text AS value FROM inventory WHERE stock_item_id = $1`, [
        stocked,
      ]);
      expect(Number(inventory.value)).toBe(4);
      expect(
        await w.q(`SELECT 1 FROM audit_log WHERE company_id = $1 AND table_name = 'inventory'`, [w.companyId])
      ).toEqual([]);
    }));
});

describe("inline stock line edits", () => {
  it("recomputes a draft transfer line's total from the supplied or stored values", () =>
    withFactoryWorld(async (w) => {
      const id = await transferLine(w, { optional: true });
      const replacement = await item(w);
      await updateStockTransferItem(id, { quantity: "4" }, w.companyId);
      expect(await line(w, "stock_transfer_items", id)).toMatchObject({ rate: "1.12", total: "4.48" });
      await updateStockTransferItem(id, { rate: "2" }, w.companyId);
      expect(await line(w, "stock_transfer_items", id)).toMatchObject({ total: "8.00" });
      const moved = await updateStockTransferItem(id, { stockItemId: replacement });
      expect(moved.stockItemId).toBe(replacement);
      expect(await line(w, "stock_transfer_items", id)).toMatchObject({ stock_item_id: replacement, total: "8.00" });
    }));

  it("refuses posted, applied and foreign transfer lines without changing them", () =>
    withFactoryWorld(async (w) => {
      const other = await otherCompany(w);
      const posted = await transferLine(w, { optional: false });
      const applied = await transferLine(w, { optional: true, applied: true });
      const foreign = await transferLine(w, { optional: true, companyId: other });
      for (const [id, status, message] of [
        [posted, 409, POSTED_STOCK_LINE_EDIT_MESSAGE],
        [applied, 409, POSTED_STOCK_LINE_EDIT_MESSAGE],
        [foreign, 404, "Stock transfer item not found"],
      ] as const) {
        const before = await line(w, "stock_transfer_items", id);
        await expect(updateStockTransferItem(id, { quantity: "9" }, w.companyId)).rejects.toMatchObject({
          statusCode: status,
          message,
        });
        expect(await line(w, "stock_transfer_items", id)).toEqual(before);
      }
      await expect(updateStockTransferItem(2147483000, { quantity: "1" })).rejects.toThrow(
        "Stock transfer item not found"
      );
    }));

  it("recomputes draft adjustment lines and refuses posted or foreign ones", () =>
    withFactoryWorld(async (w) => {
      const draft = await adjustmentLine(w, { optional: true });
      await updateStockAdjustmentItem(draft, { quantity: "2" }, w.companyId);
      expect(await line(w, "stock_adjustment_items", draft)).toMatchObject({ total: "20.00" });
      const replacement = await item(w);
      await updateStockAdjustmentItem(draft, { rate: "1.115", stockItemId: replacement });
      expect(await line(w, "stock_adjustment_items", draft)).toMatchObject({
        stock_item_id: replacement,
        total: "2.23",
      });

      const posted = await adjustmentLine(w, { optional: false });
      const foreign = await adjustmentLine(w, { optional: true, companyId: await otherCompany(w) });
      for (const [id, status] of [
        [posted, 409],
        [foreign, 404],
      ] as const) {
        const before = await line(w, "stock_adjustment_items", id);
        await expect(updateStockAdjustmentItem(id, { rate: "99" }, w.companyId)).rejects.toMatchObject({
          statusCode: status,
        });
        expect(await line(w, "stock_adjustment_items", id)).toEqual(before);
      }
      await expect(updateStockAdjustmentItem(2147483000, { rate: "1" })).rejects.toThrow(
        "Stock adjustment item not found"
      );
    }));
});
