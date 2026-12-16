import { expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { retailSackPosFixture } from "./helpers/retailSackPosFixture";
import { db } from "../server/db";
import {
  createRetailTransferDocumentTx,
  deleteRetailTransferDocumentTx,
} from "../server/services/retail/retail-transfer-documents/retailTransferDocuments";
import { readSackProfitability } from "../server/services/retail/read-sack-profitability/readSackProfitability";
import { reverseExternalPendingSack } from "../server/services/retail/reverse-external-pending-sack/reverseExternalPendingSack";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { postRetailSupplierPurchase } from "../server/services/retail/retail-supplier-purchase/retailSupplierPurchaseService";
import { getRetailDashboard } from "../server/services/retail/retail/retailReporting";
import { getRetailVariantSalesReport } from "../server/services/retail/retailVariantReports";

it("preserves both original costs through a shared barcode, store transfer, partial return, sale cancellation and receipt reversal", () =>
  withFactoryWorld(async (w) => {
    const f = await retailSackPosFixture(w);
    const a = await f.make("early", "2", 2);
    const b = await f.make("late", "6", 2);
    const { variantId, barcode } = a.batches[0];
    expect(b.batches[0]).toMatchObject({ variantId, barcode });
    await f.offload([a, b]);
    const shop = await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Shop') RETURNING id", [
      w.companyId,
      w.tag + "SHOP",
    ]);
    await w.q("INSERT INTO user_locations(user_id,company_id,location_id) VALUES($1,$2,$3)", [
      w.userId,
      w.companyId,
      shop,
    ]);
    const transfer = await db.transaction((tx) =>
      createRetailTransferDocumentTx(
        tx,
        w.companyId,
        {
          idempotencyKey: w.tag + "-to-shop",
          fromLocationId: f.mainId,
          toLocationId: shop,
          items: [{ variantId, quantity: 3 }],
        },
        f.actor,
        false
      )
    );
    const at = async (sackId: number, locationId: number) =>
      (await readSackProfitability(w.companyId, { sackId, locationId })).summary;
    expect(await at(a.id, shop)).toMatchObject({ remainingQuantity: 2, remainingCost: "2.00" });
    expect(await at(b.id, shop)).toMatchObject({ remainingQuantity: 1, remainingCost: "3.00" });
    expect(await at(b.id, f.mainId)).toMatchObject({ remainingQuantity: 1, remainingCost: "3.00" });

    const scanned = await w.agent.get(`/api/pos/retail/barcodes/${encodeURIComponent(barcode)}?locationId=${shop}`);
    expect(scanned.status).toBe(200);
    expect(scanned.body).toMatchObject({ variantId, quantity: 3 });
    const response = await f.sell("shop-sale", scanned.body.variantId, 3, shop);
    expect(response.status).toBe(201);
    const sale = response.body.sale,
      line = sale.items[0];
    expect(line.sackOrigin.sacks.map((r: { sackId: number; quantity: number }) => [r.sackId, r.quantity])).toEqual([
      [a.id, 2],
      [b.id, 1],
    ]);
    expect(await f.balance("RETAIL-COGS")).toBe(5);
    expect(sale.totalAmount).toBe(15);
    expect(await f.balance("RETAIL-INVENTORY")).toBe(3);
    expect(await f.balance("RETAIL-SALES")).toBe(-15);
    const undoTransfer = () =>
      db.transaction((tx) =>
        deleteRetailTransferDocumentTx(tx, w.companyId, transfer.operationId, 0, f.actor, () => undefined)
      );
    await expect(undoTransfer()).rejects.toThrow(/insufficient stock to correct transfer/i);
    const refund = await w.agent.post(`/api/pos/retail/sales/${sale.id}/returns`).send({
      locationId: shop,
      idempotencyKey: w.tag + "-partial",
      items: [{ saleItemId: line.id, quantity: 1, restock: true }],
      refundDestination: "original",
    });
    expect(refund.status).toBe(201);
    expect(refund.body).toMatchObject({ refundAmount: 5, costValue: 1 });
    const wrongRegister = await f.refund(sale.id, line.id, 1, true, "partial");
    expect(wrongRegister.status).toBe(400);
    expect(wrongRegister.body.message).toMatch(/original sale location/);
    expect(await at(a.id, shop)).toMatchObject({
      remainingQuantity: 1,
      remainingCost: "1.00",
      costOfGoodsSold: "1.00",
    });
    expect(await at(b.id, shop)).toMatchObject({ remainingQuantity: 0, costOfGoodsSold: "3.00" });
    expect(await f.balance("RETAIL-SALES")).toBe(-10);
    expect(await f.balance("RETAIL-COGS")).toBe(4);
    expect(await f.balance("RETAIL-INVENTORY")).toBe(4);
    const period = { companyId: w.companyId, locationId: shop, from: new Date(0), to: new Date(Date.now() + 60_000) };
    const dashboard = await getRetailDashboard(period);
    expect(dashboard.summary).toMatchObject({ revenue: 10, cogs: 4, gross_profit: 6 });
    expect(dashboard.bestSellingProducts[0]).toMatchObject({ revenue: 10, cogs: 4, profit: 6 });
    expect(dashboard.bestSellingBrands[0]).toMatchObject({ revenue: 10, cogs: 4, profit: 6 });
    expect(dashboard.salesByLocation[0]).toMatchObject({ location_id: shop, revenue: 10, profit: 6 });
    expect((await getRetailVariantSalesReport(period))[0]).toMatchObject({
      variantId,
      netRevenue: 10,
      netCost: 4,
      profit: 6,
    });
    const cancelled = await w.agent.post(`/api/pos/retail/sales/${sale.id}/cancel`).send({
      locationId: shop,
      idempotencyKey: w.tag + "-cancel",
      reason: "Customer cancelled remaining items",
    });
    expect(cancelled.status).toBe(201);
    expect(cancelled.body).toMatchObject({ refundAmount: 10, restoredCost: 4 });
    expect(await f.balance("RETAIL-SALES")).toBe(0);
    expect(await f.balance("RETAIL-COGS")).toBe(0);
    expect(await f.balance("RETAIL-INVENTORY")).toBe(8);
    expect((await getRetailDashboard(period)).summary).toMatchObject({ revenue: 0, cogs: 0, gross_profit: 0 });
    await expect(undoTransfer()).resolves.toMatchObject({ deleted: true, replayed: false });
    expect(await at(a.id, f.mainId)).toMatchObject({ remainingQuantity: 2, remainingCost: "2.00" });
    expect(await at(b.id, f.mainId)).toMatchObject({ remainingQuantity: 2, remainingCost: "6.00" });

    const [stored] = await w.q<{ version: number }>(
      "SELECT (metadata->>'version')::int AS version FROM retail_stock_operations WHERE company_id=$1 AND id=$2",
      [w.companyId, b.id]
    );
    const reversal = {
      expectedVersion: stored.version,
      reason: "Supplier accepted the second sack",
      confirmStockRemoval: true,
      confirmSupplierCredit: true,
    };
    await expect(reverseExternalPendingSack(w.companyId, b.id, reversal, f.actor)).resolves.toMatchObject({
      status: "reversed",
      reversedStockQuantity: 2,
    });
    await expect(reverseExternalPendingSack(w.companyId, b.id, reversal, f.actor)).resolves.toMatchObject({
      replayed: true,
    });
    expect(await f.balance("RETAIL-INVENTORY")).toBe(2);
    expect(await f.supplierBalance()).toBe(2);
    expect(await at(a.id, f.mainId)).toMatchObject({ remainingQuantity: 2, remainingCost: "2.00" });
  }));

it("replays the original booked cent for a restocked fractional-cost piece, and zero for a damaged return", () =>
  withFactoryWorld(async (w) => {
    const f = await retailSackPosFixture(w);
    const sack = await f.make("thirds", "1", 3);
    await f.offload([sack]);
    const sell = async (key: string) => {
      const response = await f.sell(key, sack.batches[0].variantId, 1);
      expect(response.status).toBe(201);
      return response.body.sale;
    };
    const first = await sell("first-piece");
    const second = await sell("second-piece");
    const refund = (sale: typeof first, restock: boolean, key: string) =>
      f.refund(sale.id, sale.items[0].id, 1, restock, key);
    const restored = await refund(second, true, "rounded-cent");
    expect(restored.status).toBe(201);
    expect(restored.body.costValue).toBe(0.34);
    const replayed = await refund(second, true, "rounded-cent");
    expect(replayed.status).toBe(200);
    expect(replayed.body).toMatchObject({ returnId: restored.body.returnId, refundAmount: 5, costValue: 0.34 });
    const damaged = await refund(first, false, "damaged-piece");
    expect(damaged.status).toBe(201);
    const damagedRetry = await refund(first, false, "damaged-piece");
    expect(damagedRetry.status).toBe(200);
    expect(damagedRetry.body).toMatchObject({ returnId: damaged.body.returnId, refundAmount: 5, costValue: 0 });
    expect(await f.balance("RETAIL-INVENTORY")).toBe(0.67);
    expect(await f.balance("RETAIL-COGS")).toBe(0.33);
    const scope = {
      companyId: w.companyId,
      locationId: f.mainId,
      from: new Date(0),
      to: new Date(Date.now() + 60_000),
    };
    expect((await getRetailDashboard(scope)).summary).toMatchObject({ revenue: 0, cogs: 0.33, gross_profit: -0.33 });
    expect((await getRetailVariantSalesReport(scope))[0]).toMatchObject({
      netRevenue: 0,
      netCost: 0.33,
      profit: -0.33,
    });
  }));

it("replays an ordinary retail return using its original unit cost after the catalog price changes", () =>
  withFactoryWorld(async (w) => {
    const f = await retailSackPosFixture(w);
    const supplierId = await w.one("SELECT id FROM suppliers WHERE company_id=$1", [w.companyId]);
    const ordinary = await postRetailSupplierPurchase(w.companyId, f.actor, {
      idempotencyKey: w.tag + "-ordinary",
      supplierId,
      locationId: f.mainId,
      invoiceReference: "Ordinary receipt",
      invoiceDate: await companyBusinessDate(w.companyId),
      lines: [{ rowNumber: 2, name: "Scarf", category: "Clothes", quantity: 2, costPrice: 1.75, sellingPrice: 5 }],
    });
    const variant = ordinary.items[0].variantId;
    const sold = await f.sell("ordinary-sale", variant, 2);
    expect(sold.status).toBe(201);
    const sale = sold.body.sale;
    const refund = () => f.refund(sale.id, sale.items[0].id, 2, true, "ordinary-return");
    const first = await refund();
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ refundAmount: 10, costValue: 3.5 });
    await w.q("UPDATE retail_product_variants SET cost=9 WHERE id=$1 AND company_id=$2", [variant, w.companyId]);
    const retry = await refund();
    expect(retry.status).toBe(200);
    expect(retry.body).toMatchObject({ returnId: first.body.returnId, refundAmount: 10, costValue: 3.5 });
    expect(await f.balance("RETAIL-INVENTORY")).toBe(3.5);
    expect(await f.balance("RETAIL-COGS")).toBe(0);
    const scope = {
      companyId: w.companyId,
      locationId: f.mainId,
      from: new Date(0),
      to: new Date(Date.now() + 60_000),
    };
    expect((await getRetailDashboard(scope)).summary).toMatchObject({ revenue: 0, cogs: 0, gross_profit: 0 });
    expect((await getRetailVariantSalesReport(scope))[0]).toMatchObject({ netRevenue: 0, netCost: 0, profit: 0 });
  }));
