/** The stock count history page: column filters, comparisons, facets and location access on real sessions. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { rowInserter } from "./helpers/insertRow";

describe("retail stock count history", () => {
  it("filters by value, comparison and blanks, and lists the values of a column", async () => {
    await withFactoryWorld(
      async ({ agent, companyId, locationId, one, tag, userId }) => {
        const insert = rowInserter(one);
        const shop = await insert("locations", { company_id: companyId, code: `${tag}S`, name: "Shop" });
        const session = (code: string, extra: Record<string, unknown>) =>
          insert("retail_stock_count_sessions", {
            company_id: companyId,
            code,
            created_by: userId,
            location_id: locationId,
            created_at: "2026-02-01 12:00:00",
            ...extra,
          });
        await session("SC-1", { status: "finalized", finalized_at: "2026-02-03 23:30:00", line_count: 5 });
        await session("SC-2", {
          status: "draft",
          line_count: 10,
          location_id: shop,
          created_at: "2026-02-10 12:00:00",
        });
        await session("ALT-3", { status: "finalized", finalized_at: "2026-02-20 12:00:00", line_count: 15 });

        const page = async (query: Record<string, unknown>) =>
          agent.get("/api/pos/retail/stock-counts/page").query({ timeZone: "UTC", ...query });
        const codes = async (headers: { filters?: unknown; conditions?: unknown }, query = {}) => {
          const res = await page({ headerFilters: JSON.stringify({ filters: {}, ...headers }), ...query });
          expect(res.status, res.text).toBe(200);
          return res.body.items.map((row: { code: string }) => row.code).sort();
        };
        const all = ["ALT-3", "SC-1", "SC-2"];
        expect(await codes({})).toEqual(all);
        expect(await codes({ filters: { lines: { mode: "include", values: ["5", "15"] } } })).toEqual([
          "ALT-3",
          "SC-1",
        ]);
        expect(await codes({ filters: { lines: { mode: "exclude", values: ["5"] } } })).toEqual(["ALT-3", "SC-2"]);
        expect(await codes({ filters: { finalized: { mode: "include", values: [null] } } })).toEqual(["SC-2"]);
        expect(await codes({ filters: { finalized: { mode: "exclude", values: [null] } } })).toEqual(["ALT-3", "SC-1"]);
        const when = (field: string, operator: string, value: string, end?: string) =>
          codes({ conditions: { [field]: end === undefined ? { operator, value } : { operator, value, end } } });
        expect(await when("session", "contains", "sc-")).toEqual(["SC-1", "SC-2"]);
        expect(await when("session", "equals", "alt-3")).toEqual(["ALT-3"]);
        expect(await when("lines", "equals", "10")).toEqual(["SC-2"]);
        expect(await when("lines", "gt", "10")).toEqual(["ALT-3"]);
        expect(await when("lines", "lt", "10")).toEqual(["SC-1"]);
        expect(await when("lines", "gte", "10")).toEqual(["ALT-3", "SC-2"]);
        expect(await when("created", "lte", "2026-02-01")).toEqual(["ALT-3", "SC-1"]);
        expect(await when("created", "between", "2026-02-02", "2026-02-28")).toEqual(["SC-2"]);
        expect(await codes({}, { locationId: shop })).toEqual(["SC-2"]);
        expect(await codes({}, { status: "draft" })).toEqual(["SC-2"]);

        const facet = await page({ headerField: "location", headerSearch: "sh" });
        expect(facet.body).toEqual({ values: ["Shop"], nextOffset: null });
        const finalized = await page({ headerField: "finalized", headerSearch: "" });
        expect(finalized.body.values, finalized.text).toEqual(["2026-02-03", "2026-02-20", null]);
        const beirut = await page({ headerField: "finalized", headerSearch: "", timeZone: "Asia/Beirut" });
        expect(beirut.body.values).toEqual(["2026-02-04", "2026-02-20", null]);
        expect((await page({ headerField: "secret" })).status).toBe(400);
        expect((await page({ timeZone: "x;drop" })).status).toBe(400);
        expect((await page({ headerFilters: "{" })).body.message).toBe("Invalid column filters");
      },
      { companyType: "retail" }
    );
  });
});
