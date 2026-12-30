/**
 * The production value report's material by supplier, for every way a batch
 * source names its supplier, the stock entry history filters, and the
 * supervised removal of bales from stock.
 */
import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, ok } from "./helpers/routeReplies";

const REPORT = "/api/factory/production-value-report";
const HISTORY = "/api/factory/bales/stock-entry-history";
const REMOVE = "/api/factory/stock-entry/remove";

describe("raw material by supplier in the production value report", () => {
  it("finds the supplier through the source, the stock owner or the container", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const company_id = w.companyId;
      const mill = await insert("factory_suppliers", {
        company_id,
        name: "Mill",
        current_raw_material_cost_per_kg_usd: "9.50",
      });
      const yard = await insert("factory_suppliers", { company_id, name: "Yard House" });
      const owned = await insert("factory_containers", { company_id, container_number: "C-1", supplier_id: yard });
      const batch = (batch_date: string, batch_code: string) =>
        insert("factory_mix_batches", {
          company_id,
          batch_date,
          batch_code,
          batch_number: batch_code,
          total_weight_kg: "100",
          total_cost: "50",
        });
      const source = (mix_batch_id: number, weight_kg: string, cost_per_kg: string, extra: object) =>
        insert("factory_mix_batch_sources", {
          mix_batch_id,
          weight_kg,
          cost_per_kg,
          source_type: "container",
          ...extra,
        });
      const first = await batch("2026-05-04", "MB-1");
      await source(first, "10", "2", { inventory_supplier_id: mill });
      await source(first, "5", "2", { supplier_id: mill });
      await source(first, "20", "1", { container_id: owned });
      const second = await batch("2026-05-05", "MB-2");
      await source(second, "4", "3", { container_id: owned });
      const report = await ok(w, "get", `${REPORT}?from=2026-05-04&to=2026-05-05`);
      expect(report.supplierMixBreakdown).toEqual([
        expect.objectContaining({ date: "2026-05-04", supplierName: "Mill", totalKg: 15, totalCost: 30 }),
        { date: "2026-05-04", supplierName: "Yard House", totalKg: 20, totalCost: 20 },
        { date: "2026-05-05", supplierName: "Yard House", totalKg: 4, totalCost: 12 },
      ]);
    });
  });
});

async function entered(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const category = (name: string) => insert("factory_categories", { company_id, name });
  const [shirts, hats] = [await category("Shirts"), await category("Hats")];
  const product = (name: string, category_id: number, article_code: string | null) =>
    insert("factory_bale_products", { company_id, name, category_id, code: `${name}-CODE`, article_code });
  const shirt = await product("Shirt", shirts, "SH");
  const hat = await product("Hat", hats, null);
  const ana = await insert("factory_workers", { company_id, full_name: "Ana" });
  const bale = (reference_number: string, extra: object = {}) =>
    insert("factory_bales", {
      company_id,
      reference_number,
      status: "IN_STOCK",
      weight_kg: "50",
      stock_entry_date: "2026-05-04",
      erp_location_id: w.locationId,
      ...extra,
    });
  return { shirts, hats, shirt, hat, ana, bale, insert };
}

describe("produced bales in the production value report", () => {
  it("adds up bales of a product, whatever worker, batch or stored name they carry", async () => {
    await withFactoryWorld(async (w) => {
      const e = await entered(w);
      const company_id = w.companyId;
      await w.q("UPDATE factory_bale_products SET production_price = '20', selling_price = '30' WHERE id = $1", [
        e.shirt,
      ]);
      const ben = await e.insert("factory_workers", { company_id, full_name: "Ben" });
      await e.bale("P-1", { product_id: e.shirt, finalized_by: e.ana, weight_kg: "45.5" });
      await e.bale("P-2", { product_id: e.shirt, finalized_by: e.ana, weight_kg: "44.25" });
      await e.bale("P-3", { product_id: e.shirt, finalized_by: ben, product_name: "Old name" });
      await e.bale("P-4", { article_code: "LOOSE", product_name: "Loose bale", worker_name: "Guest" });
      await e.bale("P-5", { product_id: e.shirt, stock_entry_date: "2026-05-09" });
      await e.bale("P-6", { product_id: e.shirt, status: "REPACKED" });
      const report = await ok(w, "get", `${REPORT}?from=2026-05-04&to=2026-05-05`);
      expect(report.production).toMatchObject({ totalBales: 4, totalWeightKg: 189.75, totalValue: 60 });
      expect(report.production.byProduct).toEqual([
        expect.objectContaining({
          articleCode: "LOOSE",
          productName: "Loose bale",
          qty: 1,
          workers: [{ id: null, name: "Guest", qty: 1 }],
        }),
        expect.objectContaining({
          articleCode: "SH",
          productName: "Shirt",
          qty: 3,
          totalWeightKg: 139.75,
          totalValue: 60,
          workers: [
            { id: e.ana, name: "Ana", qty: 2 },
            { id: ben, name: "Ben", qty: 1 },
          ],
        }),
      ]);
      expect(report.summary).toMatchObject({ costValue: 60, sellingValue: 90, missingSelectedPriceBales: 1 });
    });
  });
});

describe("stock entry history", () => {
  it("filters by worker, product, categories, status and reference, page by page", async () => {
    await withFactoryWorld(async (w) => {
      const e = await entered(w);
      await e.bale("REF-1", { product_id: e.shirt, finalized_by: e.ana });
      await e.bale("REF-2", { product_id: e.shirt, finalized_by: e.ana });
      await e.bale("REF-3", { product_id: e.hat });
      await e.bale("GONE-4", { product_id: e.hat, status: "DELETED", deleted_at: "2026-05-05T00:00:00Z" });
      const read = async (query: string) => ok(w, "get", `${HISTORY}?startDate=2026-05-01&endDate=2026-05-31&${query}`);
      const names = async (query: string) =>
        (await read(query)).items.map((row: { productName: string; baleCount: number }) => [
          row.productName,
          row.baleCount,
        ]);
      const both = [
        ["Shirt", 2],
        ["Hat", 1],
      ];
      expect(await names("")).toEqual(both);
      expect(await names(`workerId=${e.ana}`)).toEqual([["Shirt", 2]]);
      expect(await names("includeUnassigned=false")).toEqual([["Shirt", 2]]);
      expect(await names(`productId=${e.hat}&locationId=${w.locationId}`)).toEqual([["Hat", 1]]);
      expect(await names(`categoryId=${e.hats}`)).toEqual([["Hat", 1]]);
      expect(await names(`categoryId=${e.hats},${e.shirts},x`)).toEqual(both);
      expect(await names("categoryId=x")).toEqual(both);
      expect(await names("status=SOLD")).toEqual([]);
      const lite = await read("lite=1&limit=1&page=2");
      expect(lite).toMatchObject({
        items: [{ productName: "Hat", baleCount: 1, totalWeight: "50.000", bales: [] }],
        total: 2,
        totalBales: 3,
        totalWeight: 150,
        page: 2,
        limit: 1,
        totalPages: 2,
        hasNextPage: false,
        hasPreviousPage: true,
      });
      // A manager's search finds deleted bales on any date.
      expect((await ok(w, "get", `${HISTORY}?search=gone4&page=0&limit=0`)).totalBales).toBe(1);
    });
  });
});

/** Two more users: a manager who may approve removals, and one without a role in this company. */
async function supervisors(w: FactoryWorld) {
  const password = await bcrypt.hash("approve-me", 4);
  const user = async (name: string) => {
    const [row] = await w.q<{ id: string }>("INSERT INTO users (username, password) VALUES ($1, $2) RETURNING id", [
      name,
      password,
    ]);
    return row.id;
  };
  const manager = `${w.tag}-manager`;
  const stranger = `${w.tag}-stranger`;
  await user(stranger);
  await w.q("INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Manager')", [
    await user(manager),
    w.companyId,
  ]);
  return { stranger, approval: { supervisorUsername: manager, supervisorPassword: "approve-me", reason: "Torn" } };
}

describe("removing bales from stock", () => {
  it("needs a supervisor of this company and a bale that is still in the factory", async () => {
    await withFactoryWorld(async (w) => {
      const e = await entered(w);
      const { stranger, approval } = await supervisors(w);
      const refused = async (status: string, message: string) => {
        const id = await e.bale(`R-${status}`, { status });
        await expectReplies(w, [["post", REMOVE, { ...approval, baleIds: [id] }, 400, message]]);
        expect(await w.q("SELECT status, deleted_at FROM factory_bales WHERE id = $1", [id])).toEqual([
          { status, deleted_at: null },
        ]);
      };
      await refused("LOST", "Recover the lost bale before using Stock Removal. Lost stock is not a write-off.");
      await refused("SOLD", "Cannot physically delete a sold/dispatched bale.");
      await refused("RESERVED_FOR_DISPATCH", "Cannot physically delete a bale scanned into a dispatch batch.");
      const id = await e.bale("R-OK", { product_id: e.hat });
      const as = (over: object) => ({ ...approval, baleIds: [id], ...over });
      const byProduct = { productId: e.hat, locationId: w.locationId, qty: 1 };
      for (const [url, base] of [
        [REMOVE, as({})],
        ["/api/factory/stock-entry/remove-by-product", { ...approval, ...byProduct }],
      ] as const)
        await expectReplies(w, [
          ["post", url, { ...base, supervisorUsername: "" }, 400],
          ["post", url, { ...base, supervisorUsername: "nobody-here" }, 403, "Supervisor not found"],
          ["post", url, { ...base, supervisorPassword: "wrong" }, 403, "Invalid supervisor password"],
          [
            "post",
            url,
            { ...base, supervisorUsername: stranger },
            403,
            "Supervisor must have Admin, Owner, or Manager role",
          ],
        ]);
      const removed = await ok(w, "post", REMOVE, as({}));
      expect(removed).toMatchObject({ removed: 1, bales: [{ id, status: "DELETED" }] });
      await expectReplies(w, [["post", REMOVE, as({}), 400]]);
    });
  });

  it("takes the bale out of the ERP stock it was received into, by its product or article code", async () => {
    await withFactoryWorld(async (w) => {
      const e = await entered(w);
      const company_id = w.companyId;
      const stock = async (code: string, average_rate: string) => {
        const stock_item_id = await e.insert("stock_items", { company_id, code, name: code, uom: "bale" });
        await e.insert("inventory", {
          company_id,
          location_id: w.locationId,
          stock_item_id,
          quantity: "5",
          average_rate,
          total_value: "50",
        });
        return stock_item_id;
      };
      const hats = await stock("Hat-CODE", "10");
      const loose = await stock("LOOSE", "10");
      const ids = [
        await e.bale("R-1", { product_id: e.hat }),
        await e.bale("R-2", { article_code: "LOOSE" }),
        await e.bale("R-3", { bale_code: "LOOSE" }),
        await e.bale("R-4"),
      ];
      const body = { ...(await supervisors(w)).approval, baleIds: ids };
      expect((await ok(w, "post", REMOVE, body)).removed).toBe(4);
      const left = await w.q(
        "SELECT stock_item_id, quantity FROM inventory WHERE company_id = $1 ORDER BY stock_item_id",
        [company_id]
      );
      expect(left).toEqual([
        { stock_item_id: hats, quantity: "4.000" },
        { stock_item_id: loose, quantity: "3.000" },
      ]);
      expect(
        await w.q("SELECT count(*)::int AS n FROM factory_physical_bale_deletions WHERE company_id = $1", [company_id])
      ).toEqual([{ n: 4 }]);
    });
  });
});
