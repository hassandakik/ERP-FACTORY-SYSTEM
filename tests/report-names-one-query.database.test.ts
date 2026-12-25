/**
 * Reports that looked a name or a total up once per line read them once for
 * the whole answer. On real PostgreSQL (rolled-back worlds): names, fallbacks
 * for unknown rows, amounts and order are exact, and more lines cost no more
 * reads.
 */
import { describe, expect, it } from "vitest";
import { signedSaleVoucherAmounts } from "../server/services/pos/edit/closedPosSaleTotals";
import { storage } from "../server/storage";
import { rowInserter } from "./helpers/insertRow";
import { readCost, recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

type Row = Record<string, unknown>;

function stockWorld(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  let numbers = 0;
  const location = (name: string, companyId = w.companyId) =>
    insert("locations", { company_id: companyId, code: `${w.tag}${++numbers}`, name });
  const voucher = (type: string, extra: Row = {}) =>
    insert("vouchers", {
      company_id: w.companyId,
      voucher_number: `${w.tag}-${++numbers}`,
      voucher_type: type,
      voucher_date: "2026-03-10",
      total_amount: "1",
      ...extra,
    });
  const item = () =>
    insert("stock_items", { company_id: w.companyId, code: `${w.tag}I${++numbers}`, name: "Shoes", uom: "bale" });
  const sale = async (stockItem: number, extra: Row) =>
    insert("sales_items", {
      voucher_id: await voucher("Sales", extra),
      stock_item_id: stockItem,
      quantity: "1",
      selling_price: "5",
      total_sales: "5",
      cost_price: "2",
      total_cost: "2",
      profit: "3",
    });
  const transfer = async (stockItem: number, from: number | null, to: number) => {
    const transferId = await insert("stock_transfer_vouchers", {
      voucher_id: await voucher("Stock Transfer"),
      destination_location_id: to,
    });
    await insert("stock_transfer_items", {
      transfer_id: transferId,
      stock_item_id: stockItem,
      source_location_id: from,
      quantity: "2",
      rate: "3",
      total_amount: "6",
    });
  };
  const adjustment = async (stockItem: number, at: number) => {
    const adjustmentId = await insert("stock_adjustment_vouchers", {
      voucher_id: await voucher("Stock Adjustment"),
      location_id: at,
      adjustment_type: "Production",
    });
    await insert("stock_adjustment_items", {
      adjustment_id: adjustmentId,
      stock_item_id: stockItem,
      quantity: "4",
      rate: "3",
      total_amount: "12",
    });
  };
  return { insert, location, item, sale, transfer, adjustment, voucher };
}

describe("monthly stock movement reports", () => {
  it("names the location of every sale, transfer and adjustment from one read each", () =>
    withFactoryWorld(
      async (w) => {
        const s = stockWorld(w);
        const [shop, depot, unused] = [await s.location("Shop"), await s.location("Depot"), await s.location("Unused")];
        const stockItem = await s.item();
        const url = `/api/stock-items/${stockItem}/vouchers/2026/3`;
        await s.sale(stockItem, { location_id: shop });
        await s.sale(stockItem, { location_id: depot, location_name: "Saved name" });
        await s.sale(stockItem, {});
        await s.transfer(stockItem, shop, depot);
        await s.adjustment(stockItem, unused);

        const small = await readCost<{ transactions: Row[] } | Row[]>(w, url);
        const rowsOf = (body: { transactions?: Row[] } | Row[]) =>
          Array.isArray(body) ? body : (body.transactions ?? []);
        const labels = (body: { transactions?: Row[] } | Row[]) =>
          rowsOf(body)
            .map((row) => `${row.vchType}: ${row.particulars}`)
            .sort();
        expect(labels(small.body)).toEqual(
          expect.arrayContaining([
            "POS - Cash: Cash",
            "POS - Saved name: Saved name",
            "POS - Shop: Shop",
            "Production: Unused",
            "Stock Transfer - Depot: From Shop",
            "Stock Transfer - Shop: To Depot",
          ])
        );

        const atShop = `/api/locations/${shop}/stock-items/${stockItem}`;
        const month = await readCost<{ transactions: Row[] } | Row[]>(w, `${atShop}/vouchers/2026/3`);
        const range = await readCost<{ transactions: Row[] } | Row[]>(
          w,
          `${atShop}/transactions?startDate=2026-03-01&endDate=2026-03-31`
        );
        expect(JSON.stringify(month.body)).toContain("To Depot");
        expect(JSON.stringify(range.body)).toContain("To Depot");

        for (let n = 0; n < 5; n += 1) {
          const place = await s.location(`Branch ${n}`);
          await s.sale(stockItem, { location_id: place });
          await s.transfer(stockItem, shop, place);
          await s.transfer(stockItem, place, shop);
          await s.adjustment(stockItem, place);
        }
        const grown = await readCost<{ transactions: Row[] } | Row[]>(w, url);
        expect(labels(grown.body)).toEqual(
          expect.arrayContaining(["POS - Branch 4: Branch 4", "Production: Branch 3"])
        );
        expect(grown.reads).toBeLessThanOrEqual(small.reads);
        const grownMonth = await readCost(w, `${atShop}/vouchers/2026/3`);
        expect(JSON.stringify(grownMonth.body)).toContain("From Branch 4");
        expect(grownMonth.reads).toBeLessThanOrEqual(month.reads);
        const grownRange = await readCost(w, `${atShop}/transactions?startDate=2026-03-01&endDate=2026-03-31`);
        expect(JSON.stringify(grownRange.body)).toContain("From Branch 4");
        expect(grownRange.reads).toBeLessThanOrEqual(range.reads);
      },
      { companyType: "erp" }
    ));

  it("looks names and containers up without unknown, empty or repeated ids", () =>
    withFactoryWorld(async (w) => {
      const names = await storage.getLocationNamesByIds([
        w.locationId,
        w.locationId,
        null,
        undefined,
        0,
        2_000_000_000,
      ]);
      expect([...names]).toEqual([[w.locationId, "Yard"]]);
      const issued = await recordWorldQueries(w.client, async () => {
        expect((await storage.getLocationNamesByIds([null])).size).toBe(0);
        expect(await storage.getContainersByIds([])).toEqual([]);
        expect(await storage.getWorkersByGroup([], w.companyId)).toEqual(new Map());
      });
      expect(issued).toEqual([]);
      expect(await storage.getContainersByIds([2_000_000_000])).toEqual([]);
    }));
});

describe("GET /api/factory/bale-product-detail/:productId", () => {
  it("shows each order's customer, count and average price, newest order first", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const product = await insert("factory_bale_products", {
        company_id: w.companyId,
        code: `${w.tag}P`,
        article_code: `${w.tag}ART`,
        name: "Mixed",
      });
      let n = 0;
      const order = async (
        status: string,
        date: string,
        prices: string[],
        customerName: string | null = `Buyer ${n}`
      ) => {
        n += 1;
        const companyId =
          customerName === null
            ? await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
                `${w.tag}F${n}`,
              ])
            : w.companyId;
        const customer = await insert("customers", {
          company_id: companyId,
          code: `${w.tag}C${n}`,
          legal_name: customerName ?? "Another company's buyer",
        });
        const id = await insert("customer_orders", {
          company_id: w.companyId,
          customer_id: customer,
          order_date: date,
          status,
        });
        for (const price of prices) {
          n += 1;
          const bale = await insert("factory_bales", {
            company_id: w.companyId,
            product_id: product,
            reference_number: `${w.tag}B${n}`,
            article_code: `${w.tag}ART`,
            status: "SOLD",
            weight_kg: "30",
          });
          await insert("customer_order_bales", {
            order_id: id,
            bale_id: bale,
            bale_reference: `${w.tag}B${n}`,
            location_id: w.locationId,
            weight: "30",
            price_used: price,
            article_code: `${w.tag}ART`,
          });
        }
        return id;
      };
      const url = `/api/factory/bale-product-detail/${product}`;
      const none = await readCost<Record<string, Row[]>>(w, url);
      expect([none.body.sales, none.body.loaded]).toEqual([[], []]);

      const older = await order("LOADING", "2026-02-01", ["10.10", "20.20"], "Mill");
      const newer = await order("LOADING", "2026-03-01", ["5.00"], null);
      await order("CANCELLED", "2026-03-02", ["5.00"], "Gone");
      const small = await readCost<Record<string, Row[]>>(w, url);
      expect(small.body.loaded).toEqual([
        expect.objectContaining({ orderId: newer, customerName: "Unknown", qty: 1 }),
        expect.objectContaining({ orderId: older, customerName: "Mill", qty: 2 }),
      ]);
      expect(JSON.stringify(small.body.loaded[1])).toContain("15.15");

      for (let extra = 0; extra < 6; extra += 1) await order("LOADING", "2026-01-01", ["1.00"], `More ${extra}`);
      const grown = await readCost<Record<string, Row[]>>(w, url);
      expect(grown.body.loaded.slice(2).map((row) => row.customerName)).toEqual(
        [0, 1, 2, 3, 4, 5].map((extra) => `More ${extra}`)
      );
      expect(grown.reads).toBeLessThanOrEqual(small.reads);
    }));
});

describe("GET /api/factory/raw-stock", () => {
  it("names suppliers known only from a manual adjustment", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const supplier = (name: string, companyId = w.companyId) =>
        insert("factory_suppliers", { company_id: companyId, name, current_raw_material_cost_per_kg_usd: "1.5" });
      const adjust = (supplierId: number | null, kg: string, type = "ADD") =>
        insert("factory_raw_material_adjustments", {
          company_id: w.companyId,
          supplier_id: supplierId,
          type,
          kg,
          date: "2026-03-01",
        });
      const [known, idle] = [await supplier("Rag Mill"), await supplier("Only deducted")];
      await adjust(known, "20");
      await adjust(known, "5");
      await adjust(idle, "5", "DEDUCT");
      await adjust(null, "7");
      const small = await readCost<Row[]>(w, "/api/factory/raw-stock");
      const names = (body: Row[]) => body.map((row) => row.supplierName);
      expect(names(small.body)).toEqual(expect.arrayContaining(["Rag Mill", "Manual Stock"]));
      expect(names(small.body)).not.toContain("Only deducted");

      for (let n = 0; n < 6; n += 1) await adjust(await supplier(`Mill ${n}`), "10");
      const grown = await readCost<Row[]>(w, "/api/factory/raw-stock");
      expect(names(grown.body)).toEqual(expect.arrayContaining(["Rag Mill", "Mill 0", "Mill 5"]));
      expect(grown.reads).toBeLessThanOrEqual(small.reads);
    }));
});

describe("signedSaleVoucherAmounts", () => {
  it("signs corrections by their own lines and keeps every other header, in order", () =>
    withFactoryWorld(
      async (w) => {
        const s = stockWorld(w);
        const stockItem = await s.item();
        const line = (voucherId: number, total: string) =>
          s.insert("sales_items", {
            voucher_id: voucherId,
            stock_item_id: stockItem,
            quantity: "1",
            selling_price: "1",
            total_sales: total,
            cost_price: "0",
            total_cost: "0",
            profit: "0",
          });
        const module = "ERP_POS_CORRECTION";
        const [refund, plain, empty, raise] = [
          await s.voucher("Sales"),
          await s.voucher("Sales"),
          await s.voucher("Sales"),
          await s.voucher("Sales"),
        ];
        await line(refund, "-10.10");
        await line(refund, "-0.25");
        await line(raise, "3.30");
        await line(plain, "99");
        const issued = await recordWorldQueries(w.client, async () => {
          expect(
            await signedSaleVoucherAmounts([
              { id: raise, sourceModule: module, totalAmount: "3.30" },
              { id: plain, sourceModule: null, totalAmount: "7.77" },
              { id: refund, sourceModule: module, totalAmount: "10.35" },
              { id: empty, sourceModule: module, totalAmount: "5" },
            ])
          ).toEqual(["3.30", "7.77", "-10.35", "0.00"]);
          expect(await signedSaleVoucherAmounts([])).toEqual([]);
        });
        expect(issued.filter((sql) => /sales_items/.test(sql))).toHaveLength(1);
      },
      { companyType: "erp" }
    ));
});
