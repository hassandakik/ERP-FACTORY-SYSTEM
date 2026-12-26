/** Stock maintenance: bulk item edits, container purchases removed with their vouchers, and approval workbooks. */
import { afterEach, expect, it, vi } from "vitest";

import { db, type DbTransaction } from "../server/db";
import { storage } from "../server/storage";
import { deleteVoucher } from "../server/storage/accounting/voucher-writes";
import { insertPurchaseOrderWithLines } from "../server/storage/containers-store/insertPurchaseOrderWithLines";
import { offloadContainer } from "../server/storage/containers-store/offload";
import { deletePurchaseOrder } from "../server/storage/containers-store/purchase-orders";
import { applyContainerChargeDeltaTx } from "../server/services/containers/offload-lifecycle/charge-voucher-sync";
import { bulkMergeStockItems } from "../server/services/stockItems/stockItemBulkMerge";
import { bulkAssignStockItemCategory, bulkRenameStockItems } from "../server/services/stockItems/stockItemBulkWrites";
import { whileFailing } from "./helpers/money99aRoute";
import { ledgerOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
type World = FactoryWorld & { s: Awaited<ReturnType<typeof stockRows>> };
const erp = <T>(work: (w: World) => Promise<T>) =>
  withFactoryWorld(async (w) => work(Object.assign(w, { s: await stockRows(w) })), { companyType: "erp" });
afterEach(() => vi.unstubAllEnvs());

async function purchase(w: World, over: Row = {}) {
  const supplier = await w.s.supplier();
  const container = await w.s.container({ supplier_id: supplier });
  const order = await w.s.insert("purchase_orders", {
    company_id: w.companyId,
    container_id: container,
    supplier_id: supplier,
    po_number: `${w.tag}PO`,
    currency: "USD",
    items_total: "100",
    ...over,
  });
  const [{ number }] = await w.q<{ number: string }>("SELECT container_number AS number FROM containers WHERE id=$1", [
    container,
  ]);
  return { supplier, container, order, number };
}

it("deleting the purchase voucher of a container's only order removes the container and its charge vouchers", async () => {
  await erp(async (w) => {
    const voucher = await voucherOf(w, []);
    const p = await purchase(w, { voucher_id: voucher });
    const charge = await voucherOf(w, [], { voucher_number: `CHARGE-${p.number}-DUTY` });
    await deleteVoucher(voucher, { userId: w.userId, username: w.username });
    expect(await w.q("SELECT id FROM containers WHERE id=$1", [p.container])).toEqual([]);
    expect(await w.q("SELECT id FROM vouchers WHERE id=ANY($1) AND deleted_at IS NULL", [[voucher, charge]])).toEqual(
      []
    );
  });
});

it("deleting a container's last order retires its purchase voucher and the container's charge vouchers", async () => {
  await erp(async (w) => {
    const voucher = await voucherOf(w, []);
    const p = await purchase(w, { voucher_id: voucher });
    const charge = await voucherOf(w, [], { description: `Duty - Container ${p.number}` });
    const other = await voucherOf(w, [], { description: "Rent" });
    await deletePurchaseOrder(p.order, { userId: w.userId, username: w.username });
    expect(
      await w.q("SELECT id FROM vouchers WHERE id=ANY($1) AND deleted_at IS NULL", [[voucher, charge, other]])
    ).toEqual([{ id: other }]);
  });
});

it("a kwacha purchase is stored only with all its lines and totals that agree", async () => {
  await erp(async (w) => {
    const p = await purchase(w);
    const stockItemId = await w.s.item("Shirts");
    const order = {
      companyId: w.companyId,
      containerId: p.container,
      supplierId: p.supplier,
      poNumber: `${w.tag}Z`,
      currency: "ZMW",
      nativeLineCount: 1,
      nativeItemsTotal: "250",
      itemsTotal: "10",
      historicalExchangeRate: "24",
      historicalRateDate: "2026-05-04",
      nativeFreight: "0",
      nativeSurcharge: "0",
      nativeFumigation: "0",
      nativeDocumentCharges: "0",
      nativeDiscount: "0",
      nativeOtherCharges: "0",
    };
    const line = {
      stockItemId,
      itemName: "Shirts",
      quantity: "1",
      rate: "10",
      lineTotal: "10",
      nativeRate: "240",
      nativeLineTotal: "240",
    };
    const store = (lines: (typeof line)[]) =>
      inTx((tx) =>
        insertPurchaseOrderWithLines(tx, order as Parameters<typeof insertPurchaseOrderWithLines>[1], lines)
      );
    await expect(store([])).rejects.toThrow("Native purchase line set is incomplete");
    await expect(store([line])).rejects.toThrow("Native PO line values do not reconcile to stored historic USD costs");
    expect(await w.q("SELECT id FROM purchase_orders WHERE po_number=$1", [`${w.tag}Z`])).toEqual([]);
  });
});

it("an extra offload charge cannot credit a missing account or an expense account", async () => {
  await erp(async (w) => {
    const p = await purchase(w);
    const stock_item_id = await w.s.item("Shirts");
    const line = { po_id: p.order, stock_item_id, item_name: "Shirts", quantity: "10", rate: "10", line_total: "100" };
    await w.s.insert("po_line_items", line);
    const expense = await ledgerOf(w, "FUEL", "Direct Expense", { name: "Fuel" });
    const offload = (ledgerAccountId: number) =>
      offloadContainer(p.container, w.locationId, "0", null, "0", null, null, "0", "0", null, [
        { description: "Fuel", amount: 5, ledgerAccountId },
      ]);
    await expect(offload(expense)).rejects.toThrow('cannot credit the "Fuel" account (type: Direct Expense).');
    await expect(offload(-1)).rejects.toThrow(/deleted or non-existent ledger account|-1/);
    expect(await w.q("SELECT id FROM container_offloads WHERE container_id=$1", [p.container])).toEqual([]);
  });
});

it("a charge changed on a suspended offload is recorded on its line, not in stock", async () => {
  await erp(async (w) => {
    const p = await purchase(w);
    await w.q("UPDATE containers SET status='OFFLOADED' WHERE id=$1", [p.container]);
    const stock_item_id = await w.s.item("Shirts");
    const offload_id = await w.s.insert("container_offloads", {
      container_id: p.container,
      location_id: w.locationId,
      total_bales: "10",
      total_charges: "0",
      additional_cost_per_bale: "0",
      optional: true,
    });
    await w.s.insert("container_offload_items", {
      offload_id,
      stock_item_id,
      quantity: "10",
      rate: "10",
      total_value: "100",
      value_moved: "100",
    });
    await inTx((tx) =>
      applyContainerChargeDeltaTx(tx, {
        companyId: w.companyId,
        containerNumber: p.number,
        prefix: "DUTY",
        chargeDelta: "20",
      })
    );
    const [line] = await w.q(
      "SELECT total_value::float8 AS total, value_moved::float8 AS moved FROM container_offload_items WHERE offload_id=$1",
      [offload_id]
    );
    expect(line).toEqual({ total: 120, moved: 120 });
    expect(await w.s.balance(w.locationId, stock_item_id)).toBeUndefined();
  });
});

it("a rename or merge the database refuses is reported and leaves the item as it was", async () => {
  await erp(async (w) => {
    const item = await w.s.item("Old shirts");
    const kept = await w.s.item("Shirts");
    const [{ code }] = await w.q<{ code: string }>("SELECT code FROM stock_items WHERE id=$1", [item]);
    const [{ code: keepCode }] = await w.q<{ code: string }>("SELECT code FROM stock_items WHERE id=$1", [kept]);
    const captureSource = { session: {}, headers: {}, query: {}, body: {} } as Parameters<
      typeof bulkRenameStockItems
    >[0]["captureSource"];
    const rename = await whileFailing(w, /update "stock_items"/, () =>
      bulkRenameStockItems({
        companyId: w.companyId,
        body: { findText: "Old", replaceWith: "New", itemIds: [item] },
        captureSource,
      })
    );
    expect(rename).toMatchObject({ failures: [{ id: item, name: "Old shirts" }] });
    const merge = await whileFailing(w, /update "stock_items"/, () =>
      bulkMergeStockItems({ companyId: w.companyId, userId: w.userId, pairs: [{ oldCode: code, keepCode }] })
    );
    expect(merge.results).toEqual([expect.objectContaining({ oldCode: code, status: "error" })]);
    expect(await w.q("SELECT name, active FROM stock_items WHERE id=$1", [item])).toEqual([
      { name: "Old shirts", active: true },
    ]);

    vi.stubEnv("OFFLINE_PC_LOCAL_MODE", "entry");
    await expect(
      bulkAssignStockItemCategory({ companyId: w.companyId, rawIds: [item], rawCategoryId: "7", captureSource })
    ).rejects.toThrow();
    expect(await w.q("SELECT category_id FROM stock_items WHERE id=$1", [item])).toEqual([{ category_id: null }]);
  });
});

it("a name upload is limited to 5,000 rows and answers an error when it cannot be stored", async () => {
  await erp(async (w) => {
    await w.s.item("Shirts");
    const [{ code }] = await w.q<{ code: string }>("SELECT code FROM stock_items WHERE company_id=$1", [w.companyId]);
    const upload = (rows: unknown[]) => w.agent.post("/api/stock-items/update-names-by-code").send({ rows });
    const many = await upload(Array.from({ length: 5001 }, () => ({})));
    expect([many.status, many.body.message]).toEqual([400, "A maximum of 5,000 rows can be updated at once"]);
    const failed = await whileFailing(w, /update "stock_items"/, () => upload([{ code, newName: "Trousers" }]));
    expect(failed.status).toBe(500);
    expect(await w.q("SELECT name FROM stock_items WHERE company_id=$1", [w.companyId])).toEqual([{ name: "Shirts" }]);
  });
});

it("places, groups and codes are saved through storage", async () => {
  await erp(async (w) => {
    const item = await w.s.item("Shirts");
    const group = await w.s.insert("stock_groups", { company_id: w.companyId, code: `${w.tag}G`, name: "Old" });
    expect((await storage.updateLocation(w.locationId, { name: "Main shop" })).name).toBe("Main shop");
    expect((await storage.updateStockGroup(group, { name: "Summer" })).name).toBe("Summer");
    const aliasCode = `${w.tag}ALIAS`;
    await storage.createStockItemCodeAlias({ companyId: w.companyId, stockItemId: item, aliasCode });
    expect((await storage.getStockItemByCodeOrAlias(aliasCode, w.companyId))?.id).toBe(item);
  });
});
