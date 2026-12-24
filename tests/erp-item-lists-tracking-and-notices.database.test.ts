/**
 * Everyday ERP lists: stock items with their filters and edits, the containers
 * being tracked with filters, columns and continuous pages, activity per
 * country, foreign-currency reads and the notification centre.
 */
import { describe, expect, it } from "vitest";

import { ledger } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok, type Reply } from "./helpers/routeReplies";

const erp = { companyType: "erp" } as const;
const header = (value: object) => encodeURIComponent(JSON.stringify({ filters: {}, ...value }));

describe("stock items", () => {
  it("are filtered by group, grade, category, state and column, and edited field by field", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const company_id = w.companyId;
      const group = await insert("stock_groups", { company_id, code: `${w.tag}G`, name: "Summer" });
      const grade = await insert("stock_grades", { company_id, name: "A" });
      const category = await insert("stock_categories", { company_id, name: "Mens" });
      const item = (code: string, extra: Record<string, unknown> = {}) =>
        insert("stock_items", { company_id, code: `${w.tag}${code}`, name: code, uom: "BALE", ...extra });
      const shirt = await item("Shirt", { stock_group_id: group, grade_id: grade, category_id: category });
      const plain = await item("Plain");
      const old = await item("Old", { active: false });
      const list = async (query: string) => {
        const body = await ok(w, "get", `/api/stock-items?page=1&${query}`);
        return body.data.map((row: { id: number }) => row.id).sort((a: number, b: number) => a - b);
      };
      expect(await list("")).toEqual([shirt, plain, old]);
      expect(await list("search=shi")).toEqual([shirt]);
      expect(await list(`stockGroupId=${group}`)).toEqual([shirt]);
      expect(await list("stockGroupId=all&gradeId=all&categoryId=all")).toHaveLength(3);
      expect(await list(`gradeId=${grade}&categoryId=${category}`)).toEqual([shirt]);
      expect(await list("gradeId=none&categoryId=none")).toEqual([plain, old]);
      expect(await list("active=true")).toEqual([shirt, plain]);
      expect(await list("active=false")).toEqual([old]);
      const chosen = { filters: { name: { mode: "include", values: ["Plain"] } } };
      expect(await list(`headerFilters=${header(chosen)}`)).toEqual([plain]);
      const column = (query: string) => `/api/stock-items?page=1&headerField=${query}`;
      expect(JSON.stringify(await ok(w, "get", column("name&headerSearch=pla&headerOffset=0")))).toContain("Plain");

      const url = `/api/stock-items/${shirt}`;
      const edit = { uom: " KG ", gradeId: null, categoryId: null, sellingPrice: "", name: " Shirts ", active: false };
      expect(await ok(w, "patch", url, edit)).toMatchObject({
        uom: "KG",
        gradeId: null,
        categoryId: null,
        name: "Shirts",
        active: false,
      });
      expect(await ok(w, "patch", url, { gradeId: grade, categoryId: category })).toMatchObject({ gradeId: grade });
      const bad = (body: object, message: string): Reply => ["patch", url, body, 400, message];
      await expectReplies(w, [
        ["get", column("price"), null, 400, "Invalid stock item column"],
        ["get", column("name&headerOffset=x"), null, 400, "Invalid column value search"],
        ["get", "/api/stock-items?page=1&headerFilters=x", null, 400, "Invalid stock item column filters"],
        bad({ uom: " " }, "Unit of measure is required"),
        bad({ code: " " }, "Code is required"),
        bad({ name: " " }, "Name is required"),
        bad({ stockGroupId: null }, "Stock Group is required"),
        bad({ code: `${w.tag}Plain` }, "Stock item code already exists"),
        ["patch", `/api/stock-items/${MISSING_ID}`, { name: "x" }, 404],
        ["delete", `/api/stock-items/${MISSING_ID}`, null, 404],
        ["delete", `/api/stock-items/${old}`, null, 200],
      ]);
      expect(await list("")).toEqual([shirt, plain]);
    }, erp));
});

describe("container tracking and activity", () => {
  it("lists what is on the way with filters, columns, facets and continuous pages", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const supplier = await insert("suppliers", {
        company_id: w.companyId,
        code: `${w.tag}S`,
        legal_name: "Baler Ltd",
        email: "baler@example.test",
      });
      const container = (number: string, extra: Record<string, unknown>) =>
        insert("containers", {
          company_id: w.companyId,
          supplier_id: supplier,
          container_number: number,
          import_date: "2026-04-01",
          status: "OTW",
          ...extra,
        });
      const truck = { number_plate: "ABC 1", transporter: "Fast", agent: "Ann", tracking_location: "Border" };
      const a = await container("AAAU1", { ...truck, eta: "2026-05-01", shop_name: "Main" });
      const b = await container("BBBU2", { eta: "2026-06-01" });
      const c = await container("CCCU3", { status: "OFFLOADED", offload_date: "2026-04-20" });
      const done = await container("DDDU4", { status: "Completed" });
      const url = "/api/git/containers";
      const ids = async (query: string) => {
        const body = await ok(w, "get", `${url}?${query}`);
        return body.containers.map((row: { id: number }) => row.id);
      };
      expect((await ids("sort=ETA_ASC")).slice(0, 2)).toEqual([a, b]);
      expect(await ids("sort=ETA_DESC&pageSize=1&page=2")).toEqual([a]);
      expect(await ids("trucks=HAS_TRUCK")).toEqual([a]);
      expect(await ids("transporters=NO_TRANSPORTER&agents=NO_AGENT")).toEqual([b]);
      expect(await ids("locations=Border&agents=Ann")).toEqual([a]);
      expect(await ids("search=bbbu")).toEqual([b]);
      expect(await ids("containers=NONE&all=true")).toEqual([]);
      expect(await ids("profile=full&includeOffloaded=true&status=Completed")).toEqual([done]);
      expect(await ids("status=Completed")).toEqual([]);
      const picked = { filters: { container: { mode: "include", values: ["BBBU2"] } } };
      expect(await ids(`headerFilters=${header(picked)}`)).toEqual([b]);
      const facet = await ok(w, "get", `${url}?headerField=container&headerSearch=aaa&headerOffset=0`);
      expect(JSON.stringify(facet)).toContain("AAAU1");
      expect(JSON.stringify(facet)).not.toContain("BBBU2");

      const everywhere = await ok(w, "get", `${url}?allCompanies=true&containers=AAAU1`);
      expect([everywhere.mode, everywhere.containers[0].id]).toEqual(["all", a]);
      for (const scope of ["", "&allCompanies=true", "&profile=full"]) {
        const query = `${url}?continuous=1&limit=1&sort=ETA_ASC&containers=BBBU2&containers=AAAU1${scope}`;
        const first = await ok(w, "get", query);
        const cursor = first.nextCursor ?? first.cursor;
        const rows = first.rows ?? first.items ?? first.containers;
        expect(rows.map((row: { id: number }) => row.id)).toEqual([a]);
        const second = await ok(w, "get", `${query}&cursor=${encodeURIComponent(cursor)}`);
        expect((second.rows ?? second.items ?? second.containers).map((row: { id: number }) => row.id)).toEqual([b]);
      }
      const plates = await ok(w, "get", "/api/git/truck-location");
      expect(plates.containers.map((row: { id: number }) => row.id)).toEqual([a]);
      await expectReplies(w, [
        ["get", `${url}?headerFilters=x`, null, 400, "Invalid Tracking column filters"],
        ["get", `${url}?headerField=price`, null, 400, "Invalid Tracking column value request"],
        ["get", `${url}?headerField=container&headerOffset=x`, null, 400, "Invalid Tracking column value request"],
        ["get", `${url}?continuous=1&cursor=broken`, null, 400],
        ["get", `${url}?companyId=${MISSING_ID}`, null, 403],
      ]);

      await insert("container_offloads", {
        container_id: c,
        location_id: w.locationId,
        total_bales: "10",
        additional_cost_per_bale: "0",
        optional: false,
      });
      const activity = await ok(w, "get", "/api/stats/country-activity?days=7");
      const mine = activity.companies.find((row: { id: number }) => Number(row.id) === w.companyId);
      expect(mine).toMatchObject({ totalPurchases: 4, totalOffloads: 1 });
      expect(JSON.stringify(mine)).toContain("BBBU2");
      expect(activity.dateSeries.length).toBeGreaterThan(6);
    }, erp));
});

describe("foreign currency reads", () => {
  it("answer per account and refuse unknown accounts, kinds and dates", () =>
    withFactoryWorld(async (w) => {
      const url = "/api/accounts/multi-currency";
      const cash = await ledger(w, "1001", "Cash");
      expect(await ok(w, "get", `${url}/ledger/${cash}`)).toMatchObject({
        accountKind: "ledger",
        id: cash,
        historicalBaseBalance: "0.000000",
        unresolvedLegacyEntryCount: 0,
      });
      await expectReplies(w, [
        ["get", `${url}/ledger/${MISSING_ID}`, null, 404, "Cash/bank account not found"],
        ["get", `${url}/bank/${MISSING_ID}`, null, 404, "Cash/bank account not found"],
        ["get", `${url}/ledger/0`, null, 400, "Invalid account ID"],
        ["get", `${url}/customer/1`, null, 400, "Account kind must be ledger or bank"],
      ]);
    }, erp));
});

describe("notifications", () => {
  it("are filtered by kind, name their order's destination and are read one by one or all at once", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const customer = await insert("customers", { company_id: w.companyId, code: `${w.tag}C`, legal_name: "Ruth" });
      const order = await insert("customer_orders", {
        company_id: w.companyId,
        customer_id: customer,
        order_date: "2026-06-01",
        status: "LOADING",
        destination: " Dubai ",
      });
      const notice = (event_type: string, extra: Record<string, unknown> = {}) =>
        insert("notifications", {
          company_id: w.companyId,
          recipient_user_id: w.userId,
          event_type,
          title: event_type,
          message: "Something happened",
          ...extra,
        });
      const loading = await notice("LOADING_STARTED", {
        entity_type: "customer_order",
        entity_id: order,
        triggered_by_user_id: w.userId,
      });
      const invoice = await notice("INVOICE_PENDING", { entity_type: "customer_order", entity_id: MISSING_ID });
      const request = await notice("INTERCOMPANY_REQUEST", { triggered_by_user_id: "gone" });
      const url = "/api/notifications";
      type Notice = { id: number; message: string; triggeredByUsername: string | null; companyName: string | null };
      const list = async (query: string): Promise<Notice[]> => ok(w, "get", `${url}?${query}`);
      const ids = async (query: string) => (await list(query)).map((row) => row.id);
      expect(await list("type=loading")).toMatchObject([
        { id: loading, message: "Something happened — Destination: Dubai", triggeredByUsername: w.username },
      ]);
      expect(await list("type=invoice")).toMatchObject([
        { id: invoice, message: "Something happened", triggeredByUsername: null },
      ]);
      expect(await list("type=intercompany")).toMatchObject([{ id: request, triggeredByUsername: null }]);
      expect(await ids("type=factory")).toEqual([]);
      expect(await ids("type=erp")).toEqual([]);
      expect(await ids(`history=true&beforeId=${request}&limit=1`)).toEqual([invoice]);
      expect(await ok(w, "get", `${url}/unread-count`)).toEqual({ count: 3 });
      await ok(w, "post", `${url}/${loading}/read`, {});
      expect(await ids("unread=true")).toEqual([request, invoice]);
      await ok(w, "post", `${url}/read-all`, {});
      expect(await ok(w, "get", `${url}/unread-count`)).toEqual({ count: 0 });
      await expectReplies(w, [
        ["get", `${url}?beforeId=5`, null, 400, "History cursor requires history mode"],
        ["get", `${url}?limit=x`, null, 400, "Invalid notification query"],
      ]);
    }, erp));
});
