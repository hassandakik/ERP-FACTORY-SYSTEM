/**
 * A Retail shop's day: sales looked up and exported with every filter, returns,
 * exchanges and cancellations, stock moved, adjusted and counted, and the shift
 * drawer, for a manager and for a cashier tied to one store.
 */
import { describe, expect, it } from "vitest";

import { defined } from "@shared/defined";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";

const retail = "/api/pos/retail";
let keys = 0;
const key = () => `retail-shop-test-${++keys}`;

async function shop(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const annex = await insert("locations", { company_id: w.companyId, code: `${w.tag}L2`, name: "Annex" });
  const product = async (code: string, barcode: string) => {
    const made = await w.agent.post("/api/retail/products").send({
      code,
      name: `${code} Linen`,
      brandName: "Acme",
      variants: [
        { size: "M", barcode, cost: 8, sellingPrice: 20, stocks: [{ locationId: w.locationId, quantity: 10 }] },
      ],
    });
    expect(made.status, made.text).toBeLessThan(300);
    return Number(made.body.variants[0].id);
  };
  const shirt = await product("SHIRT", "111");
  const shoe = await product("SHOE", "222");
  const customer = await insert("customers", { company_id: w.companyId, code: `${w.tag}C`, legal_name: "Ruth Phiri" });
  const sell = async (variantId: number, quantity: number, extra: object = {}) =>
    (
      await ok(
        w,
        "post",
        `${retail}/sales`,
        { locationId: w.locationId, idempotencyKey: key(), items: [{ variantId, quantity }], ...extra },
        201
      )
    ).sale;
  const stock = async (variantId: number) =>
    (
      await w.q<{ n: number }>(
        `SELECT quantity::float8 AS n FROM retail_variant_inventory WHERE variant_id = $1 AND location_id = $2`,
        [variantId, w.locationId]
      )
    )[0].n;
  const cashier = await w.agentFor("POS");
  const [user] = await w.q<{ id: string }>(
    `SELECT user_id AS id FROM user_company_roles WHERE company_id = $1 AND role = 'POS'`,
    [w.companyId]
  );
  const assign = (locationId: number) =>
    insert("user_locations", { user_id: user.id, company_id: w.companyId, location_id: locationId });
  return { insert, annex, shirt, shoe, customer, sell, stock, cashier, assign, cashierId: user.id };
}

const headers = (value: object) => encodeURIComponent(JSON.stringify({ filters: {}, ...value }));

describe("retail sales history", () => {
  it("finds, sorts, facets and exports sales by receipt, item, customer, date and store", () =>
    withFactoryWorld(
      async (w) => {
        const s = await shop(w);
        const walkIn = await s.sell(s.shirt, 1);
        const ruth = await s.sell(s.shoe, 2, { customerId: s.customer });
        const ids = async (query: string) => {
          const body = await ok(w, "get", `${retail}/sales/search-page?${query}`);
          return body.items.map((row: { id: number }) => row.id);
        };
        expect(await ids("")).toEqual([ruth.id, walkIn.id]);
        expect(await ids(`receipt=R-${walkIn.id}`)).toEqual([walkIn.id]);
        expect(await ids("receipt=hello")).toEqual([]);
        expect(await ids(`customerId=${s.customer}&locationId=${w.locationId}`)).toEqual([ruth.id]);
        expect(await ids("barcode=222")).toEqual([ruth.id]);
        expect(await ids("search=shirt")).toEqual([walkIn.id]);
        expect(await ids("dateFrom=2020-01-01&dateTo=2099-01-01&pageSize=1&page=9")).toEqual([walkIn.id]);
        expect(await ids("dateTo=2020-01-01")).toEqual([]);
        const conditions = (field: string, operator: string, value: string, end?: string) =>
          ids(`headerFilters=${headers({ conditions: { [field]: { operator, value, end } } })}`);
        expect(await conditions("customer", "contains", "ruth")).toEqual([ruth.id]);
        expect(await conditions("customer", "equals", "walk-in")).toEqual([walkIn.id]);
        expect(await conditions("receipt", "gt", String(walkIn.id))).toEqual([ruth.id]);
        expect(await conditions("receipt", "lt", String(ruth.id))).toEqual([walkIn.id]);
        expect(await conditions("receipt", "between", String(walkIn.id), String(ruth.id))).toHaveLength(2);
        expect(await conditions("date", "lte", "2020-01-01")).toEqual([]);
        expect(await conditions("date", "gte", "2020-01-01")).toHaveLength(2);
        const chosen = (mode: string, values: (string | null)[]) =>
          ids(`headerFilters=${headers({ filters: { customer: { mode, values } } })}`);
        expect(await chosen("include", ["Ruth Phiri"])).toEqual([ruth.id]);
        expect(await chosen("exclude", ["Ruth Phiri", null])).toEqual([walkIn.id]);
        expect(await ids(`headerFilters=${headers({ sort: { field: "customer", direction: "desc" } })}`)).toEqual([
          walkIn.id,
          ruth.id,
        ]);
        const facet = (query: string) => `${retail}/sales/search-page?headerSearch=${query}`;
        expect(await ok(w, "get", facet("&headerField=customer"))).toEqual({
          values: ["Ruth Phiri", "Walk-in"],
          nextOffset: null,
        });
        expect((await ok(w, "get", facet("ruth&headerField=customer&headerOffset=0"))).values).toEqual(["Ruth Phiri"]);

        const found = async (query: string) =>
          (await ok(w, "get", `${retail}/sales/search?${query}`)).map((row: { id: number }) => row.id);
        expect(await found("barcode=nothing")).toEqual([]);
        expect(await found("receipt=none")).toEqual([]);
        expect(await found(`receipt=%23${ruth.id}&dateFrom=2020-01-01&dateTo=2099-01-01&limit=5`)).toEqual([ruth.id]);

        const csv = async (query: string) => (await w.agent.get(`${retail}/sales/export.csv?${query}`)).text.trim();
        expect((await csv("")).split("\n")).toHaveLength(3);
        expect(await csv(`barcode=222&locationId=${w.locationId}`)).toContain("Ruth Phiri");
        expect(await csv("search=shirt")).toContain("Walk-in");
        await expectReplies(w, [
          ["get", `${retail}/sales/search-page?headerFilters=x`, null, 400, "Invalid column filters"],
          ["get", `${retail}/sales/search-page?timeZone=Mars/Base`, null, 400, "Invalid time zone"],
          ["get", `${retail}/sales/search-page?page=1.5`, null, 400, "Invalid page"],
          ["get", facet("&headerField=price"), null, 400, "Invalid column facet request"],
          ["get", `${retail}/sales/export.csv?dateFrom=2026-02-02&dateTo=2026-01-01`, null, 400, "date range"],
          ["get", `${retail}/sales/export.csv?dateFrom=never`, null, 400, "date range"],
          ["get", `${retail}/sales/export.csv?headerFilters=x`, null, 400, "Invalid column filters"],
          ["get", `${retail}/sales/export.csv?timeZone=a%20b`, null, 400, "Invalid time zone"],
          ["get", `${retail}/customers/${MISSING_ID}/history`, null, 404, "Customer not found"],
          ["get", `${retail}/customers/x/history`, null, 400, "Invalid customer"],
        ]);
        const history = await ok(w, "get", `${retail}/customers/${s.customer}/history`);
        expect(history.summary).toMatchObject({ saleCount: 1, totalSpent: 40, totalRefunded: 0 });
      },
      { companyType: "retail" }
    ));

  it("is limited to the cashier's own store", () =>
    withFactoryWorld(
      async (w) => {
        const s = await shop(w);
        const sale = await s.sell(s.shirt, 1, { customerId: s.customer });
        const paths = [
          "/sales/search-page",
          "/sales/search",
          "/sales/export.csv",
          "/movements",
          `/customers/${s.customer}/history`,
          "/stock-counts/report",
        ];
        for (const path of paths) expect((await s.cashier.get(retail + path)).status, path).toBe(403);
        await s.assign(s.annex);
        const seen = async (path: string) => (await s.cashier.get(retail + path)).body;
        expect((await seen("/sales/search-page")).total).toBe(0);
        expect(await seen("/movements")).toEqual([]);
        expect((await seen(`/customers/${s.customer}/history`)).summary.saleCount).toBe(0);
        await s.assign(w.locationId);
        expect((await seen("/sales/search-page")).items[0].id).toBe(sale.id);
        expect((await seen(`/movements?locationId=${w.locationId}`)).length).toBeGreaterThan(0);
        const cancel = { locationId: s.annex, idempotencyKey: key() };
        const move = { fromLocationId: w.locationId, toLocationId: s.annex, variantId: s.shirt, quantity: 1 };
        for (const [path, body] of [
          ["/transfers", { ...move, idempotencyKey: key() }],
          [
            "/adjustments",
            { variantId: s.shirt, locationId: w.locationId, quantityDelta: 1, reason: "x", idempotencyKey: key() },
          ],
        ] as const)
          expect((await s.cashier.post(retail + path).send(body)).status, path).toBe(403);
        expect((await s.cashier.post(`${retail}/sales/${sale.id}/cancel`).send(cancel)).status).toBeGreaterThan(399);
        expect(await s.stock(s.shirt)).toBe(9);
      },
      { companyType: "retail" }
    ));
});

describe("changing retail stock", () => {
  it("adjusts, moves, exchanges and cancels once per request", () =>
    withFactoryWorld(
      async (w) => {
        const s = await shop(w);
        const adjust = { variantId: s.shirt, locationId: w.locationId, quantityDelta: -2, reason: "Damaged" };
        const once = { ...adjust, idempotencyKey: key() };
        await ok(w, "post", `${retail}/adjustments`, once, 201);
        expect(await ok(w, "post", `${retail}/adjustments`, once)).toMatchObject({ replayed: true });
        expect(await s.stock(s.shirt)).toBe(8);
        const move = { fromLocationId: w.locationId, toLocationId: s.annex, variantId: s.shirt, quantity: 3 };
        const shipped = { ...move, idempotencyKey: key() };
        await ok(w, "post", `${retail}/transfers`, shipped, 201);
        await ok(w, "post", `${retail}/transfers`, shipped, 200);
        expect(await s.stock(s.shirt)).toBe(5);

        const sale = await s.sell(s.shirt, 2);
        const item = defined(sale.items[0], "sold line").id;
        const exchange = {
          saleId: sale.id,
          locationId: w.locationId,
          idempotencyKey: key(),
          notes: "Wrong size",
          returnItems: [{ saleItemId: item, quantity: 1 }],
          newItems: [{ variantId: s.shoe, quantity: 1 }],
        };
        await ok(w, "post", `${retail}/exchanges`, exchange, 201);
        expect([await s.stock(s.shirt), await s.stock(s.shoe)]).toEqual([4, 9]);
        await ok(w, "post", `${retail}/exchanges`, exchange, 200);
        expect([await s.stock(s.shirt), await s.stock(s.shoe)]).toEqual([4, 9]);

        const other = await s.sell(s.shoe, 2);
        const cancel = { locationId: w.locationId, idempotencyKey: key(), reason: "Mistake" };
        await ok(w, "post", `${retail}/sales/${other.id}/cancel`, cancel, 201);
        expect(await s.stock(s.shoe)).toBe(9);
        const [voided] = await w.q(`SELECT status FROM retail_pos_sales WHERE id = $1`, [other.id]);
        expect(voided).toEqual({ status: "canceled" });
        await ok(w, "post", `${retail}/sales/${other.id}/cancel`, { ...cancel, idempotencyKey: key() });
        expect(await s.stock(s.shoe)).toBe(9);
        await expectReplies(w, [
          [
            "post",
            `${retail}/transfers`,
            { ...move, toLocationId: w.locationId, idempotencyKey: key() },
            400,
            "different",
          ],
          ["post", `${retail}/transfers`, { ...move, toLocationId: MISSING_ID, idempotencyKey: key() }, 400],
          ["post", `${retail}/sales/${MISSING_ID}/cancel`, { ...cancel, idempotencyKey: key() }, 400, "not found"],
          [
            "post",
            `${retail}/sales/${sale.id}/cancel`,
            { ...cancel, idempotencyKey: once.idempotencyKey },
            400,
            "already used",
          ],
          ["post", `${retail}/exchanges`, { ...exchange, idempotencyKey: once.idempotencyKey }, 400, "already used"],
        ]);
      },
      { companyType: "retail" }
    ));

  it("counts a store by barcode or variant and reports the difference", () =>
    withFactoryWorld(
      async (w) => {
        const s = await shop(w);
        const url = `${retail}/stock-counts`;
        const body = { locationId: w.locationId, includeAllVariants: true, startNow: true, notes: "Monthly" };
        const made = await w.agent.post(url).send(body);
        expect(made.status, made.text).toBeLessThan(300);
        const id = Number(made.body.id ?? made.body.session?.id);
        await ok(w, "post", `${url}/${id}/scan`, { barcode: "111" });
        await ok(w, "post", `${url}/${id}/scan`, { variantId: s.shoe, quantity: 9, mode: "set", note: "Shelf" });
        await expectReplies(w, [
          ["post", `${url}/${id}/scan`, { barcode: "nope" }, 404, "No retail variant matches barcode nope"],
          ["get", `${url}/page?headerFilters=x`, null, 400, "Invalid column filters"],
          ["get", `${url}/page?page=1.5`, null, 400, "Invalid page"],
          ["get", `${url}/page?timeZone=a%20b`, null, 400, "Invalid time zone"],
          ["get", `${url}/page?headerField=nope`, null, 400, "Invalid column facet request"],
          ["get", `${url}/${MISSING_ID}`, null, 404],
          ["get", `${url}/${MISSING_ID}/variance`, null, 404],
        ]);
        const range = "from=2020-01-01&to=2099-01-01&limit=5";
        expect(await ok(w, "get", `${url}?${range}&locationId=${w.locationId}`)).toHaveLength(1);
        expect(await ok(w, "get", `${url}?status=finalized&from=2020-01-01`)).toEqual([]);
        const report = await ok(w, "get", `${url}/report?${range}`);
        expect(report.sessions ?? report.items).toHaveLength(1);
        const csv = await w.agent.get(`${url}/report?format=csv`);
        expect(csv.headers["content-type"]).toContain("text/csv");
        expect(csv.text.split("\n")[0]).toContain("Session");
        expect(csv.text).toContain("Yard");
      },
      { companyType: "retail" }
    ));
});

describe("cashier shifts", () => {
  it("open at an assigned store, are the cashier's own and close once", () =>
    withFactoryWorld(
      async (w) => {
        const s = await shop(w);
        const url = "/api/pos/shifts";
        const open = { locationId: w.locationId };
        const send = async (path: string, body: object) => {
          const res = await s.cashier.post(url + path).send(body);
          return [res.status, res.body.message ?? null];
        };
        expect(await send("/open", open)).toEqual([403, "You are not allowed to use this POS location."]);
        await s.assign(w.locationId);
        const mine = await s.cashier.post(`${url}/open`).send({ ...open, posStation: "1" });
        expect(mine.body).toMatchObject({ status: "open", posStation: 1 });
        expect((await send("/open", open))[0]).toBe(400);
        const managers = await ok(w, "post", `${url}/open`, open);
        const history = await s.cashier.get(`${url}/history?locationId=${w.locationId}`);
        expect(history.body.map((row: { id: number }) => row.id)).toEqual([mine.body.id]);
        expect(await ok(w, "get", `${url}/history?locationId=${w.locationId}&limit=9`)).toHaveLength(2);
        expect((await s.cashier.get(`${url}/${managers.id}`)).status).toBe(403);
        expect((await s.cashier.get(`${url}/${mine.body.id}`)).body.id).toBe(mine.body.id);
        const close = `/${mine.body.id}/close`;
        expect(await send(`/${managers.id}/close`, { closingCash: "0" })).toEqual([
          403,
          "You can only close your own shifts",
        ]);
        expect((await send(close, { closingCash: "abc" }))[0]).toBe(400);
        expect((await send(close, { closingCash: "0", notes: "ok" }))[0]).toBe(200);
        expect(await send(close, { closingCash: "0" })).toEqual([400, "Shift is already closed"]);
        await expectReplies(w, [
          ["post", `${url}/open`, { locationId: MISSING_ID }, 403, "Invalid location"],
          ["post", `${url}/${MISSING_ID}/close`, { closingCash: "0" }, 404],
          ["get", `${url}/current`, null, 400],
          ["get", `${url}/current?locationId=${MISSING_ID}`, null, 403],
        ]);
      },
      { companyType: "retail" }
    ));
});
