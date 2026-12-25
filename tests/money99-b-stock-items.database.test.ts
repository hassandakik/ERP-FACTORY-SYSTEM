/** Merging, restoring, importing and editing stock items keeps codes, prices and other companies' items apart. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { failStatements, stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const erp = (work: (w: FactoryWorld) => Promise<void>) => withFactoryWorld(work, { companyType: "erp" });

async function foreignItem(w: FactoryWorld) {
  const s = await stockRows(w);
  const company_id = await s.insert("companies", { code: `${w.tag}O`, name: `${w.tag}O`, company_type: "erp" });
  const item = await s.item("Theirs", { company_id });
  const alias = await s.insert("stock_item_code_aliases", { company_id, stock_item_id: item, alias_code: "THEIRS" });
  return { ...s, theirs: item, theirAlias: alias, otherCompany: company_id };
}

describe("merging a duplicate stock item", () => {
  it("moves its barcodes and missing location prices, and keeps the surviving item's own", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const kept = await s.item("Shirt");
      const twin = await s.item("Shirt copy");
      const shop = await s.place("Shop");
      const alias = (stock_item_id: number, alias_code: string) =>
        s.insert("stock_item_code_aliases", { company_id: w.companyId, stock_item_id, alias_code });
      await alias(kept, "A1");
      await alias(twin, "A2");
      const price = (stock_item_id: number, location_id: number, selling_price: string) =>
        s.insert("stock_item_location_prices", { stock_item_id, location_id, selling_price });
      await price(kept, w.locationId, "10");
      await price(twin, w.locationId, "11");
      await price(twin, shop, "12");
      await s.hold(w.locationId, kept, "4", "2", "8");
      await s.hold(w.locationId, twin, "6", "3", "18");
      const [{ code }] = await w.q<{ code: string }>("SELECT code FROM stock_items WHERE id = $1", [twin]);

      await ok(w, "post", `/api/stock-items/${kept}/merge`, { duplicateId: twin, confirm: "MERGE" });

      const aliases = await w.q<{ alias_code: string }>(
        "SELECT alias_code FROM stock_item_code_aliases WHERE stock_item_id = $1",
        [kept]
      );
      expect(aliases.map((row) => row.alias_code).sort()).toEqual(["A1", "A2", code].sort());
      const prices = await w.q(
        `SELECT stock_item_id AS item, location_id AS place, selling_price::float8 AS price
           FROM stock_item_location_prices WHERE stock_item_id = ANY($1) ORDER BY price`,
        [[kept, twin]]
      );
      expect(prices).toEqual([
        { item: kept, place: w.locationId, price: 10 },
        { item: kept, place: shop, price: 12 },
      ]);
      expect(await s.balance(w.locationId, kept)).toEqual({ quantity: 10, value: 26, rate: 2.6 });
      await expectReplies(w, [
        [
          "post",
          `/api/stock-items/${kept}/merge`,
          { duplicateId: twin, confirm: "MERGE" },
          400,
          "Duplicate item is already deleted or merged",
        ],
      ]);
    }));

  it("refuses different units, and a failed merge leaves both items as they were", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const kept = await s.item("Shirt");
      const bale = await s.item("Shirt bale", { uom: "BALE" });
      const twin = await s.item("Shirt copy");
      await s.hold(w.locationId, twin, "6", "3", "18");
      const merge = `/api/stock-items/${kept}/merge`;
      await expectReplies(w, [["post", merge, { duplicateId: bale, confirm: "MERGE" }, 400, /^UOM mismatch/]]);
      const recover = failStatements(w, /update "?po_line_items/i);
      await expectReplies(w, [["post", merge, { duplicateId: twin, confirm: "MERGE" }, 500]]);
      recover();
      expect(await s.balance(w.locationId, twin)).toMatchObject({ quantity: 6, value: 18 });
      expect(await w.q("SELECT active FROM stock_items WHERE id = $1", [twin])).toEqual([{ active: true }]);
    }));

  it("still merges when only the merge log cannot be written", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const kept = await s.item("Shirt");
      const twin = await s.item("Shirt copy");
      await s.hold(w.locationId, twin, "6", "3", "18");
      const recover = failStatements(w, /insert into "?stock_item_merge_logs/i);
      expect(await ok(w, "post", `/api/stock-items/${kept}/merge`, { duplicateId: twin, confirm: "MERGE" })).toEqual({
        success: true,
        keptItemId: kept,
        mergedItemId: twin,
      });
      recover();
      expect(await s.balance(w.locationId, kept)).toMatchObject({ quantity: 6, value: 18 });
    }));
});

describe("restoring an item merged before merge logs existed", () => {
  it("brings the item back under its own name and code, once", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const kept = await s.item("Shirt");
      const merged = await s.item("[MERGED] Shirt copy", { code: "OLD-1", active: false, deleted_at: new Date() });
      await s.insert("stock_item_code_aliases", {
        company_id: w.companyId,
        stock_item_id: kept,
        alias_code: "OLD-1",
        description: "Merged from: Shirt copy",
      });
      const logs = "/api/stock-items/merge-logs";
      expect(await ok(w, "get", `${logs}/historical`)).toMatchObject([
        { keptItemId: kept, mergedItemId: merged, mergedItemName: "Shirt copy", source: "historical" },
      ]);
      const body = { mergedItemId: merged, keptItemId: kept };
      expect(await ok(w, "post", `${logs}/historical-restore`, body)).toMatchObject({ restoredName: "Shirt copy" });
      expect(await w.q("SELECT name, active, deleted_at FROM stock_items WHERE id = $1", [merged])).toEqual([
        { name: "Shirt copy", active: true, deleted_at: null },
      ]);
      expect(await w.q("SELECT id FROM stock_item_code_aliases WHERE stock_item_id = $1", [kept])).toEqual([]);
      await expectReplies(w, [
        ["post", `${logs}/historical-restore`, body, 404, "Merged item not found or already active"],
      ]);
      await w.q("UPDATE stock_items SET active = false WHERE id = $1", [merged]);
      const recover = failStatements(w, /FROM stock_item_code_aliases a|update "?stock_items/i);
      await expectReplies(w, [
        ["get", `${logs}/historical`, null, 500],
        ["post", `${logs}/historical-restore`, body, 500],
      ]);
      recover();
    }));
});

describe("barcodes and history of a stock item", () => {
  it("belong to the company that owns the item", () =>
    erp(async (w) => {
      const s = await foreignItem(w);
      const url = `/api/stock-items/${s.theirs}`;
      const hidden = "Record not found";
      await expectReplies(w, [
        ["get", `${url}/code-aliases`, null, 404, hidden],
        ["post", `${url}/code-aliases`, { aliasCode: "MINE" }, 404, hidden],
        ["get", `${url}/transactions`, null, 404, hidden],
        ["get", `${url}/details`, null, 404, hidden],
        ["get", `${url}/voucher-history`, null, 404, hidden],
        [
          "delete",
          `/api/stock-item-code-aliases/${s.theirAlias}`,
          null,
          403,
          "Access denied: Code alias belongs to a different company",
        ],
        ["get", `/api/stock-items/${MISSING_ID}/transactions`, null, 404],
      ]);
      expect(await w.q("SELECT alias_code FROM stock_item_code_aliases WHERE stock_item_id = $1", [s.theirs])).toEqual([
        { alias_code: "THEIRS" },
      ]);
    }));

  it("a barcode added to an item is stored for this company, and a database fault is reported", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Shirt");
      const url = `/api/stock-items/${item}`;
      expect(await ok(w, "post", `${url}/code-aliases`, { aliasCode: "BAR-1" }, 201)).toMatchObject({
        aliasCode: "BAR-1",
        stockItemId: item,
        companyId: w.companyId,
      });
      expect(await ok(w, "get", `${url}/code-aliases`)).toMatchObject([{ aliasCode: "BAR-1" }]);
      const recover = failStatements(w, /"?(stock_item_code_aliases|sales_items)"?/i);
      await expectReplies(w, [
        ["get", `${url}/code-aliases`, null, 500],
        ["post", `${url}/code-aliases`, { aliasCode: "BAR-2" }, 500],
        ["get", `${url}/transactions`, null, 500],
        ["get", `${url}/details`, null, 500],
        ["get", `${url}/voucher-history`, null, 500],
      ]);
      recover();
    }));
});

describe("importing stock items and barcodes", () => {
  it("lists the row that fails and keeps the rest", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const stockGroupId = await s.insert("stock_groups", { company_id: w.companyId, code: `${w.tag}G`, name: "Tops" });
      const good = { code: "N1", name: "New shirt", uom: "PCS", stockGroupId };
      const { results } = await ok(w, "post", "/api/stock-items/import", { items: [{ ...good, code: "" }, good] });
      expect(results.created).toMatchObject([{ code: "N1", companyId: w.companyId }]);
      expect(results.errors).toMatchObject([{ name: "New shirt", error: expect.any(String) }]);
      const recover = failStatements(w, /"?stock_groups|"?stock_item_code_aliases/i);
      await expectReplies(w, [
        ["post", "/api/stock-items/import", { items: [good] }, 500],
        ["post", "/api/stock-items/import-barcodes", { rows: [{ itemCode: "N1", barcode: "B1" }] }, 500],
      ]);
      recover();
    }));

  it("counts a barcode as skipped, not imported, when it could not be stored", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Shirt", { code: "S1" });
      const recover = failStatements(w, /insert into "?stock_item_code_aliases/i);
      const rows = [{ itemCode: "S1", barcode: "B1" }];
      expect(await ok(w, "post", "/api/stock-items/import-barcodes", { rows })).toMatchObject({
        imported: 0,
        skipped: 1,
      });
      recover();
      expect(await w.q("SELECT id FROM stock_item_code_aliases WHERE stock_item_id = $1", [item])).toEqual([]);
      expect(await ok(w, "post", "/api/stock-items/import-barcodes", { rows })).toMatchObject({
        imported: 1,
        skipped: 0,
      });
    }));

  it.each(["", "entry"])("counts blank, unknown and already used barcodes (PC mode '%s')", (mode) =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Shirt", { code: "S1" });
      await s.insert("stock_item_code_aliases", {
        company_id: w.companyId,
        stock_item_id: item,
        alias_code: "USED",
      });
      vi.stubEnv("OFFLINE_PC_LOCAL_MODE", mode);
      const rows = [
        { itemCode: "S1", barcode: " " },
        { itemCode: "NOPE", barcode: "B9" },
        { itemCode: "S1", barcode: "s1" },
        { itemCode: "S1", barcode: "used" },
      ];
      expect(await ok(w, "post", "/api/stock-items/import-barcodes", { rows })).toEqual({
        imported: 0,
        skipped: 3,
        notFound: 1,
        notFoundCodes: ["NOPE"],
      });
      expect(await w.q("SELECT alias_code FROM stock_item_code_aliases WHERE stock_item_id = $1", [item])).toEqual([
        { alias_code: "USED" },
      ]);
    })
  );
});

describe("editing one line of a draft stock document", () => {
  it("recomputes the line, records the change and refuses impossible values", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Shirt");
      const voucher_id = await s.voucher("Stock Transfer", { optional: true });
      const transfer_id = await s.insert("stock_transfer_vouchers", {
        voucher_id,
        source_location_id: w.locationId,
        destination_location_id: await s.place("Shop"),
      });
      const line = await s.insert("stock_transfer_items", {
        transfer_id,
        stock_item_id: item,
        quantity: "1",
        rate: "2",
        total_amount: "2",
      });
      const draft = await s.adjustment(
        "Production",
        { item, quantity: "1", rate: "2", total: "2" },
        { optional: true }
      );
      for (const url of [`/api/stock-transfer-items/${line}`, `/api/stock-adjustment-items/${draft.line_id}`]) {
        await expectReplies(w, [
          ["patch", url, { rate: "-1" }, 400, "Rate must be a valid non-negative number"],
          ["patch", url, { stockItemId: "shirt" }, 400, "Stock item ID must be a valid number"],
        ]);
        const saved = await ok(w, "patch", url, { quantity: "3", rate: "2.5", stockItemId: item });
        expect(Number(saved.totalAmount)).toBe(7.5);
      }
      const [audit] = await w.q<{ changes: Record<string, unknown> }>(
        "SELECT changes FROM audit_log WHERE company_id = $1 AND table_name = 'stock_transfer_items' AND record_id = $2",
        [w.companyId, line]
      );
      expect(audit.changes).toMatchObject({ quantity: { new: "3" }, rate: { new: "2.5" } });
    }));
});
