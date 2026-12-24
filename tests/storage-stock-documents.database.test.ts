import { describe, expect, it } from "vitest";
import { getAllPurchasesForItem, getAllSalesForItem } from "../server/storage/stock-ops/item-history";
import { bulkDeleteStockItems, bulkGetStockItemsByIds } from "../server/storage/stock-ops/bulk-aliases";
import { createStockTransfer } from "../server/storage/stock-ops/createStockTransfer";
import {
  getStockAdjustmentByVoucherId,
  getStockTransferByVoucherId,
} from "../server/storage/stock-ops/lookups-by-voucher";
import { updateStockTransfer } from "../server/storage/stock-ops/updateStockTransfer";
import { markBarcodesAsPrinted } from "../server/storage/factory/barcodes";
import {
  archiveStockGroupAtLocation,
  deleteStockGroupLocationArchive,
  permanentlyDeleteStockGroupLocationArchive,
  restoreStockGroupLocationArchive,
} from "../server/storage/inventory/stockMovementStorage";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function stock(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const { companyId, locationId: yard } = w;
  const shop = await insert("locations", { company_id: companyId, code: `${w.tag}S`, name: "Shop" });
  const group = await insert("stock_groups", { company_id: companyId, code: `${w.tag}G`, name: "Shoes" });
  const item = (code: string, stock_group_id: number | null = null) =>
    insert("stock_items", { company_id: companyId, code: `${w.tag}${code}`, name: code, uom: "PCS", stock_group_id });
  const put = (stockItemId: number, quantity: number, rate: number) =>
    insert("inventory", {
      company_id: companyId,
      stock_item_id: stockItemId,
      location_id: yard,
      quantity,
      average_rate: rate,
      total_value: quantity * rate,
    });
  const voucher = (type: string, over: Record<string, unknown> = {}) =>
    insert("vouchers", {
      company_id: companyId,
      voucher_number: `${w.tag}${type}${Math.random()}`,
      voucher_type: type,
      voucher_date: "2026-03-01",
      total_amount: 0,
      ...over,
    });
  const balance = async (locationId: number) =>
    (
      await w.q<{ row: string }>(
        `SELECT s.name || ' ' || trim_scale(i.quantity) || ' ' || i.total_value AS row FROM inventory i
           JOIN stock_items s ON s.id = i.stock_item_id WHERE i.location_id = $1 AND i.quantity <> 0 ORDER BY 1`,
        [locationId]
      )
    ).map((row) => row.row);
  return { insert, companyId, yard, shop, group, item, put, voucher, balance };
}
type Line = Parameters<typeof updateStockTransfer>[3][number];

describe("stock transfers", () => {
  it("moves several articles, and an edit first undoes exactly what was moved", () =>
    withFactoryWorld(async (w) => {
      const { yard, shop, item, put, voucher, balance } = await stock(w);
      const [a, b] = [await item("A"), await item("B")];
      await put(a, 10, 3);
      await put(b, 5, 2);
      const id = await voucher("Stock Transfer");
      const line = (stockItemId: number, quantity: string): Line => ({
        sourceLocationId: yard,
        stockItemId,
        quantity,
        rate: "9",
      });
      await createStockTransfer(id, shop, "first", [line(b, "2"), line(a, "4")]);
      expect(await balance(shop)).toEqual(["A 4 12.00", "B 2 4.00"]);
      const moved = await getStockTransferByVoucherId(id);
      expect(moved?.items).toHaveLength(2);

      const transferId = moved?.id ?? 0;
      await updateStockTransfer(transferId, shop, "second", [line(b, "1"), line(a, "5")]);
      expect(await balance(shop)).toEqual(["A 5 15.00", "B 1 2.00"]);
      expect(await balance(yard)).toEqual(["A 5 15.00", "B 4 8.00"]);
      await expect(updateStockTransfer(transferId, shop, "", [])).rejects.toThrow(
        "No items provided for stock transfer update"
      );
      await w.q("UPDATE stock_transfer_items SET source_location_id = NULL WHERE transfer_id = $1", [transferId]);
      await expect(updateStockTransfer(transferId, shop, "", [line(a, "1")])).rejects.toThrow(
        "Cannot edit this stock transfer: 2 items missing source location data."
      );
      expect(await balance(shop)).toEqual(["A 5 15.00", "B 1 2.00"]);
    }));

  it("keeps a proposed transfer out of stock when it is made and changed", () =>
    withFactoryWorld(async (w) => {
      const { yard, shop, item, put, voucher, balance } = await stock(w);
      const a = await item("A");
      await put(a, 10, 3);
      const id = await voucher("Stock Transfer", { optional: true });
      const line = (quantity: string): Line => ({ sourceLocationId: yard, stockItemId: a, quantity, rate: "3" });
      await createStockTransfer(id, shop, "", [line("4")]);
      const transfer = await getStockTransferByVoucherId(id);
      const edited = await updateStockTransfer(transfer?.id ?? 0, shop, "less", [line("2")]);
      expect(edited.items.map((row) => Number(row.quantity))).toEqual([2]);
      expect([await balance(yard), await balance(shop)]).toEqual([["A 10 30.00"], []]);
    }));

  it("refuses an unknown voucher or transfer and an empty transfer", () =>
    withFactoryWorld(async (w) => {
      const { shop, voucher } = await stock(w);
      await expect(createStockTransfer(0, shop, "", [])).rejects.toThrow("Voucher 0 not found");
      const id = await voucher("Stock Transfer");
      await expect(createStockTransfer(id, shop, "", [])).rejects.toThrow("No items provided for stock transfer");
      await expect(updateStockTransfer(0, shop, "", [])).rejects.toThrow("Stock transfer 0 not found");
      expect(await getStockTransferByVoucherId(id)).toBeNull();
      expect(await getStockAdjustmentByVoucherId(id)).toBeNull();
    }));
});

describe("history of an article", () => {
  it("lists purchases and sales within the asked days", () =>
    withFactoryWorld(async (w) => {
      const { insert, companyId, item, voucher, yard } = await stock(w);
      const a = await item("A");
      const supplier = await insert("suppliers", {
        company_id: companyId,
        code: w.tag,
        legal_name: "Euro",
        email: `${w.tag}@example.test`,
      });
      const container = await insert("containers", {
        company_id: companyId,
        supplier_id: supplier,
        container_number: w.tag,
        import_date: "2026-03-01",
      });
      const order = await insert("purchase_orders", {
        company_id: companyId,
        supplier_id: supplier,
        container_id: container,
        po_number: `${w.tag}PO`,
        created_at: "2026-03-01T08:00:00Z",
      });
      await insert("po_line_items", {
        po_id: order,
        stock_item_id: a,
        item_name: "A",
        quantity: 3,
        rate: 2,
        line_total: 6,
      });
      const sale = await voucher("Sales", { location_id: yard });
      await insert("sales_items", {
        voucher_id: sale,
        stock_item_id: a,
        quantity: 1,
        cost_price: 2,
        selling_price: 5,
        total_cost: 2,
        total_sales: 5,
        profit: 3,
      });
      for (const [from, to, count] of [
        [undefined, undefined, 1],
        ["2026-03-01", "2026-03-01", 1],
        ["2026-03-02", undefined, 0],
        [undefined, "2026-02-28", 0],
      ] as const) {
        expect(await getAllPurchasesForItem(a, companyId, from, to)).toHaveLength(count);
        expect(await getAllSalesForItem(a, companyId, from, to)).toHaveLength(count);
      }
      expect(await getAllPurchasesForItem(a, companyId)).toMatchObject([{ supplierName: "Euro", quantity: "3.000" }]);
    }));
});

describe("archiving a stock group at a location", () => {
  it("takes the stock out, gives it back once and refuses a deleted archive", () =>
    withFactoryWorld(async (w) => {
      const { companyId, yard, group, item, put, balance } = await stock(w);
      const shoes = await item("Shoes", group);
      const loose = await item("Loose");
      await put(shoes, 4, 5);
      await put(loose, 2, 1);
      const archive = (stockGroupId: number | null, locationId = yard) =>
        archiveStockGroupAtLocation(companyId, locationId, stockGroupId, w.userId);
      await expect(archive(0)).rejects.toThrow("Stock group not found");
      await expect(archive(group, 0)).rejects.toThrow("Location not found");

      const first = await archive(group);
      expect(await balance(yard)).toEqual(["Loose 2 2.00"]);
      await restoreStockGroupLocationArchive(first.id, companyId);
      expect(await balance(yard)).toEqual(["Loose 2 2.00", "Shoes 4 20.00"]);
      await expect(restoreStockGroupLocationArchive(first.id, companyId)).rejects.toThrow("already been restored");

      const second = await archive(null);
      expect(second.stockGroupName).toBe("Uncategorized");
      expect(await balance(yard)).toEqual(["Shoes 4 20.00"]);
      await deleteStockGroupLocationArchive(second.id, companyId);
      await expect(restoreStockGroupLocationArchive(second.id, companyId)).rejects.toThrow("Archive has been deleted");
      await permanentlyDeleteStockGroupLocationArchive(second.id, companyId);
      await expect(permanentlyDeleteStockGroupLocationArchive(second.id, companyId)).rejects.toThrow(
        "Archive not found"
      );
      await expect(deleteStockGroupLocationArchive(second.id, companyId)).rejects.toThrow("Archive not found");
      await w.q("UPDATE stock_items SET deleted_at = now() WHERE id = $1", [loose]);
      await expect(archive(null)).rejects.toThrow("No stock items found in this stock group");
    }));
  it("does nothing for an empty selection", async () => {
    expect(await bulkGetStockItemsByIds([], 1)).toEqual([]);
    expect(await markBarcodesAsPrinted([], 1)).toBe(0);
    await expect(bulkDeleteStockItems([])).resolves.toBeUndefined();
  });
});
