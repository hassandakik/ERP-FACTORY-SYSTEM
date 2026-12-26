/** Factory bale lists, container diagnostics and the supplier and raw-stock spreadsheets. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { DAY, failStatements, stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, ok } from "./helpers/routeReplies";

afterEach(() => vi.restoreAllMocks());

async function bales(w: FactoryWorld) {
  const s = await stockRows(w);
  const company_id = w.companyId;
  const product = async (code: string, category_id: number) =>
    s.insert("factory_bale_products", { company_id, name: code, code, article_code: code, category_id });
  const clothes = await s.insert("factory_categories", { company_id, name: "Clothes" });
  const shoes = await s.insert("factory_categories", { company_id, name: "Shoes" });
  const coats = await product("COAT", clothes);
  const boots = await product("BOOT", shoes);
  const worker = (full_name: string) => s.insert("factory_workers", { company_id, full_name });
  const ali = await worker("Ali");
  const omar = await worker("Omar");
  const bale = (reference_number: string, product_id: number, article_code: string, finalized_by: number) =>
    s.insert("factory_bales", {
      company_id,
      reference_number,
      product_id,
      article_code,
      finalized_by,
      status: "IN_STOCK",
      stock_entry_date: DAY,
      finalized_at: `${DAY} 10:00`,
      weight_kg: "50",
      erp_location_id: w.locationId,
    });
  const ids = {
    B1: await bale("B1", coats, "COAT", ali),
    B2: await bale("B2", coats, "COAT", ali),
    B3: await bale("B3", boots, "BOOT", omar),
  };
  const customer_id = await s.insert("customers", { company_id, code: "CU", legal_name: "Buyer" });
  const order = async (status: string, bale_id: number, bale_reference: string) => {
    const order_id = await s.insert("customer_orders", {
      company_id,
      customer_id,
      order_date: DAY,
      status,
      location_id: w.locationId,
    });
    await s.insert("customer_order_bales", {
      order_id,
      bale_id,
      bale_reference,
      price_used: "10",
      location_id: w.locationId,
      weight: "50",
    });
  };
  return { ...s, clothes, shoes, coats, boots, ali, omar, ids, order };
}

type Bale = { referenceNumber: string };
const references = (rows: Bale[]) => rows.map((row) => row.referenceNumber).sort();

describe("bales in stock", () => {
  it("ground scan leaves out a bale promised to an order and the stock list marks it", () =>
    withFactoryWorld(async (w) => {
      const s = await bales(w);
      await s.order("VERIFIED", s.ids.B1, "B1");
      const scan = await ok(w, "get", "/api/factory/stock-entry/in-stock?groundScan=1");
      expect(references(scan)).toEqual(["B2", "B3"]);
      const nonBale = JSON.stringify({ nonBalePriorityProductIds: [s.boots] });
      await w.q(
        `INSERT INTO factory_settings (company_id, extra_settings) VALUES ($1, $2::jsonb)
         ON CONFLICT (company_id) DO UPDATE SET extra_settings = EXCLUDED.extra_settings`,
        [w.companyId, nonBale]
      );
      expect(references(await ok(w, "get", "/api/factory/stock-entry/in-stock?groundScan=1"))).toEqual(["B2"]);
      const here = new URLSearchParams({ articleCode: "COAT", locationId: String(w.locationId) });
      const listed = await ok(w, "get", `/api/factory/bale-stock-list?${here}`);
      const promised = listed.map((row: Bale & { blockedByOrder: boolean }) => [
        row.referenceNumber,
        row.blockedByOrder,
      ]);
      expect(promised.sort()).toEqual([
        ["B1", true],
        ["B2", false],
      ]);
      const elsewhere = await s.place("Shop");
      expect(await ok(w, "get", `/api/factory/bale-stock-list?articleCode=COAT&locationId=${elsewhere}`)).toEqual([]);
      const counts = await ok(w, "get", `/api/factory/bale-stock-count?articleCodes=COAT,BOOT,NONE`);
      expect(counts).toMatchObject({ COAT: 1, BOOT: 1 });
      expect(counts.NONE ?? 0).toBe(0);
    }));

  it("a database fault is reported and never read as no stock", () =>
    withFactoryWorld(async (w) => {
      await bales(w);
      const recover = failStatements(w, /from "?factory_bales/i);
      await expectReplies(w, [
        ["get", "/api/factory/bale-stock-list?articleCode=COAT", null, 500],
        ["get", "/api/factory/bale-stock-count?articleCodes=COAT", null, 500],
        ["get", `/api/factory/bales/stock-entry-history?startDate=${DAY}&endDate=${DAY}&pagination=1`, null, 500],
      ]);
      recover();
      const repaired = failStatements(w, /from "factory_bale_products"/i);
      await expectReplies(w, [
        ["get", `/api/factory/location-inventory/${w.locationId}`, null, 500],
        ["get", `/api/factory/location-inventory/${w.locationId}/available`, null, 500],
      ]);
      repaired();
    }));

  it("the book of a location is closed to someone assigned to another one", () =>
    withFactoryWorld(async (w) => {
      const s = await bales(w);
      const shop = await s.place("Shop");
      const manager = await w.agentFor("Manager");
      await w.q("UPDATE user_company_roles SET assigned_location_id = $1 WHERE company_id = $2 AND role = 'Manager'", [
        shop,
        w.companyId,
      ]);
      const refused = await manager.get(`/api/factory/location-inventory/${w.locationId}?view=book`);
      expect(refused.status, refused.text).toBe(403);
      expect(refused.body.message).toBe("Location is outside your assigned factory inventory.");
      expect((await manager.get(`/api/factory/location-inventory/${shop}?view=book`)).status).toBe(200);
    }));

  it("the entry history narrows by worker, worker category, product and product category", () =>
    withFactoryWorld(async (w) => {
      const s = await bales(w);
      const pressers = await s.insert("factory_worker_categories", {
        company_id: w.companyId,
        name: "Pressers",
        worker_ids: JSON.stringify([s.omar]),
      });
      const found = async (filter: Record<string, string | number>) => {
        const filters = new URLSearchParams({ startDate: DAY, endDate: DAY, pagination: "1" });
        for (const [name, value] of Object.entries(filter)) filters.set(name, String(value));
        const url = `/api/factory/bales/stock-entry-history?${filters}`;
        const page = await ok(w, "get", url);
        return references(page.items.flatMap((group: { bales: Bale[] }) => group.bales));
      };
      expect(await found({ workerId: s.ali })).toEqual(["B1", "B2"]);
      expect(await found({ workerCategoryId: pressers })).toEqual(["B3"]);
      expect(await found({ productId: s.boots })).toEqual(["B3"]);
      expect(await found({ categoryId: s.clothes })).toEqual(["B1", "B2"]);
      expect(await found({ categoryId: [s.clothes, s.shoes].join(",") })).toEqual(["B1", "B2", "B3"]);
    }));
});

describe("container offload diagnostics", () => {
  it("points at lines without a usable quantity and at the same item twice on one order", () =>
    withFactoryWorld(
      async (w) => {
        const s = await stockRows(w);
        const shirts = await s.item("Shirts");
        const hats = await s.item("Hats");
        const supplier_id = await s.supplier();
        const container_id = await s.container({ supplier_id });
        const po_id = await s.insert("purchase_orders", {
          company_id: w.companyId,
          container_id,
          supplier_id,
          po_number: "PO-1",
        });
        const line = (stock_item_id: number, quantity: string) =>
          s.insert("po_line_items", { po_id, stock_item_id, item_name: "x", quantity, rate: "1", line_total: "1" });
        const first = await line(shirts, "5");
        const second = await line(shirts, "2");
        const empty = await line(hats, "0");
        const unreadable = await line(await s.item("Belts"), "NaN");
        const report = await ok(w, "get", `/api/containers/${container_id}/offload-diagnostics`);
        const text = JSON.stringify(report);
        expect(text).toContain("Duplicate: 2 entries for same stock item in same PO");
        const lines: { lineItemId: number; isValid: boolean; issues: string[] }[] = Object.values(report)
          .filter(Array.isArray)
          .flat()
          .filter((row) => typeof row === "object" && row !== null && "isValid" in row);
        const issues = (id: number) => lines.find((row) => row.lineItemId === id);
        for (const id of [first, second]) expect(issues(id)).toMatchObject({ isValid: false });
        expect(issues(empty)).toMatchObject({ isValid: false, issues: ["Zero or negative quantity"] });
        expect(issues(unreadable)).toMatchObject({ isValid: false, issues: ["Blank or invalid quantity"] });
      },
      { companyType: "erp" }
    ));
});

describe("factory spreadsheets", () => {
  it("a row the database refuses is listed, the others are kept, and a fault stores nothing", () =>
    withFactoryWorld(async (w) => {
      const raw = (containerNumber: string, receivedKg: string) => ({ containerNumber, receivedKg, costPerKg: "2" });
      const suppliers = "/api/factory/import/suppliers";
      const rawStock = "/api/factory/import/raw-stock";
      const names = await ok(w, "post", suppliers, {
        suppliers: [{ name: "Good" }, { name: "Bad", openingBalance: "lots" }],
      });
      expect(names).toMatchObject({ imported: 1, updated: 0, errors: [expect.stringMatching(/^Row 2: /)] });
      const stock = await ok(w, "post", rawStock, { items: [raw("C1", "100"), raw("C2", "many")] });
      expect(stock).toMatchObject({ imported: 1, errors: [expect.stringMatching(/^Row 2: /)] });
      const held = () =>
        w.q("SELECT received_kg::float8 AS kg FROM factory_raw_stock WHERE company_id = $1", [w.companyId]);
      expect(await held()).toEqual([{ kg: 100 }]);
      const recover = failStatements(w, /gl_inventory_cutovers/i);
      await expectReplies(w, [["post", rawStock, { items: [raw("C3", "50")] }, 500]]);
      recover();
      expect(await held()).toEqual([{ kg: 100 }]);
    }));
});
