import { DEFAULT_RETAIL_SELLING_SETTINGS } from "../server/services/retail/retailSettings";
import { readSackProfitability } from "../server/services/retail/read-sack-profitability/readSackProfitability";
import { reverseExternalPendingSack } from "../server/services/retail/reverse-external-pending-sack/reverseExternalPendingSack";
import { describe, it, expect } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { createRetailSaleInTx } from "../server/services/retail/retail-sale/createRetailSaleInTx";
import { lockInventoryRowExact, setInventoryQuantity } from "../server/services/retail/retailStockLedger";
import { retailStockSubLedgerValue } from "../server/services/retail/planRetailInventoryOpeningTx";
import { retailInventoryReconciliationTx } from "../server/services/retail/retailInventoryJournal";
import { retailSackPosFixture as fixture } from "./helpers/retailSackPosFixture";

describe("Phase 7 tracked Retail POS lifecycle", () => {
  it("blocks receiving-only sales, sells 120 at original cost, restores returns and cancellation without changing supplier", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w),
        s = await f.make("A", "200", 200),
        variant = s.batches[0].variantId,
        barcode = s.batches[0].barcode;
      const scan = await w.agent.get(
        `/api/pos/retail/barcodes/${encodeURIComponent(barcode)}?locationId=${w.locationId}`
      );
      expect(scan.status).toBe(200);
      expect(scan.body.quantity).toBe(0);
      const list = await w.agent.get(`/api/pos/retail/items?locationId=${w.locationId}&inStockOnly=true`);
      expect(list.status).toBe(200);
      expect(list.body.some((r: { variantId: number }) => r.variantId === variant)).toBe(false);
      await expect(
        db.transaction((tx) =>
          createRetailSaleInTx(tx, {
            companyId: w.companyId,
            locationId: w.locationId,
            idempotencyKey: w.tag + "-blocked",
            items: [{ variantId: variant, quantity: 1 }],
            userId: w.userId,
            canSellNegativeStock: true,
          })
        )
      ).rejects.toThrow(/receiving/);
      await expect(
        db.transaction(async (tx) => {
          await lockInventoryRowExact(tx, w.companyId, variant, w.locationId);
          await setInventoryQuantity(tx, w.companyId, variant, w.locationId, 199);
        })
      ).rejects.toThrow(/tracked sack/);
      await f.offload([s]);
      const sold = await f.sell("sale", variant, 120);
      expect(sold.status).toBe(201);
      const sale = sold.body.sale,
        item = sale.items[0];
      expect(item.sackOrigin).toEqual({
        sacks: [{ sackId: s.id, sackReference: s.sackReference, quantity: 120 }],
        legacyQuantity: 0,
      });
      expect(item).not.toHaveProperty("unitCost");
      expect((await f.inventory(s.id)).summary).toMatchObject({
        soldQuantity: 120,
        remainingQuantity: 80,
        remainingValue: "80.000000",
      });
      expect(await f.balance("RETAIL-COGS")).toBe(120);
      expect(await f.balance("RETAIL-INVENTORY")).toBe(80);
      expect(await f.balance("RETAIL-SALES")).toBe(-600);
      const profit = await readSackProfitability(w.companyId, { sackId: s.id });
      expect(profit.summary).toMatchObject({
        originalQuantity: 200,
        originalCost: "200.00",
        salesRevenue: "600.00",
        costOfGoodsSold: "120.00",
        grossProfit: "480.00",
        grossMarginPct: "80.00",
        sellThroughPct: "60.00",
        soldQuantity: 120,
        remainingQuantity: 80,
        remainingCost: "80.00",
      });
      expect(profit.rows[0]).toMatchObject(profit.summary);
      expect(profit.items[0]).toMatchObject(profit.summary);
      const replay = await f.sell("sale", variant, 120);
      expect(replay.status).toBe(200);
      expect(replay.body.sale.id).toBe(sale.id);
      expect(await f.balance("RETAIL-COGS")).toBe(120);
      const returned = await f.refund(sale.id, item.id, 1, true, "return");
      expect(returned.status).toBe(201);
      expect(returned.body.costValue).toBe(1);
      expect((await f.inventory(s.id)).summary).toMatchObject({ soldQuantity: 119, availableQuantity: 81 });
      const damaged = await f.refund(sale.id, item.id, 1, false, "damaged");
      expect(damaged.status).toBe(201);
      expect(damaged.body.costValue).toBe(0);
      expect((await f.inventory(s.id)).summary).toMatchObject({
        soldQuantity: 118,
        discardedQuantity: 1,
        availableQuantity: 81,
      });
      const cancel = await w.agent
        .post(`/api/pos/retail/sales/${sale.id}/cancel`)
        .send({ locationId: f.mainId, idempotencyKey: w.tag + "-cancel", reason: "Test cancellation" });
      expect(cancel.status).toBe(201);
      expect((await f.inventory(s.id)).summary).toMatchObject({
        soldQuantity: 0,
        discardedQuantity: 1,
        availableQuantity: 199,
        remainingValue: "199.000000",
      });
      expect(await f.balance("RETAIL-COGS")).toBe(1);
      expect(await f.balance("RETAIL-INVENTORY")).toBe(199);
      expect((await readSackProfitability(w.companyId, {})).summary).toMatchObject({
        salesRevenue: "0.00",
        costOfGoodsSold: "1.00",
        grossProfit: "-1.00",
        remainingQuantity: 199,
        soldQuantity: 0,
        lostQuantity: 1,
        lossCost: "1.00",
        grossMarginPct: null,
      });
      expect(await f.supplierBalance()).toBe(200);
    }));
  it("requires the original sold piece back before supplier cancellation, then reverses receipt without a second refund", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w),
        s = await f.make("A", "1", 3);
      await f.offload([s]);
      const response = await f.sell("supplier-return", s.batches[0].variantId, 1);
      expect(response.status).toBe(201);
      const sale = response.body.sale,
        item = sale.items[0];
      const reverse = async () => {
        const [row] = await w.q(
          "SELECT metadata->>'version' version FROM retail_stock_operations WHERE company_id=$1 AND id=$2",
          [w.companyId, s.id]
        );
        return reverseExternalPendingSack(
          w.companyId,
          s.id,
          {
            expectedVersion: Number(row.version),
            reason: "Supplier accepted the returned shipment",
            confirmStockRemoval: true,
            confirmSupplierCredit: true,
          },
          { userId: w.userId }
        );
      };
      await expect(reverse()).rejects.toThrow(/Return and restock the original POS sale item/);
      expect(await f.supplierBalance()).toBe(1);
      expect(await f.balance("RETAIL-COGS")).toBe(0.33);
      expect((await f.refund(sale.id, item.id, 1, true, "supplier-return-refund")).status).toBe(201);
      expect(await reverse()).toMatchObject({ status: "reversed", reversedStockQuantity: 3 });
      expect((await readSackProfitability(w.companyId, {})).total).toBe(0);
      expect((await readSackProfitability(w.companyId, { sackId: s.id, locationId: f.mainId })).rows[0]).toMatchObject({
        status: "reversed",
        originalCost: "1.00",
        originalQuantity: 3,
        remainingCost: "0.00",
        remainingQuantity: 0,
        salesRevenue: "0.00",
        costOfGoodsSold: "0.00",
      });
      expect(await f.balance("RETAIL-COGS")).toBe(0);
      expect(await f.balance("RETAIL-INVENTORY")).toBe(0);
      expect(await f.supplierBalance()).toBe(0);
    }));
  it("identical variant in two sacks: FIFO original COGS and exact cross-sack return", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w),
        a = await f.make("A", "100", 100),
        b = await f.make("B", "200", 100);
      expect(a.batches[0].variantId).toBe(b.batches[0].variantId);
      await f.offload([a, b]);
      const sold = await f.sell("fifo", a.batches[0].variantId, 120);
      expect(sold.status).toBe(201);
      const sale = sold.body.sale,
        item = sale.items[0];
      expect(item.sackOrigin.sacks.map((s: { sackId: number; quantity: number }) => [s.sackId, s.quantity])).toEqual([
        [a.id, 100],
        [b.id, 20],
      ]);
      expect(await f.balance("RETAIL-COGS")).toBe(140);
      const returned = await f.refund(sale.id, item.id, 101, true, "cross-return");
      expect(returned.status).toBe(201);
      expect(returned.body.costValue).toBe(102);
      expect((await f.inventory(a.id)).summary).toMatchObject({ availableQuantity: 100, soldQuantity: 0 });
      expect((await f.inventory(b.id)).summary).toMatchObject({ availableQuantity: 81, soldQuantity: 19 });
      expect(await f.balance("RETAIL-COGS")).toBe(38);
      expect(await f.balance("RETAIL-INVENTORY")).toBe(262);
      const profit = await readSackProfitability(w.companyId, { sackIds: [a.id, b.id], limit: 1 }, { exportAll: true });
      expect(profit.rows).toHaveLength(2);
      expect(profit.suppliers[0]).toMatchObject({
        salesRevenue: "95.00",
        costOfGoodsSold: "38.00",
        grossProfit: "57.00",
      });
      expect(profit.rows.find((r) => r.sackId === a.id)).toMatchObject({
        salesRevenue: "0.00",
        remainingCost: "100.00",
      });
      expect(profit.rows.find((r) => r.sackId === b.id)).toMatchObject({
        salesRevenue: "95.00",
        remainingCost: "162.00",
      });
      expect(await f.supplierBalance()).toBe(300);
    }));
  it("attributes the discounted tax-exclusive paid amount only to the tracked part of a mixed POS line", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w),
        s = await f.make("mixed", "2", 2),
        variantId = s.batches[0].variantId;
      await db.transaction(async (tx) => {
        await lockInventoryRowExact(tx, w.companyId, variantId, f.mainId);
        await setInventoryQuantity(tx, w.companyId, variantId, f.mainId, 1, 7);
      });
      await f.offload([s]);
      const sold = await db.transaction((tx) =>
        createRetailSaleInTx(tx, {
          companyId: w.companyId,
          locationId: f.mainId,
          userId: w.userId,
          idempotencyKey: w.tag + "-mixed-price",
          items: [{ variantId, quantity: 3 }],
          orderDiscount: { type: "fixed", value: 3 },
          canSellNegativeStock: false,
          settings: { ...DEFAULT_RETAIL_SELLING_SETTINGS, taxEnabled: true, taxInclusive: false, taxRate: 0.2 },
          payments: [{ method: "cash", amount: 14.4 }],
        })
      );
      const sales = (
        await w.q(
          "SELECT id,line_total::text,tax_amount::text FROM retail_pos_sale_items WHERE company_id=$1 AND sale_id=$2",
          [w.companyId, sold.saleId]
        )
      )[0];
      expect(Number(sales.line_total)).toBe(14.4);
      expect(Number(sales.tax_amount)).toBe(2.4);
      expect((await readSackProfitability(w.companyId, { sackId: s.id })).summary).toMatchObject({
        originalQuantity: 2,
        soldQuantity: 2,
        salesRevenue: "8.00",
        costOfGoodsSold: "2.00",
        grossProfit: "6.00",
      });
      expect((await f.refund(sold.saleId, Number(sales.id), 1, true, "part-refund")).status).toBe(201);
      expect((await readSackProfitability(w.companyId, { sackId: s.id })).summary).toMatchObject({
        salesRevenue: "4.00",
        costOfGoodsSold: "1.00",
        remainingQuantity: 1,
      });
      await w.q(
        "UPDATE retail_stock_movements SET metadata=metadata-'sackAllocation' WHERE company_id=$1 AND event_key=$2",
        [w.companyId, "sale:" + sold.saleId + ":" + sales.id]
      );
      await expect(readSackProfitability(w.companyId, { sackId: s.id })).rejects.toThrow(/reconcile/);
    }));
  it("keeps a literal bale type distinct from a missing type and restricts evidence to filtered sacks", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w),
        a = await f.make("named", "9", 3),
        b = await f.make("unclassified", "2", 2);
      await w.q("UPDATE retail_stock_operations SET metadata=metadata||$3::jsonb WHERE company_id=$1 AND id=$2", [
        w.companyId,
        a.id,
        JSON.stringify({ baleType: "__unspecified__", articleCode: "WIN-3" }),
      ]);
      await f.offload([a]);
      const sold = await f.sell("type-sale", a.batches[0].variantId, 1);
      expect(sold.status).toBe(201);
      const report = (filters: unknown) => readSackProfitability(w.companyId, filters);
      expect((await report({ baleTypeMissing: "true" })).rows.map((r) => r.sackId)).toEqual([b.id]);
      expect((await report({ baleType: "__UNSPECIFIED__" })).rows.map((r) => r.sackId)).toEqual([a.id]);
      expect((await report({})).baleTypes.map((t) => t.key).sort()).toEqual(["", "__unspecified__"]);
      expect(
        (await report({ articleCode: "win-3", minPrice: 5, maxPrice: 5, minQuantity: 2, maxQuantity: 2 })).summary
      ).toMatchObject({ soldQuantity: 1, remainingQuantity: 2 });
      expect((await report({ articleCode: "WIN-3", minQuantity: 3 })).total).toBe(0);
      await w.q(
        "UPDATE retail_stock_movements SET metadata=metadata-'sackAllocation' WHERE company_id=$1 AND reference_type='retail_pos_sale' AND reference_id=$2",
        [w.companyId, String(sold.body.sale.id)]
      );
      await expect(report({ baleTypeMissing: true })).resolves.toMatchObject({
        total: 1,
        summary: { originalCost: "2.00" },
      });
      await expect(report({ articleCode: "WIN-3" })).rejects.toThrow(/reconcile/);
    }));
  it("conserves the posted revenue cent across fractional-price lines and retains it in a filtered sack", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w);
      const sacks = [];
      for (const suffix of ["first", "second", "third"]) sacks.push(await f.make(suffix, "1", 1, suffix));
      await f.offload(sacks);
      const items = sacks.map((s) => ({ variantId: s.batches[0].variantId, quantity: 1 }));
      await w.q("UPDATE retail_product_variants SET selling_price=0.333333 WHERE company_id=$1 AND id=ANY($2::int[])", [
        w.companyId,
        items.map((i) => i.variantId),
      ]);
      await db.transaction((tx) =>
        createRetailSaleInTx(tx, {
          companyId: w.companyId,
          locationId: f.mainId,
          userId: w.userId,
          idempotencyKey: w.tag + "-fractional-price",
          items,
          canSellNegativeStock: false,
        })
      );
      const report = await readSackProfitability(w.companyId, {});
      expect(await f.balance("RETAIL-SALES")).toBe(-1);
      expect(report.summary.salesRevenue).toBe("1.00");
      expect(report.rows.map((r) => r.salesRevenue).sort()).toEqual(["0.33", "0.33", "0.34"]);
      const middle = await readSackProfitability(w.companyId, { sackId: sacks[1].id });
      expect(middle.summary.salesRevenue).toBe("0.34");
    }));
  it("three $1/3 pieces post exactly $1 of COGS and reverse the original 34 cents", () =>
    withFactoryWorld(async (w) => {
      const f = await fixture(w),
        a = await f.make("A", "1", 3, "Small item");
      await f.offload([a]);
      const sales = [];
      for (let i = 0; i < 3; i++) {
        const r = await f.sell("cent-" + i, a.batches[0].variantId, 1);
        expect(r.status).toBe(201);
        sales.push(r.body.sale);
      }
      expect(await f.balance("RETAIL-COGS")).toBe(1);
      expect(await f.balance("RETAIL-INVENTORY")).toBe(0);
      const back = await f.refund(sales[1].id, sales[1].items[0].id, 1, true, "cent-return");
      expect(back.status).toBe(201);
      expect(back.body.costValue).toBe(0.34);
      expect(await f.balance("RETAIL-COGS")).toBe(0.66);
      expect(await f.balance("RETAIL-INVENTORY")).toBe(0.34);
      expect((await f.inventory(a.id)).summary).toMatchObject({ availableQuantity: 1, remainingValue: "0.333333" });
      expect((await readSackProfitability(w.companyId, { sackId: a.id })).summary).toMatchObject({
        costOfGoodsSold: "0.66",
        remainingCost: "0.34",
      });
      const stock = await retailStockSubLedgerValue(db, w.companyId);
      expect(stock.value.toFixed(2)).toBe("0.34");
      expect(stock.sackValuation).toMatchObject({ trackedBookedValue: "0.34", trackedExactValue: "0.333333000000" });
      const reconciliation = await retailInventoryReconciliationTx(db, w.companyId);
      expect(reconciliation).toMatchObject({
        ledger: "0.34",
        subLedger: "0.34",
        difference: "0.00",
        pendingSackControl: { expected: "0.00", ledger: "0.00", reconciled: true },
      });
      expect(await f.supplierBalance()).toBe(1);
    }));
});
