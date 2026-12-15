/**
 * The Sheets & Sacks movement log evaluates column rules in SQL before its
 * row limit: a rule reaches movements older than the latest `limit` rows, the
 * response says how many matched, facet lists use the toolbar scope and the
 * other rules, and money columns, header sorts and other companies are refused
 * or never seen.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const LOG = "/api/factory/sheets-sacks/log";
const rules = (value: unknown) => JSON.stringify(value);

async function seed(w: FactoryWorld) {
  const item = (companyId: number, name: string, type: string) =>
    w.one(
      `INSERT INTO factory_sheets_sacks (company_id, type, name, size, quantity, unit_price, pack_qty, pcs_per_pack)
       VALUES ($1, $2, $3, 'L', 100, '0.35', 4, 25) RETURNING id`,
      [companyId, type, name]
    );
  const sack = await item(w.companyId, "Sack 50kg", "SACK");
  const sheet = await item(w.companyId, "Sheet 2m", "SHEET");
  const move = (
    companyId: number,
    id: number,
    name: string,
    type: string,
    action: string,
    pieces: number,
    at: string,
    notes: string | null = null
  ) =>
    w.q(
      `INSERT INTO factory_sheets_sacks_log
         (company_id, item_id, item_name, item_type, action, pieces, packs, unit_price, total_value, notes, created_at)
       VALUES ($1, $2, $3, $4, $5, $6::int, 1, 0.35, $6::int * 0.35, $7, $8::timestamptz)`,
      [companyId, id, name, type, action, pieces, notes, at]
    );
  // The oldest movement is the only sheet restock: a limit of 3 never reaches it unfiltered.
  await move(w.companyId, sheet, "Sheet 2m", "SHEET", "IN", 40, "2026-11-20T08:00:00Z", "Opening sheets");
  await move(w.companyId, sack, "Sack 50kg", "SACK", "IN", 100, "2026-11-21T08:00:00Z");
  await move(w.companyId, sack, "Sack 50kg", "SACK", "OUT", 25, "2026-11-22T08:00:00Z", "Line 2");
  await move(w.companyId, sack, "Sack 50kg", "SACK", "ADJUST", 5, "2026-11-23T08:00:00Z");
  await move(w.companyId, sack, "Sack 50kg", "SACK", "OUT", 10, "2026-11-24T08:00:00Z");
  const foreign = await w.one("INSERT INTO companies(code,name) VALUES ($1,'Other') RETURNING id", [w.tag + "X"]);
  const foreignItem = await item(foreign, "Foreign Sheet", "SHEET");
  await move(foreign, foreignItem, "Foreign Sheet", "SHEET", "IN", 70, "2026-11-22T08:00:00Z");
}

const period = { from: "2026-11-01", to: "2026-11-30" };

describe("Sheets & Sacks movement log column rules", () => {
  it("filters before the row limit and reports the matching count", () =>
    withFactoryWorld(async (w) => {
      await seed(w);
      const legacy = await w.agent.get(LOG).query({ ...period, limit: "3" });
      expect(legacy.status, legacy.text).toBe(200);
      expect(legacy.body.map((row: { pieces: number }) => row.pieces)).toEqual([10, 5, 25]);
      expect(Object.keys(legacy.body[0]).some((key) => key.startsWith("h_"))).toBe(false);

      const sheets = await w.agent
        .get(LOG)
        .query({
          ...period,
          limit: "3",
          headerFilters: rules({ filters: { type: { mode: "include", values: ["SHEET"] } } }),
        });
      expect(sheets.status, sheets.text).toBe(200);
      expect(sheets.headers["cache-control"]).toBe("private, no-store");
      expect(sheets.body).toMatchObject({ total: 1, unfilteredTotal: 5 });
      expect(sheets.body.rows).toMatchObject([
        { itemName: "Sheet 2m", action: "IN", pieces: 40, notes: "Opening sheets" },
      ]);

      const adjustments = await w.agent.get(LOG).query({
        ...period,
        headerFilters: rules({ filters: { action: { mode: "exclude", values: ["IN", "OUT"] } } }),
      });
      expect(adjustments.body.rows.map((row: { action: string }) => row.action)).toEqual(["ADJUST"]);
      const bigOuts = await w.agent.get(LOG).query({
        ...period,
        action: "OUT",
        headerFilters: rules({ filters: {}, conditions: { pieces: { operator: "gte", value: "20" } } }),
      });
      expect(bigOuts.body).toMatchObject({ total: 1, unfilteredTotal: 2 });
      const blankNotes = await w.agent.get(LOG).query({
        ...period,
        headerFilters: rules({ filters: { notes: { mode: "include", values: [null] } } }),
      });
      expect(blankNotes.body.total).toBe(3);
    }));

  it("lists facet values over the toolbar scope and the other rules", () =>
    withFactoryWorld(async (w) => {
      await seed(w);
      const facet = (field: string, query: Record<string, string> = {}) =>
        w.agent.get(LOG).query({ ...period, headerField: field, headerSearch: "", headerOffset: "0", ...query });
      expect((await facet("item")).body).toEqual({ values: ["Sack 50kg", "Sheet 2m"], nextOffset: null });
      expect((await facet("action")).body.values).toEqual(["ADJ", "IN", "OUT"]);
      const sackActions = await facet("action", {
        headerFilters: rules({
          filters: { item: { mode: "include", values: ["Sack 50kg"] }, action: { mode: "include", values: ["IN"] } },
        }),
      });
      expect(sackActions.body.values).toEqual(["ADJ", "IN", "OUT"]);
      expect((await facet("item", { from: "2026-11-21" })).body.values).toEqual(["Sack 50kg"]);
    }));

  it("refuses money fields, header sorts and malformed rules", () =>
    withFactoryWorld(async (w) => {
      await seed(w);
      for (const query of [
        { headerFilters: rules({ filters: { totalValue: { mode: "include", values: ["14"] } } }) },
        { headerFilters: rules({ filters: {}, sort: { field: "item", direction: "asc" } }) },
        { headerFilters: "{broken" },
        { headerField: "unitPrice", headerSearch: "", headerOffset: "0" },
      ]) {
        expect((await w.agent.get(LOG).query({ ...period, ...query })).status).toBe(400);
      }
    }));
});
