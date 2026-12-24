/** Deleting stock vouchers puts the stock back; native-currency containers are only received when their cost adds up. */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { purchaseOrders } from "@shared/schema";
import { inArray } from "drizzle-orm";
import {
  assertOffloadCurrencyValuedTx,
  offloadBookedDate,
} from "../server/services/containers/offload-lifecycle/assertOffloadCurrencyValuedTx";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function stockWorld({ companyId, locationId, one, q, tag }: FactoryWorld) {
  const insert = rowInserter(one);
  const item = await insert("stock_items", { company_id: companyId, code: tag, name: "Shirts", uom: "PCS" });
  const shop = await insert("locations", { company_id: companyId, code: `${tag}S`, name: "Shop" });
  const hold = (location: number, quantity: number, value: number) =>
    insert("inventory", {
      company_id: companyId,
      location_id: location,
      stock_item_id: item,
      quantity,
      total_value: value,
      average_rate: value / quantity,
    });
  const voucher = (type: string, over: Record<string, unknown> = {}) =>
    insert("vouchers", {
      company_id: companyId,
      voucher_number: `${tag}-${type}`,
      voucher_type: type,
      voucher_date: "2026-05-04",
      total_amount: 0,
      ...over,
    });
  const stock = () =>
    q(
      `SELECT location_id AS place, quantity::float8 AS quantity, total_value::float8 AS value FROM inventory
        WHERE company_id=$1 AND stock_item_id=$2 ORDER BY location_id`,
      [companyId, item]
    );
  return { insert, item, shop, hold, voucher, stock, warehouse: locationId };
}

describe("deleting a stock voucher", () => {
  it("returns transferred stock to where it came from at the value it left with", async () => {
    await withFactoryWorld(
      async (w) => {
        const s = await stockWorld(w);
        await s.hold(s.warehouse, 6, 30);
        await s.hold(s.shop, 9, 50);
        const id = await s.voucher("Stock Transfer");
        const transfer = await s.insert("stock_transfer_vouchers", {
          voucher_id: id,
          source_location_id: s.warehouse,
          destination_location_id: s.shop,
          inventory_applied: true,
        });
        await s.insert("stock_transfer_items", {
          transfer_id: transfer,
          stock_item_id: s.item,
          quantity: 4,
          rate: 5,
          total_amount: 20,
          value_moved: 20,
        });
        const many = await w.agent.post("/api/vouchers/bulk-delete").send({ voucherIds: [id] });
        expect(many).toMatchObject({ status: 409, body: { code: "STOCK_TRANSFER_BULK_DELETE_REQUIRES_SINGLE" } });
        const gone = await w.agent.delete(`/api/vouchers/${id}`);
        expect(gone.status, gone.text).toBeLessThan(300);
        expect(await s.stock()).toEqual([
          { place: s.warehouse, quantity: 10, value: 50 },
          { place: s.shop, quantity: 5, value: 30 },
        ]);
        expect(await w.q("SELECT id FROM stock_transfer_items WHERE transfer_id=$1", [transfer])).toEqual([]);
        const moves = await w.q(
          `SELECT location_id AS place, quantity_delta::float8 AS quantity FROM canonical_stock_movements
            WHERE company_id=$1 ORDER BY quantity`,
          [w.companyId]
        );
        expect(moves).toEqual([
          { place: s.shop, quantity: -4 },
          { place: s.warehouse, quantity: 4 },
        ]);
        const again = await w.agent.delete(`/api/vouchers/${id}`);
        expect(again.body).toMatchObject({ replayed: true, reversedInventory: false });
      },
      { companyType: "erp" }
    );
  });

  it("refuses a transfer that does not say where the stock came from", async () => {
    await withFactoryWorld(
      async (w) => {
        const s = await stockWorld(w);
        await s.hold(s.shop, 9, 50);
        const id = await s.voucher("Stock Transfer");
        const transfer = await s.insert("stock_transfer_vouchers", {
          voucher_id: id,
          destination_location_id: s.shop,
          inventory_applied: true,
        });
        await s.insert("stock_transfer_items", {
          transfer_id: transfer,
          stock_item_id: s.item,
          quantity: 4,
          rate: 5,
          total_amount: 20,
        });
        const res = await w.agent.delete(`/api/vouchers/${id}`);
        expect(res.body.message).toContain("is missing its source location");
        expect(await s.stock()).toEqual([{ place: s.shop, quantity: 9, value: 50 }]);
      },
      { companyType: "erp" }
    );
  });

  it("takes back what an adjustment added, restores what one removed, and leaves a sale without a shop alone", async () => {
    await withFactoryWorld(
      async (w) => {
        const s = await stockWorld(w);
        await s.hold(s.warehouse, 10, 50);
        const adjust = async (type: string, quantity: number, value: number) => {
          const id = await s.voucher("Stock Adjustment", { voucher_number: `${w.tag}-${type}` });
          const adjustment = await s.insert("stock_adjustment_vouchers", {
            voucher_id: id,
            location_id: s.warehouse,
            adjustment_type: type,
          });
          await s.insert("stock_adjustment_items", {
            adjustment_id: adjustment,
            stock_item_id: s.item,
            quantity,
            rate: value / quantity,
            total_amount: value,
            value_moved: value,
          });
          return id;
        };
        const added = await adjust("Production", 4, 24);
        const removed = await adjust("Consumption", 2, 8);
        expect((await w.agent.delete(`/api/vouchers/${added}`)).status).toBeLessThan(300);
        expect(await s.stock()).toEqual([{ place: s.warehouse, quantity: 6, value: 26 }]);
        expect((await w.agent.delete(`/api/vouchers/${removed}`)).status).toBeLessThan(300);
        expect(await s.stock()).toEqual([{ place: s.warehouse, quantity: 8, value: 34 }]);

        const sale = await s.voucher("Sales");
        await s.insert("sales_items", {
          voucher_id: sale,
          stock_item_id: s.item,
          quantity: 1,
          cost_price: 4,
          selling_price: 9,
          total_cost: 4,
          total_sales: 9,
          profit: 5,
        });
        expect((await w.agent.delete(`/api/vouchers/${sale}`)).status).toBeLessThan(300);
        expect(await s.stock()).toEqual([{ place: s.warehouse, quantity: 8, value: 34 }]);
      },
      { companyType: "erp" }
    );
  });
});

describe("receiving a container bought in another currency", () => {
  it("is allowed only when every native line reconciles to its dollar cost", async () => {
    await withFactoryWorld(
      async (w) => {
        const { companyId, tag, q } = w;
        const { insert, item } = await stockWorld(w);
        const supplier = await insert("suppliers", {
          company_id: companyId,
          code: tag,
          legal_name: "Seller",
          email: `${tag}@example.test`,
        });
        const container = await insert("containers", {
          company_id: companyId,
          supplier_id: supplier,
          container_number: `${tag}C`,
          import_date: "2026-10-01",
        });
        const zmw = {
          currency: "ZMW",
          historical_exchange_rate: 20,
          historical_rate_date: "2026-10-01",
          native_line_count: 1,
          native_items_total: 400,
          native_freight: 0,
          native_surcharge: 0,
          native_fumigation: 0,
          native_document_charges: 0,
          native_discount: 0,
          native_other_charges: 0,
          items_total: 20,
        };
        let count = 0;
        const check = async (over: Record<string, unknown>, line: Record<string, unknown> = {}) => {
          const po = await insert("purchase_orders", {
            company_id: companyId,
            container_id: container,
            supplier_id: supplier,
            po_number: `${tag}-${++count}`,
            ...zmw,
            ...over,
          });
          await insert("po_line_items", {
            po_id: po,
            stock_item_id: item,
            item_name: "Shirts",
            quantity: 10,
            rate: 2,
            line_total: 20,
            native_rate: 40,
            native_line_total: 400,
            ...line,
          });
          return db.transaction(async (tx) =>
            assertOffloadCurrencyValuedTx(
              tx,
              companyId,
              "2026-12-01",
              await tx
                .select()
                .from(purchaseOrders)
                .where(inArray(purchaseOrders.id, [po]))
            )
          );
        };
        await expect(check({ currency: "EUR" })).resolves.toBeUndefined();
        await q(
          "INSERT INTO gl_inventory_cutovers(company_id,effective_from,opening_plan) VALUES($1,'2026-11-01','{}')",
          [companyId]
        );
        await expect(check({})).resolves.toBeUndefined();
        await expect(check({ currency: "USD" })).resolves.toBeUndefined();
        await expect(check({ currency: "EUR" })).rejects.toMatchObject({
          status: 409,
          message: expect.stringContaining("no confirmed exchange rate"),
        });
        await expect(check({ native_line_count: 2 })).rejects.toThrow("line count or historical FX is unresolved");
        await expect(check({}, { native_rate: 41 })).rejects.toThrow("does not reconcile to the original USD");
        await expect(check({ native_items_total: 401 })).rejects.toThrow("totals do not reconcile");
      },
      { companyType: "erp" }
    );
  });

  it("is dated by the container first, then by the offload itself", () => {
    expect(offloadBookedDate({ offloadDate: "2026-05-04" }, { offloadedAt: "2026-05-09" })).toBe("2026-05-04");
    expect(offloadBookedDate({ offloadDate: null }, { offloadedAt: "2026-05-09T10:00:00Z" })).toBe("2026-05-09");
    expect(offloadBookedDate({ offloadDate: null }, null)).toBeNull();
  });
});
