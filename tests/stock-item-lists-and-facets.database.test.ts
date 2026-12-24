/** The company's stock item lists: filters, column values, offline pages and stock value by role. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { rowInserter } from "./helpers/insertRow";
import { expectReplies, ok, type Reply } from "./helpers/routeReplies";

const LIST = "/api/stock-items";
const OFFLINE_ITEMS = `${LIST}?profile=offline-pages`;

async function items(w: FactoryWorld) {
  const row = rowInserter(w.one);
  const company_id = w.companyId;
  const group = await row("stock_groups", { company_id, code: "G", name: "Shoes" });
  const grade = await row("stock_grades", { company_id, name: "Cream" });
  const category = await row("stock_categories", { company_id, name: "Winter" });
  const item = (code: string, name: string, extra: object = {}) =>
    row("stock_items", { company_id, code, name, uom: "PCS", ...extra });
  const boots = await item("BT-1", "Boots (long)", { stock_group_id: group, grade_id: grade, category_id: category });
  await item("SN-1", "Sneakers", { stock_group_id: group });
  await item("OLD", "Old hats", { active: false });
  await row("inventory", {
    company_id,
    location_id: w.locationId,
    stock_item_id: boots,
    quantity: 4,
    average_rate: 10,
    total_value: 40,
  });
  return { group, grade, category, boots };
}
const names = (rows: { name: string }[]) => rows.map((row) => row.name).sort();

describe("stock item lists", () => {
  it("narrow by search, group, grade, category and status, and answer each column's values", () =>
    withFactoryWorld(
      async (w) => {
        const { group, grade, category } = await items(w);
        const all = ["Boots (long)", "Old hats", "Sneakers"];
        const wanted: [string, string[]][] = [
          ["", all],
          ["&search=boots", all.slice(0, 1)],
          [`&stockGroupId=${group}`, ["Boots (long)", "Sneakers"]],
          ["&stockGroupId=all&gradeId=all&categoryId=all", all],
          [`&gradeId=${grade}`, all.slice(0, 1)],
          ["&gradeId=none", ["Old hats", "Sneakers"]],
          [`&categoryId=${category}`, all.slice(0, 1)],
          ["&categoryId=none&active=true", ["Sneakers"]],
          ["&active=false", ["Old hats"]],
        ];
        for (const [query, expected] of wanted) {
          const page = await ok(w, "get", `${LIST}?page=1&pageSize=50${query}`);
          expect(names(page.data), query).toEqual(expected);
          expect(page.total, query).toBe(expected.length);
        }
        const column = await ok(w, "get", `${LIST}?page=1&headerField=group`);
        expect(JSON.stringify(column)).toContain("Shoes");
        const bad: Reply[] = [
          ["headerFilters=%7Bbroken", "Invalid stock item column filters"],
          ["headerField=price", "Invalid stock item column"],
          ["headerField=group&headerOffset=x", "Invalid column value search"],
          ["headerField=group&headerOffset=100001", "Invalid column value search"],
          [`headerField=group&headerSearch=${"a".repeat(501)}`, "Invalid column value search"],
          ["headerField=group&headerSearch=a&headerSearch=b", "Invalid column value search"],
        ].map(([query, message]): Reply => ["get", `${LIST}?page=1&${query}`, null, 400, message]);
        await expectReplies(w, bad);
      },
      { companyType: "erp" }
    ));

  it("prepare offline pages for the same filters and refuse anything outside them", () =>
    withFactoryWorld(
      async (w) => {
        const { group, grade, category } = await items(w);
        const pages = async (query: string) => (await ok(w, "get", `${OFFLINE_ITEMS}&pageSize=100${query}`)).pages;
        const [boots] = await pages(
          `&search=bt-1&stockGroupId=${group}&gradeId=${grade}&categoryId=${category}&active=true`
        );
        expect(names(boots.data)).toEqual(["Boots (long)"]);
        const [idle] = await pages("&gradeId=none&categoryId=none&active=false&stockGroupId=all");
        expect(names(idle.data)).toEqual(["Old hats"]);
        const [none] = await pages("&search=nothing&active=all");
        expect(none).toMatchObject({ page: 1, total: 0, totalPages: 0, data: [] });
        await expectReplies(
          w,
          [
            ["stockGroupId=x", "Invalid stock group"],
            ["gradeId=0", "Invalid grade"],
            ["categoryId=-1", "Invalid category"],
            ["active=maybe", "Invalid active filter"],
            [`search=${"a".repeat(101)}`, "search is too long"],
            ["headerFilters=%7Bbroken", "Invalid stock item column filters"],
            ["supplierId=1", "Unsupported offline Stock Items scope"],
          ].map(([query, message]): Reply => ["get", `${OFFLINE_ITEMS}&pageSize=100&${query}`, null, 400, message])
        );
        await expectReplies(w, [["get", `${OFFLINE_ITEMS}&pageSize=7`, null, 400, "page size"]]);
      },
      { companyType: "erp" }
    ));

  it("serve the stock query directory online and offline", () =>
    withFactoryWorld(
      async (w) => {
        await items(w);
        const online = await ok(w, "get", "/api/stock-query/directory?search=sn-1");
        expect(online).toMatchObject({ total: 1, page: 1, data: [{ name: "Sneakers" }] });
        const offline = "/api/offline-reports/stock-query-page";
        const page = await ok(w, "get", `${offline}?page=1&pageSize=25&search=hats`);
        expect(names(page.data)).toEqual(["Old hats"]);
        const bad = (url: string, query: string, message: string): Reply => [
          "get",
          `${url}?${query}`,
          null,
          400,
          message,
        ];
        await expectReplies(w, [
          bad("/api/stock-query/directory", "headerFilters=%7Bbroken", "Invalid Stock Query column filters"),
          bad("/api/stock-query/directory", "headerField=price", "Invalid Stock Query column"),
          bad("/api/stock-query/directory", "headerField=name&headerOffset=x", "Invalid column value search"),
          bad(offline, "page=0&pageSize=25", "Invalid Stock Query page"),
          bad(offline, "page=1&pageSize=30", "Unsupported Stock Query page size"),
          bad(offline, `page=1&pageSize=25&search=${"a".repeat(101)}`, "Invalid Stock Query search"),
          bad(offline, "page=1&pageSize=25&headerFilters=%7Bbroken", "Invalid Stock Query column filters"),
          bad(offline, "page=1&pageSize=25&locationId=3", "Unsupported offline Stock Query scope"),
        ]);
      },
      { companyType: "erp" }
    ));

  it("show stock balances to office users but not to a sales terminal", () =>
    withFactoryWorld(
      async (w) => {
        const { boots, group } = await items(w);
        const url = `/api/inventory?page=1&pageSize=50&locationId=${w.locationId}&stockGroupId=${group}&search=boots`;
        for (const extra of ["", "&valuation=financial"]) {
          const page = await ok(w, "get", url + extra);
          expect(page).toMatchObject({ total: 1, data: [{ stockItemId: boots }] });
          expect(Number(page.data[0].quantity)).toBe(4);
        }
        const till = await w.agentFor("POS");
        const res = await till.get(url);
        expect(res.status).toBe(403);
      },
      { companyType: "erp" }
    ));

  it("create an item with its opening value and refuse a missing group or a used code", () =>
    withFactoryWorld(
      async (w) => {
        const { group } = await items(w);
        const body = { code: "NEW", name: "New", uom: "PCS", stockGroupId: group };
        const made = await ok(w, "post", LIST, { ...body, openingQty: "3", openingRate: "1.35" }, 201);
        expect(Number(made.openingValue)).toBe(4.05);
        await ok(w, "post", LIST, { ...body, code: "NEW2" }, 201);
        await expectReplies(w, [
          ["post", LIST, { ...body, stockGroupId: null, code: "N3" }, 400, "Stock Group is required"],
          ["post", LIST, body, 400, "already exists in this company"],
        ]);
        const audit = await w.q(
          `SELECT changes FROM audit_log WHERE company_id = $1 AND table_name = 'stock_items' ORDER BY id`,
          [w.companyId]
        );
        expect(audit).toHaveLength(2);
        expect(audit[1]).toMatchObject({ changes: { code: { new: "NEW2" }, uom: { new: "PCS" } } });
      },
      { companyType: "erp" }
    ));
});
