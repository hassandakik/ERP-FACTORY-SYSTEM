/** Stock adjustment and transfer documents: what is refused, and what a delete gives back. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { deleteStockAdjustmentVoucher } from "../server/services/stockAdjustmentDeletion";
import { deleteStockTransferVoucher } from "../server/services/stock-transfer-deletion/stockTransferDeletion";
import { DAY, failStatements, stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";

afterEach(() => vi.restoreAllMocks());

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });
const URL = "/api/stock-adjustments";

async function shelf(w: FactoryWorld) {
  const s = await stockRows(w);
  const shirts = await s.item("Shirts");
  await s.hold(w.locationId, shirts, "10", "2", "20");
  const otherCompany = await s.insert("companies", { code: `${w.tag}O`, name: "Other" });
  return { ...s, shirts, otherCompany };
}

/** An applied transfer of 4 shirts at 2 each from the yard to a shop that holds them. */
async function moved(w: FactoryWorld, line: Record<string, unknown> = {}, header: Record<string, unknown> = {}) {
  const s = await shelf(w);
  const shop = await s.place("Shop");
  await s.hold(shop, s.shirts, "4", "2", "8");
  const voucher_id = await s.voucher("Stock Transfer", { total_amount: "8" });
  const transfer_id = await s.insert("stock_transfer_vouchers", {
    voucher_id,
    source_location_id: w.locationId,
    destination_location_id: shop,
    inventory_applied: true,
    ...header,
  });
  await s.insert("stock_transfer_items", {
    transfer_id,
    stock_item_id: s.shirts,
    source_location_id: w.locationId,
    quantity: "4",
    rate: "2",
    total_amount: "8",
    ...line,
  });
  return { ...s, shop, voucher_id };
}

describe("deleting a stock adjustment", () => {
  it("is refused for an unknown, foreign, imported or incomplete document and moves nothing", () =>
    erp(async (w) => {
      const s = await shelf(w);
      const remove = (voucherId: number, companyId = w.companyId) =>
        deleteStockAdjustmentVoucher({ companyId, voucherId });
      const line = { item: s.shirts, quantity: "3", rate: "2", total: "6" };
      const made = await s.adjustment("Production", line);
      const imported = await s.adjustment("Production", line, { voucher_number: "MIG-1" });
      const empty = await s.adjustment("Production", { ...line, quantity: "0" });
      const bare = await s.voucher("Production");
      const cases: [() => Promise<unknown>, string, number][] = [
        [() => remove(made.voucher_id, 0), "COMPANY_REQUIRED", 400],
        [() => remove(Number.NaN), "VOUCHER_ID_INVALID", 400],
        [() => remove(MISSING_ID), "VOUCHER_NOT_FOUND", 404],
        [() => remove(made.voucher_id, s.otherCompany), "VOUCHER_COMPANY_MISMATCH", 403],
        [() => remove(imported.voucher_id), "MIGRATED_VOUCHER_READONLY", 403],
        [() => remove(bare), "STOCK_ADJUSTMENT_NOT_FOUND", 404],
        [() => remove(empty.voucher_id), "STOCK_ADJUSTMENT_ITEM_INVALID", 409],
      ];
      for (const [attempt, code, status] of cases)
        await expect(attempt(), code).rejects.toMatchObject({ code, status });
      expect(await s.balance(w.locationId, s.shirts)).toMatchObject({ quantity: 10, value: 20 });
    }));

  it("gives back what a consumption issued, once", () =>
    erp(async (w) => {
      const s = await shelf(w);
      const used = await s.adjustment("Consumption", { item: s.shirts, quantity: "-3", rate: "2", total: "6" });
      const remove = () => deleteStockAdjustmentVoucher({ companyId: w.companyId, voucherId: used.voucher_id });
      expect(await remove()).toMatchObject({ replayed: false, reversedInventory: true });
      expect(await s.balance(w.locationId, s.shirts)).toMatchObject({ quantity: 13, value: 26 });
      expect(await remove()).toMatchObject({ replayed: true, reversedInventory: false });
      expect(await s.balance(w.locationId, s.shirts)).toMatchObject({ quantity: 13, value: 26 });
    }));
});

describe("deleting a stock transfer", () => {
  it("is refused for an unknown, foreign, imported or other document", () =>
    erp(async (w) => {
      const s = await shelf(w);
      const remove = (voucherId: number, companyId = w.companyId) =>
        deleteStockTransferVoucher({ companyId, voucherId });
      const plain = await s.voucher("Stock Transfer");
      const imported = await s.voucher("Stock Transfer", { voucher_number: "MIG-2" });
      const journal = await s.voucher("Journal");
      const cases: [() => Promise<unknown>, string, number][] = [
        [() => remove(plain, 0), "COMPANY_REQUIRED", 400],
        [() => remove(0), "VOUCHER_ID_INVALID", 400],
        [() => remove(MISSING_ID), "VOUCHER_NOT_FOUND", 404],
        [() => remove(plain, s.otherCompany), "VOUCHER_COMPANY_MISMATCH", 403],
        [() => remove(journal), "NOT_STOCK_TRANSFER", 400],
        [() => remove(imported), "MIGRATED_VOUCHER_READONLY", 403],
      ];
      for (const [attempt, code, status] of cases)
        await expect(attempt(), code).rejects.toMatchObject({ code, status });
    }));

  it("is refused when a line has no usable quantity or no source", () =>
    erp(async (w) => {
      const bad = await moved(w, { quantity: "NaN" });
      const remove = (voucherId: number) => deleteStockTransferVoucher({ companyId: w.companyId, voucherId });
      await expect(remove(bad.voucher_id)).rejects.toMatchObject({ code: "STOCK_TRANSFER_ITEM_INVALID", status: 409 });
      expect(await bad.balance(bad.shop, bad.shirts)).toMatchObject({ quantity: 4, value: 8 });
      const nowhere = await sourceless(w);
      await expect(remove(nowhere)).rejects.toMatchObject({ code: "STOCK_TRANSFER_SOURCE_MISSING", status: 409 });
    }));

  it("returns the stock and retires the voucher of the other company with it", () =>
    erp(async (w) => {
      const s = await moved(w);
      const other = await s.voucher("Journal", { company_id: s.otherCompany });
      const ledger = await s.account("IC", "Current Asset");
      await s.insert("inter_company_transfers", {
        from_company_id: w.companyId,
        to_company_id: s.otherCompany,
        from_ledger_account_id: ledger,
        to_ledger_account_id: ledger,
        from_voucher_id: s.voucher_id,
        to_voucher_id: other,
        amount: "8",
        transfer_date: DAY,
        transfer_type: "stock",
      });
      const done = await deleteStockTransferVoucher({ companyId: w.companyId, voucherId: s.voucher_id });
      expect(done).toMatchObject({ replayed: false, reversedInventory: true });
      expect(await s.balance(w.locationId, s.shirts)).toMatchObject({ quantity: 14, value: 28 });
      expect(await s.balance(s.shop, s.shirts)).toMatchObject({ quantity: 0, value: 0 });
      const left = "SELECT (deleted_at IS NOT NULL) AS gone FROM vouchers WHERE id = ANY($1::int[])";
      expect(await w.q(left, [[s.voucher_id, other]])).toEqual([{ gone: true }, { gone: true }]);
      expect(await w.q("SELECT id FROM inter_company_transfers WHERE to_voucher_id = $1", [other])).toEqual([]);
    }));
});

/** A second applied transfer whose line and header both miss their source. */
async function sourceless(w: FactoryWorld) {
  const s = await stockRows(w);
  const item = await s.item("Hats", { code: `${w.tag}HATS` });
  const voucher_id = await s.insert("vouchers", {
    company_id: w.companyId,
    voucher_number: `${w.tag}-NOSRC`,
    voucher_type: "Stock Transfer",
    voucher_date: DAY,
    total_amount: "0",
  });
  const transfer_id = await s.insert("stock_transfer_vouchers", {
    voucher_id,
    destination_location_id: w.locationId,
    inventory_applied: true,
  });
  await s.insert("stock_transfer_items", {
    transfer_id,
    stock_item_id: item,
    quantity: "1",
    rate: "1",
    total_amount: "1",
  });
  return voucher_id;
}

describe("saving a stock adjustment", () => {
  it("names what is missing or wrong before any stock moves", () =>
    erp(async (w) => {
      const s = await shelf(w);
      const items = [{ stockItemId: s.shirts, quantity: 1, rate: 2 }];
      const good = { locationId: w.locationId, adjustmentType: "Production", items };
      const voucher = { voucherDate: DAY };
      const foreignPlace = await s.insert("locations", { company_id: s.otherCompany, code: `${w.tag}F`, name: "F" });
      const journal = await s.voucher("Journal");
      const own = await s.voucher("Production");
      await expectReplies(w, [
        ["post", URL, good, 400, "Voucher ID is required"],
        ["post", URL, { ...good, voucher, locationId: "x" }, 400, "Location is required"],
        ["post", URL, { ...good, voucher, adjustmentType: "Gift" }, 400, /Adjustment type must be/],
        ["post", URL, { ...good, voucher, items: [] }, 400, "Items are required"],
        ["post", URL, { ...good, voucher: {} }, 400],
        ["post", URL, { ...good, voucher, locationId: MISSING_ID }, 404, "Location not found"],
        ["post", URL, { ...good, voucher, locationId: foreignPlace }, 403, /must belong to the selected company/],
        ["post", URL, { ...good, voucherId: MISSING_ID }, 404, "Voucher not found"],
        ["post", URL, { ...good, voucherId: own, locationId: MISSING_ID }, 404, "Location not found"],
        [
          "post",
          URL,
          { ...good, voucherId: own, locationId: foreignPlace },
          403,
          /must belong to the selected company/,
        ],
        ["post", URL, { ...good, voucherId: journal }, 400, "Voucher is not a stock adjustment voucher"],
      ]);
      for (const [line, message] of [
        [{ stockItemId: "x", quantity: 1 }, /Stock item ID is required for item 1/],
        [{ stockItemId: s.shirts, quantity: 0 }, /Quantity cannot be zero for item 1/],
        [{ stockItemId: s.shirts, quantity: 1, rate: -1 }, /Rate must be a non-negative number for item 1/],
      ] as const) {
        const refused = await w.agent.post(URL).send({ ...good, voucher, items: [line] });
        expect(refused.status).toBeGreaterThanOrEqual(400);
        expect(refused.text).toMatch(message);
      }
      await w.q("UPDATE companies SET base_currency = 'EURO' WHERE id = $1", [w.companyId]);
      await expectReplies(w, [
        ["post", URL, { ...good, voucher }, 400, "Unsupported voucher currency: EURO"],
        ["post", URL, { ...good, voucherId: own }, 400, "Unsupported voucher currency: EURO"],
      ]);
      expect(await s.balance(w.locationId, s.shirts)).toMatchObject({ quantity: 10, value: 20 });
    }));

  it("removes the empty voucher when the lines cannot be stored, and refuses a second save on one voucher", () =>
    erp(async (w) => {
      const s = await shelf(w);
      const own = await s.voucher("Production");
      const body = {
        locationId: w.locationId,
        adjustmentType: "Production",
        items: [{ stockItemId: s.shirts, quantity: 1, rate: 2 }],
      };
      await w.q("SAVEPOINT before_fault");
      const recover = failStatements(w, /insert into "stock_adjustment_(vouchers|items)"/i);
      expect((await w.agent.post(URL).send({ ...body, voucherId: own })).status).toBeGreaterThanOrEqual(400);
      recover();
      const shell = await w.q("SELECT id FROM vouchers WHERE id = $1 AND deleted_at IS NULL", [own]);
      expect(shell).toEqual([]);
      const next = await s.voucher("Production");
      const saved = await ok(w, "post", URL, { ...body, voucherId: next }, 201);
      await expectReplies(w, [["post", URL, { ...body, voucherId: next }, 409, /already has a stock adjustment/]]);
      expect(await s.balance(w.locationId, s.shirts)).toMatchObject({ quantity: 11, value: 22 });
      const loaded = await ok(w, "get", `${URL}?voucherId=${next}`);
      expect(JSON.stringify(loaded)).toContain(`"adjustmentId":${saved.adjustment.id}`);
    }));

  it("an edit keeps to the company's own document, location and items", () =>
    erp(async (w) => {
      const s = await shelf(w);
      const made = await s.adjustment("Production", { item: s.shirts, quantity: "3", rate: "2", total: "6" });
      const items = [{ stockItemId: s.shirts, quantity: 5, rate: 2 }];
      const body = { locationId: w.locationId, adjustmentType: "Production", items };
      const url = `${URL}/${made.adjustment_id}`;
      await expectReplies(w, [
        ["get", URL, null, 400, "voucherId query parameter is required"],
        ["put", `${URL}/abc`, body, 400],
        ["put", `${URL}/${MISSING_ID}`, body, 404, "Adjustment not found"],
        ["put", url, { ...body, locationId: MISSING_ID }, 400, "Location not found"],
        ["put", url, { ...body, items: [{ ...items[0], stockItemId: MISSING_ID }] }, 400, "Stock item not found"],
      ]);
      const recover = failStatements(w, /"stock_adjustment_vouchers"/);
      await expectReplies(w, [
        ["put", url, body, 500],
        ["get", `${URL}?voucherId=${made.voucher_id}`, null, 500],
      ]);
      recover();
      await ok(w, "put", url, body);
      expect(await s.balance(w.locationId, s.shirts)).toMatchObject({ quantity: 12, value: 24 });
    }));
});
