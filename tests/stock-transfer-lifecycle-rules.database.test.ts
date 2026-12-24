import { describe, expect, it } from "vitest";
import {
  aggregateSourceStockRequirements,
  normalizeItems,
  positiveInteger,
} from "../server/services/stock-transfer-lifecycle/aggregateSourceStockRequirements";
import {
  finalizeOptionalStockTransfer,
  finalizeStockTransferByTransferId,
  reopenStockTransferAsDraft,
  saveStockTransferLifecycle,
} from "../server/services/stock-transfer-lifecycle/stockTransferLifecycle";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld, type ReportWorld } from "./helpers/reportCaseWorld";

/** Yard holds 10 of an item worth 50; a draft moves 4 of it to the shop. */
async function draftTransfer(w: ReportWorld) {
  const insert = rowInserter(w.one);
  const shop = await insert("locations", { company_id: w.companyId, code: `${w.tag}S`, name: "Shop" });
  const item = await insert("stock_items", { company_id: w.companyId, code: `${w.tag}I`, name: "Shirts", uom: "KG" });
  await insert("inventory", {
    company_id: w.companyId,
    location_id: w.locationId,
    stock_item_id: item,
    quantity: 10,
    average_rate: 5,
    total_value: 50,
  });
  const voucherId = await w.voucher("Stock Transfer", "2026-01-10", { optional: true });
  const transferId = await insert("stock_transfer_vouchers", {
    voucher_id: voucherId,
    source_location_id: w.locationId,
    destination_location_id: shop,
  });
  const line = (over: object = {}) =>
    insert("stock_transfer_items", {
      transfer_id: transferId,
      stock_item_id: item,
      source_location_id: w.locationId,
      quantity: 4,
      rate: 5,
      total_amount: 20,
      ...over,
    });
  const stock = async () =>
    Object.fromEntries(
      (
        await w.q<{ location_id: number; quantity: string; total_value: string }>(
          "SELECT location_id, quantity, total_value FROM inventory WHERE company_id = $1",
          [w.companyId]
        )
      ).map((row) => [row.location_id === shop ? "shop" : "yard", [Number(row.quantity), Number(row.total_value)]])
    );
  const flags = async () =>
    (
      await w.q(
        `SELECT v.optional, v.voucher_date::text AS date, v.description, t.inventory_applied AS applied
           FROM vouchers v JOIN stock_transfer_vouchers t ON t.voucher_id = v.id WHERE v.id = $1`,
        [voucherId]
      )
    )[0];
  /** Run one refused change and put the world back as it was. */
  const refused = async (change: () => Promise<unknown>, action: () => Promise<unknown>, message: string) => {
    await w.q("SAVEPOINT attempt");
    await change();
    await expect(action()).rejects.toThrow(message);
    await w.q("ROLLBACK TO SAVEPOINT attempt");
  };
  return { shop, item, voucherId, transferId, line, stock, flags, refused, insert };
}

describe("moving a stock transfer between draft and posted", () => {
  it("posts once, answers a repeat without moving stock and reopens it exactly", async () => {
    await withReportWorld(async (w) => {
      const t = await draftTransfer(w);
      await t.line();
      expect(await finalizeStockTransferByTransferId(w.companyId, t.transferId)).toMatchObject({
        transition: "post",
        totalAmount: "20.00",
        optional: false,
        inventoryApplied: true,
      });
      expect(await t.stock()).toEqual({ yard: [6, 30], shop: [4, 20] });
      expect(await finalizeOptionalStockTransfer(w.companyId, t.voucherId)).toMatchObject({ transition: "no-op" });
      expect(await t.stock()).toEqual({ yard: [6, 30], shop: [4, 20] });

      const reopened = await reopenStockTransferAsDraft(w.companyId, t.voucherId, {
        voucherDate: "2026-01-12",
        description: "Recount first",
      });
      expect(reopened).toMatchObject({ transition: "unpost", optional: true, inventoryApplied: false });
      expect(await t.stock()).toEqual({ yard: [10, 50], shop: [0, 0] });
      expect(await t.flags()).toEqual({
        optional: true,
        applied: false,
        date: "2026-01-12",
        description: "Recount first",
      });
      expect(await reopenStockTransferAsDraft(w.companyId, t.voucherId)).toMatchObject({ transition: "no-op" });
      expect(await t.flags()).toMatchObject({ date: "2026-01-12", description: "Recount first" });
    });
  });

  it("repairs only the flag when the stock had already moved, and uses the header source for old lines", async () => {
    await withReportWorld(async (w) => {
      const t = await draftTransfer(w);
      await t.line({ source_location_id: null });
      await w.q("UPDATE stock_transfer_vouchers SET inventory_applied = true WHERE id = $1", [t.transferId]);
      expect(await finalizeOptionalStockTransfer(w.companyId, t.voucherId)).toMatchObject({ transition: "recover" });
      expect(await t.stock()).toEqual({ yard: [10, 50] });
      expect(await t.flags()).toMatchObject({ optional: false, applied: true });
    });
  });

  it("saves a draft, a posted edit, an unposting edit and a first posting", async () => {
    await withReportWorld(async (w) => {
      const t = await draftTransfer(w);
      const save = (quantity: number, over: object = {}) =>
        saveStockTransferLifecycle({
          companyId: w.companyId,
          transferId: t.transferId,
          destinationLocationId: t.shop,
          notes: "",
          items: [{ stockItemId: t.item, sourceLocationId: w.locationId, quantity, rate: 5 }],
          ...over,
        });
      const optional = (value: boolean) => w.q("UPDATE vouchers SET optional = $1 WHERE id = $2", [value, t.voucherId]);

      expect(await save(2, { voucherDate: "2026-01-15" })).toMatchObject({
        transition: "draft-edit",
        totalAmount: "10.00",
      });
      expect(await t.stock()).toEqual({ yard: [10, 50] });
      const drafted = await t.flags();
      expect(drafted).toMatchObject({ date: "2026-01-15", applied: false });
      expect(String(drafted.description)).toContain("Yard");

      await optional(false);
      expect(await save(3, { notes: "  Rush  " })).toMatchObject({ transition: "post" });
      expect(await t.stock()).toEqual({ yard: [7, 35], shop: [3, 15] });
      expect(await t.flags()).toMatchObject({ description: "Rush", applied: true, date: "2026-01-15" });

      expect(await save(5)).toMatchObject({ transition: "posted-edit", totalAmount: "25.00" });
      expect(await t.stock()).toEqual({ yard: [5, 25], shop: [5, 25] });

      await optional(true);
      expect(await save(1)).toMatchObject({ transition: "unpost", inventoryApplied: false });
      expect(await t.stock()).toEqual({ yard: [10, 50], shop: [0, 0] });
    });
  });

  it("refuses unknown, foreign, deleted, empty and non-transfer vouchers without touching stock", async () => {
    await withReportWorld(async (w) => {
      const t = await draftTransfer(w);
      const other = await w.otherCompany();
      const finalize = (company = w.companyId, voucher = t.voucherId) =>
        finalizeOptionalStockTransfer(company, voucher);
      const reopen = (company = w.companyId, voucher = t.voucherId) => reopenStockTransferAsDraft(company, voucher);
      const save = (company = w.companyId, transfer = t.transferId, over: object = {}) =>
        saveStockTransferLifecycle({
          companyId: company,
          transferId: transfer,
          destinationLocationId: t.shop,
          notes: "",
          items: [{ stockItemId: t.item, sourceLocationId: w.locationId, quantity: 1, rate: 5 }],
          ...over,
        });
      const unchanged = async () => undefined;
      const missing = 2_000_000_000;
      await t.refused(unchanged, () => finalize(), "Stock transfer has no items");
      await t.line();
      await t.refused(unchanged, () => finalize(w.companyId, missing), "Stock transfer not found");
      await t.refused(
        unchanged,
        () => finalizeStockTransferByTransferId(w.companyId, missing),
        "Stock transfer not found"
      );
      await t.refused(unchanged, () => reopen(w.companyId, missing), "Stock transfer not found");
      await t.refused(unchanged, () => save(w.companyId, missing), "Stock transfer not found");
      for (const action of [finalize, reopen, save]) {
        await t.refused(unchanged, () => action(other), "belongs to a different company");
        await t.refused(
          () => w.q("UPDATE vouchers SET voucher_type = 'Journal' WHERE id = $1", [t.voucherId]),
          () => action(),
          "Voucher is not a stock transfer"
        );
        await t.refused(
          () => w.q("UPDATE vouchers SET deleted_at = now() WHERE id = $1", [t.voucherId]),
          () => action(),
          "Deleted stock transfers cannot be"
        );
      }
      const foreignPlace = await t.insert("locations", { company_id: other, code: `${w.tag}F`, name: "Foreign" });
      await t.refused(
        unchanged,
        () => save(w.companyId, t.transferId, { destinationLocationId: foreignPlace }),
        "do not belong to the current company"
      );
      await t.refused(
        () => w.q("UPDATE stock_items SET active = false WHERE id = $1", [t.item]),
        () => finalize(),
        "One or more stock items do not belong to the current company or are inactive"
      );
      await t.refused(
        async () => {
          await w.q("UPDATE stock_transfer_items SET source_location_id = NULL WHERE transfer_id = $1", [t.transferId]);
          await w.q("UPDATE stock_transfer_vouchers SET source_location_id = NULL WHERE id = $1", [t.transferId]);
        },
        () => finalize(),
        "is missing its source location"
      );
      expect(await t.stock()).toEqual({ yard: [10, 50] });
    });
  });
});

describe("sending more than is on hand", () => {
  it("lets the source go short instead of blocking the transfer", async () => {
    await withReportWorld(async (w) => {
      const t = await draftTransfer(w);
      await t.line({ quantity: 11, total_amount: 55 });
      expect(await finalizeOptionalStockTransfer(w.companyId, t.voucherId)).toMatchObject({ transition: "post" });
      const { yard, shop } = await t.stock();
      expect([yard[0], shop[0]]).toEqual([-1, 11]);
      expect(yard[1] + shop[1]).toBe(50);
    });
  });
});

describe("the lines of a stock transfer", () => {
  const line = (over: object = {}) => ({ stockItemId: 1, sourceLocationId: 2, quantity: 2, rate: 10, ...over });

  it("joins the same item from the same place at the exact combined rate, in a fixed order", () => {
    const rows = [line({ sourceLocationId: 3 }), line({ stockItemId: 5 }), line(), line({ quantity: 6, rate: 2 })];
    expect(normalizeItems(rows, 9)).toEqual([
      line({ quantity: 8, rate: 4 }),
      line({ stockItemId: 5 }),
      line({ sourceLocationId: 3 }),
    ]);
    expect(
      aggregateSourceStockRequirements(rows).map((row) => [row.sourceLocationId, row.stockItemId, row.quantity])
    ).toEqual([
      [2, 1, 8],
      [2, 5, 2],
      [3, 1, 2],
    ]);
  });

  it.each([
    [[], "At least one stock transfer item is required"],
    [[line({ sourceLocationId: 9 })], "Source and destination locations must be different"],
    [[line({ quantity: 0 })], "Transfer quantity must be greater than zero"],
    [[line({ quantity: Number.NaN })], "Transfer quantity must be greater than zero"],
    [[line({ rate: -1 })], "Transfer rate cannot be negative"],
    [[line({ rate: Number.NaN })], "Transfer rate cannot be negative"],
    [[line({ stockItemId: 1.5 })], "Stock item ID must be a positive integer"],
    [[line({ sourceLocationId: 0 })], "Source location ID must be a positive integer"],
  ])("refuses bad lines (case %#)", (rows, message) => {
    expect(() => normalizeItems(rows, 9)).toThrow(message);
    expect(positiveInteger("7", "Number")).toBe(7);
  });
});
