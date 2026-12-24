/**
 * Factory office screens over the same orders and bales: the shipping list, the
 * stock entry history, article lookups, bale downloads, proforma lines that
 * reprice open loadings, and the Arabic names backfill.
 */
import { describe, expect, it } from "vitest";

import { loadingWithBales } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok, type Reply } from "./helpers/routeReplies";

function products(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  return {
    category: (name: string) => insert("factory_categories", { company_id, name }),
    product: (code: string, name: string, extra: object = {}) =>
      insert("factory_bale_products", { company_id, code, article_code: code, name, ...extra }),
    bale: (reference: string, extra: object = {}) =>
      insert("factory_bales", {
        company_id,
        bale_code: reference,
        reference_number: reference,
        weight_kg: "25",
        status: "IN_STOCK",
        erp_location_id: w.locationId,
        stock_entry_date: "2026-06-01",
        ...extra,
      }),
  };
}

describe("the shipping list", () => {
  it("holds one row per invoice and passes edits on to the order", () =>
    withFactoryWorld(async (w) => {
      const { orderId } = await loadingWithBales(w, ["10"], "VERIFIED");
      const url = "/api/factory/shipping-container-rows";
      const row = { customerOrderId: orderId, orderDate: "2026-06-01" };
      const created = await ok(w, "post", url, { ...row, note: "", anything: "Fragile" }, 201);
      expect(created).toMatchObject({ customerOrderId: orderId, note: null, anything: "Fragile", isDone: false });
      const one = `${url}/${created.id}`;
      const full = {
        eta: "2026-07-01",
        containerArrivedDate: "2026-07-03",
        note: "Call",
        anything: "Dry",
        ciNumber: "CI-1",
        trackingLink: "https://example.test/t",
      };
      expect(await ok(w, "patch", one, full)).toMatchObject(full);
      const cleared = Object.fromEntries(Object.keys(full).map((key) => [key, null]));
      const blank = Object.fromEntries(Object.keys(full).map((key) => [key, key === "trackingLink" ? "" : null]));
      expect(await ok(w, "patch", one, blank)).toMatchObject(cleared);
      expect(await ok(w, "patch", one, {})).toMatchObject(cleared);
      const shipping = { containerNumber: "MSKU1", shippingCompany: "Maersk", destination: "Lome" };
      expect(await ok(w, "patch", `${one}/sync-order`, shipping)).toMatchObject(shipping);
      const count = async (query: string) => (await ok(w, "get", `${url}?${query}`)).length;
      expect(await count("isDone=false&dateFrom=2026-06-01&dateTo=2026-06-30&search=msku")).toBe(1);
      expect(await count("isDone=true")).toBe(0);
      const none = { containerNumber: null, shippingCompany: null, destination: null };
      expect(await ok(w, "patch", `${one}/sync-order`, none)).toMatchObject(none);
      await expectReplies(w, [
        ["post", url, row, 409, "This invoice already has a shipping container row"],
        ["post", url, { ...row, customerOrderId: MISSING_ID }, 404, "Invoice not found"],
        ["patch", `${url}/${MISSING_ID}`, {}, 404, "Row not found"],
        ["patch", `${url}/${MISSING_ID}/sync-order`, {}, 404, "Row not found"],
      ]);
    }));
});

describe("bales by day, article and file", () => {
  it("are listed by worker, product, category and reference, with or without their bales", () =>
    withFactoryWorld(async (w) => {
      const make = products(w);
      const insert = rowInserter(w.one);
      const [mens, kids] = [await make.category("Mens"), await make.category("Kids")];
      const shirt = await make.product("SH", "Shirts", { category_id: mens });
      const sock = await make.product("SO", "Socks", { category_id: kids });
      const worker = await insert("factory_workers", { company_id: w.companyId, full_name: "Ali" });
      const ref = (code: string) => `${w.tag}-${code}`;
      await make.bale(ref("1"), { product_id: shirt, finalized_by: worker, finalized_at: "2026-06-01T08:00:00Z" });
      await make.bale(ref("2"), { product_id: sock, weight_kg: "30", stock_entry_date: "2026-06-02" });
      await make.bale(ref("3"), { status: "DELETED", deleted_at: "2026-06-03T08:00:00Z" });
      const url = "/api/factory/bales/stock-entry-history";
      const june = "startDate=2026-06-01&endDate=2026-06-30";
      const read = async (query: string) => {
        const { total, totalBales, totalWeight } = await ok(w, "get", `${url}?${query}`);
        return [total, totalBales, totalWeight];
      };
      expect(await read(june)).toEqual([2, 2, 55]);
      expect(await read(`${june}&workerId=${worker}`)).toEqual([1, 1, 25]);
      expect(await read(`${june}&includeUnassigned=false`)).toEqual([1, 1, 25]);
      expect(await read(`${june}&productId=${sock}&locationId=${w.locationId}`)).toEqual([1, 1, 30]);
      expect(await read(`${june}&categoryId=${mens}`)).toEqual([1, 1, 25]);
      expect(await read(`${june}&categoryId=${mens},${kids},x`)).toEqual([2, 2, 55]);
      expect(await read(`${june}&status=SOLD`)).toEqual([0, 0, 0]);
      expect(await read(`search=${ref("3")}`)).toEqual([1, 1, 25]);
      expect(await read(`${june}&search=${ref("3")}`)).toEqual([1, 1, 25]);
      const short = await ok(w, "get", `${url}?${june}&lite=1&limit=1&page=2`);
      expect(short).toMatchObject({ total: 2, totalPages: 2, hasPreviousPage: true, hasNextPage: false });
      expect(short.items).toMatchObject([{ articleCode: "SH", workerName: "Ali", bales: [] }]);
      const seller = { ...w, agent: await w.agentFor("Normal User") };
      const hidden = await seller.agent.get(`${url}?search=${ref("3")}`);
      expect(hidden.body.total ?? 0).toBe(0);
      for (const file of [
        "stock-register.xlsx",
        "stock-register.xlsx?from=2026-06-01&to=2026-06-01",
        "export-full.xlsx?date=2026-06-01",
      ]) {
        const sheet = await w.agent.get(`/api/factory/bales/${file}`);
        expect([sheet.status, sheet.headers["content-type"]], file).toEqual([
          200,
          expect.stringContaining("spreadsheet"),
        ]);
      }
    }));

  it("are found by article code, by one name, by a choice between names and by product", () =>
    withFactoryWorld(async (w) => {
      const make = products(w);
      const insert = rowInserter(w.one);
      const shirt = await make.product("SH-1", "Blue shirt");
      const other = await make.product("SH-2", "Red shirt");
      const printed = `${w.tag}-P`;
      const plain = `${w.tag}-Q`;
      await make.bale(printed, { product_id: shirt, article_code: "SH-1", status: "SOLD" });
      await make.bale(plain, { product_id: shirt });
      await insert("bale_label_prints", {
        company_id: w.companyId,
        reference_number: printed,
        article_code: "SH-1",
        approx_weight_kg: "25",
      });
      const find = (text: string) => ok(w, "get", `/api/lookup/article/${encodeURIComponent(text)}`);
      const both = [
        { referenceNumber: printed, baleStatus: "SOLD" },
        { referenceNumber: plain, baleStatus: "IN_STOCK", printedAt: null },
      ];
      expect(await find("sh1")).toMatchObject({ product: { id: shirt }, labelPrints: both });
      expect((await find("SH-1")).labelPrints).toMatchObject(both);
      expect((await find("blue shirt")).labelPrints).toMatchObject(both);
      expect(await find("blue")).toMatchObject({ product: { id: shirt }, labelPrints: both });
      const choice = await find("shirt");
      expect(choice.matchingProducts.map((row: { id: number }) => row.id)).toEqual([shirt, other]);
      expect(await find("nothing")).toEqual({ product: null, labelPrints: [] });
      expect(await find("--")).toEqual({ product: null, labelPrints: [] });
      const picked = `/api/lookup/article/shirt?factoryProductId=`;
      expect(await ok(w, "get", `${picked}${other}`)).toMatchObject({ product: { id: other }, labelPrints: [] });
      await expectReplies(w, [
        ["get", `${picked}x`, null, 400, "Invalid product selection"],
        ["get", `${picked}0`, null, 400, "Invalid product selection"],
        ["get", `${picked}${MISSING_ID}`, null, 404, "Product not found in this company"],
      ]);
    }));
});

describe("proforma lines and Arabic names", () => {
  it("reprice the bales of open loadings by the kilo and remember the bale weight", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const make = products(w);
      const product = await make.product("ART-A", "Mixed Rags", { name_ar: "خرق" });
      const { orderId, customerId, bales } = await loadingWithBales(w, ["10", "10"]);
      const proforma = await insert("customer_proformas", {
        company_id: w.companyId,
        customer_id: customerId,
        name: "June",
        is_active: true,
      });
      const line = await insert("customer_proforma_lines", {
        proforma_id: proforma,
        article_code: "ART-A",
        product_name: "Rags",
        quantity: "2",
        price_per_bale: "10",
      });
      await w.q(`UPDATE customer_orders SET proforma_id_used = $1 WHERE id = $2`, [proforma, orderId]);
      await w.q(`UPDATE customer_order_bales SET weight = 0 WHERE id = $1`, [bales[1].orderBaleId]);
      const url = `/api/factory/customer-proforma-lines/${line}`;
      const kilo = { pricingMode: "per_kg", pricePerKg: "0.8", weightPerBaleKg: "25", productName: "Clean rags" };
      expect(await ok(w, "put", url, kilo)).toMatchObject({ pricingMode: "per_kg", productName: "Clean rags" });
      const prices = () =>
        w.q(`SELECT trim_scale(price_used)::text AS price FROM customer_order_bales WHERE order_id = $1 ORDER BY id`, [
          orderId,
        ]);
      expect(await prices()).toEqual([{ price: "20" }, { price: "10" }]);
      expect(
        await w.q(`SELECT trim_scale(weight_per_bale_kg)::text AS kg FROM factory_bale_products WHERE id = $1`, [
          product,
        ])
      ).toEqual([{ kg: "25" }]);
      await ok(w, "put", url, { pricingMode: "per_bale", pricePerBale: "12", quantity: 9 });
      expect(await prices()).toEqual([{ price: "20" }, { price: "10" }]);
      await expectReplies(w, [
        ["put", `/api/factory/customer-proforma-lines/${MISSING_ID}`, { quantity: 1 }, 404, "Proforma line not found"],
      ]);

      const backfill = "/api/factory/bilingual-snapshots/backfill";
      const run = (body: object, status: number, message?: string): Reply => ["post", backfill, body, status, message];
      const dry = await ok(w, "post", backfill, { includeFinalized: "true" });
      expect(dry).toMatchObject({ dryRun: true, options: { includeFinalized: true, overwrite: false } });
      await expectReplies(w, [run({ apply: true }, 400, "Confirmation is required")]);
      const apply = { apply: true, overwrite: true, confirmation: "APPLY_ARABIC_SNAPSHOT_BACKFILL" };
      expect((await ok(w, "post", backfill, apply)).dryRun).toBe(false);
      expect(await w.q(`SELECT product_name_ar FROM customer_proforma_lines WHERE id = $1`, [line])).toEqual([
        { product_name_ar: "خرق" },
      ]);
      await ok(w, "get", "/api/factory/bilingual-snapshots/diagnose");
    }));
});
