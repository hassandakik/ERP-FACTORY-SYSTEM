/** The spreadsheet stock transfer: what the preview warns about and what the import moves. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { logger } from "../server/lib/logger";
import { DAY, failStatements, stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";
import { workbookFile } from "./helpers/workbookFile";

afterEach(() => vi.restoreAllMocks());

const BASE = "/api/stock-transfer-import";
const erp = (work: (w: FactoryWorld) => Promise<void>) => withFactoryWorld(work, { companyType: "erp" });
/** The group picture is read from this short location lookup, made only after the import has answered. */
const NOTICE_LOOKUP = /^select "company_id", "transfer_wa_group_chat_id" from "locations"/i;

async function transferWorld(w: FactoryWorld) {
  const s = await stockRows(w);
  const shirts = await s.item("Shirts", { code: "SH" });
  const hats = await s.item("Hats", { code: "HA" });
  const shop = await s.place("Shop");
  await s.hold(w.locationId, shirts, "10", "2", "20");
  const route = { sourceLocationId: w.locationId, destinationLocationId: shop };
  return { ...s, shirts, hats, shop, route };
}

const noticeFailure = () => vi.spyOn(logger, "error").mockImplementation(() => logger);

async function noticeReported(errors: ReturnType<typeof noticeFailure>) {
  await vi.waitFor(() =>
    expect(errors).toHaveBeenCalledWith("[TransferWA] Failed to send:", {
      error: expect.stringMatching(/^The database did not finish\./),
    })
  );
  // The log keeps the refused statement that the notice's own line no longer repeats.
  expect(errors).toHaveBeenCalledWith("Database refused a request", {
    module: "db",
    action: "failedQuery",
    error: expect.objectContaining({ message: expect.stringContaining("transfer_wa_group_chat_id") }),
  });
}

describe("transfer spreadsheet preview", () => {
  it("reads only the rows with a barcode and a quantity", () =>
    erp(async (w) => {
      const file = await workbookFile([
        ["Barcode", "Quantity"],
        ["SH", 2],
        [null, 5],
        ["HA", 0],
      ]);
      const read = await w.agent.post(`${BASE}/parse`).attach("file", file, "transfer.xlsx");
      expect(read.status, read.text).toBe(200);
      expect(read.body.items).toEqual([{ rowNum: 2, barcode: "SH", quantity: 2 }]);
    }));

  it("warns when the source holds too little or nothing", () =>
    erp(async (w) => {
      const s = await transferWorld(w);
      const items = [
        { rowNum: 2, barcode: "SH", quantity: 12 },
        { rowNum: 3, barcode: "HA", quantity: 3 },
      ];
      const preview = await ok(w, "post", `${BASE}/validate`, { ...s.route, items });
      expect(preview.warnings).toEqual([
        "Shirts: Stock will go negative (Available: 10.00, Requested: 12.00)",
        "Hats: No stock at source location",
      ]);
      expect(preview.validatedItems).toMatchObject([
        { currentStock: 10, remainingStock: -2, warning: "Stock will go negative (Available: 10.00)" },
        { currentStock: 0, remainingStock: -3, averageRate: "0", warning: expect.stringContaining("No stock") },
      ]);
    }));

  it("names the location that is not this company's", () =>
    erp(async (w) => {
      const s = await transferWorld(w);
      const items = [{ rowNum: 2, barcode: "SH", quantity: 1 }];
      const errors = async (change: object) =>
        (await ok(w, "post", `${BASE}/validate`, { ...s.route, items, ...change })).errors;
      expect(await errors({ destinationLocationId: MISSING_ID })).toEqual(["Destination location not found"]);
      expect(await errors({ sourceLocationId: MISSING_ID })).toEqual(["Source location not found"]);
      expect(await errors({ items: [{ ...items[0], sourceLocationId: MISSING_ID }] })).toEqual([
        "Source location not found",
      ]);
      const body = { transferDate: DAY, items: [{ barcode: "SH", quantity: 1 }] };
      await expectReplies(w, [
        [
          "post",
          `${BASE}/import`,
          { ...body, ...s.route, items: [{ ...body.items[0], sourceLocationId: MISSING_ID }] },
          400,
          "Source location not found",
        ],
        [
          "post",
          `${BASE}/import`,
          { ...body, ...s.route, destinationLocationId: MISSING_ID },
          400,
          "Destination location not found",
        ],
        [
          "post",
          `${BASE}/import-multi-source`,
          {
            destinationLocationId: MISSING_ID,
            items: [{ stockItemId: s.shirts, sourceLocationId: w.locationId, quantity: 1 }],
          },
          400,
          "Destination location not found or access denied",
        ],
      ]);
      const recover = failStatements(w, /from "?inventory"? where/i);
      await expectReplies(w, [["post", `${BASE}/validate`, { ...s.route, items }, 500]]);
      recover();
    }));
});

describe("importing a transfer spreadsheet", () => {
  it("moves the stock at the source's cost even when the notice cannot be sent", () =>
    erp(async (w) => {
      const s = await transferWorld(w);
      const errors = noticeFailure();
      const recover = failStatements(w, NOTICE_LOOKUP);
      const body = { ...s.route, transferDate: DAY, items: [{ barcode: "SH", quantity: "4" }] };
      expect(await ok(w, "post", `${BASE}/import`, body)).toMatchObject({
        success: true,
        itemsCount: 1,
        totalValue: "8.00",
        provisionalRates: [],
      });
      await noticeReported(errors);
      recover();
      expect(await s.balance(w.locationId, s.shirts)).toEqual({ quantity: 6, value: 12, rate: 2 });
      expect(await s.balance(s.shop, s.shirts)).toEqual({ quantity: 4, value: 8, rate: 2 });
    }));

  it("an item the source never held moves at a provisional cost and is listed as such", () =>
    erp(async (w) => {
      const s = await transferWorld(w);
      await w.q("UPDATE stock_items SET selling_price = 7 WHERE id = $1", [s.hats]);
      noticeFailure();
      const body = { ...s.route, transferDate: DAY, items: [{ barcode: "HA", quantity: "3" }] };
      expect(await ok(w, "post", `${BASE}/import`, body)).toMatchObject({
        totalValue: "21.00",
        provisionalRates: [{ stockItemId: s.hats, rate: "7.00", basis: "selling_price" }],
      });
      expect(await s.balance(w.locationId, s.hats)).toMatchObject({ quantity: -3 });
      expect(await s.balance(s.shop, s.hats)).toMatchObject({ quantity: 3 });
    }));

  it("several sources arrive on one numbered voucher", () =>
    erp(async (w) => {
      const s = await transferWorld(w);
      const store = await s.place("Store");
      await s.hold(store, s.shirts, "5", "4", "20");
      await s.voucher("Stock Transfer", { voucher_number: "STI-0041" });
      const errors = noticeFailure();
      const recover = failStatements(w, NOTICE_LOOKUP);
      const items = [
        { stockItemId: s.shirts, sourceLocationId: w.locationId, quantity: "2" },
        { stockItemId: s.shirts, sourceLocationId: store, quantity: "1" },
      ];
      const body = { destinationLocationId: s.shop, transferDate: DAY, items };
      expect(await ok(w, "post", `${BASE}/import-multi-source`, body)).toMatchObject({
        success: true,
        itemsCount: 2,
        totalValue: "8.00",
      });
      await noticeReported(errors);
      recover();
      expect(await s.balance(s.shop, s.shirts)).toMatchObject({ quantity: 3, value: 8 });
      expect(await s.balance(store, s.shirts)).toMatchObject({ quantity: 4, value: 16 });
      const vouchers = await w.q(
        `SELECT total_amount::float8 AS total FROM vouchers WHERE company_id = $1 AND voucher_number = 'STI-0042'`,
        [w.companyId]
      );
      expect(vouchers).toEqual([{ total: 8 }]);
    }));

  it("refuses rows that are not this company's or go nowhere, and a fault moves nothing", () =>
    erp(async (w) => {
      const s = await transferWorld(w);
      const company_id = await s.insert("companies", { code: `${w.tag}O`, name: `${w.tag}O`, company_type: "erp" });
      const foreignPlace = await s.insert("locations", { company_id, code: `${w.tag}F`, name: "Foreign" });
      const foreignItem = await s.item("Theirs", { company_id });
      const url = `${BASE}/import-multi-source`;
      const line = { stockItemId: s.shirts, sourceLocationId: w.locationId, quantity: "2" };
      const body = (change: object) => ({
        destinationLocationId: s.shop,
        transferDate: DAY,
        items: [{ ...line, ...change }],
      });
      await expectReplies(w, [
        [
          "post",
          url,
          body({ sourceLocationId: foreignPlace }),
          400,
          `Source location ${foreignPlace} not found or access denied`,
        ],
        ["post", url, body({ stockItemId: foreignItem }), 400, `Stock item ${foreignItem} not found or access denied`],
        ["post", url, body({ sourceLocationId: s.shop }), 400, "Source and destination locations cannot be the same"],
      ]);
      const recover = failStatements(w, /insert into "?stock_transfer_items/i);
      await expectReplies(w, [
        ["post", url, body({}), 500],
        ["post", `${BASE}/import`, { ...s.route, transferDate: DAY, items: [{ barcode: "SH", quantity: "4" }] }, 500],
      ]);
      recover();
      expect(await s.balance(w.locationId, s.shirts)).toMatchObject({ quantity: 10, value: 20 });
      expect(await w.q("SELECT id FROM vouchers WHERE company_id = $1", [w.companyId])).toEqual([]);
    }));
});
