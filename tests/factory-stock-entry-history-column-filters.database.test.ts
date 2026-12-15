import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const route = "/api/factory/bales/stock-entry-history";
const range = { startDate: "2026-11-27", endDate: "2026-11-28", pagination: "1", lite: "1" };
const rules = (value: unknown) => JSON.stringify(value);

/**
 * Six groups over two days: Cotton and Wool for Amal and Basil, plus an
 * unassigned Linen group on each day. A removed bale and another company's
 * bale must never reach a page, a count or a facet list.
 */
async function seed(world: FactoryWorld) {
  const worker = (name: string) =>
    world.one(`INSERT INTO factory_workers (company_id, full_name) VALUES ($1, $2) RETURNING id`, [
      world.companyId,
      `${name} ${world.tag}`,
    ]);
  const amal = await worker("Amal");
  const basil = await worker("Basil");
  const insert = (
    company: number,
    workerId: number | null,
    product: string,
    day: string,
    weight: number,
    status = "IN_STOCK"
  ) =>
    world.q(
      `INSERT INTO factory_bales
         (company_id, reference_number, product_name, article_code, status, stock_entry_date, weight_kg, finalized_by)
       VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8)`,
      [company, `${world.tag}-${Math.random()}`, product, `ART-${product}`, status, day, weight, workerId]
    );
  for (const day of ["2026-11-27", "2026-11-28"]) {
    await insert(world.companyId, amal, "Cotton", day, 10);
    await insert(world.companyId, amal, "Cotton", day, 12);
    await insert(world.companyId, basil, "Wool", day, 20);
    await insert(world.companyId, null, "Linen", day, 5);
  }
  await insert(world.companyId, amal, "Removed Silk", "2026-11-27", 99, "REMOVED");
  const foreign = await world.one("INSERT INTO companies(code,name) VALUES ($1,'Other') RETURNING id", [
    world.tag + "X",
  ]);
  await insert(foreign, null, "Foreign Jute", "2026-11-27", 50);
  return { amal: `Amal ${world.tag}`, basil: `Basil ${world.tag}` };
}

const history = (world: FactoryWorld, query: Record<string, string> = {}) =>
  world.agent.get(route).query({ ...range, ...query });
const labels = (body: { items: { workerName: string | null; productName: string; stockEntryDate: string }[] }) =>
  body.items.map((group) => `${group.stockEntryDate}|${group.workerName ?? "-"}|${group.productName}`);

describe("Stock Entry History server column rules", () => {
  it("keeps or drops whole groups before the group count and the page", async () => {
    await withFactoryWorld(async (world) => {
      const { amal } = await seed(world);
      const all = await history(world);
      expect(all.status, all.text).toBe(200);
      expect(all.body).toMatchObject({ total: 6, totalBales: 8, totalWeight: 94 });

      const headerFilters = rules({ filters: { product: { mode: "exclude", values: ["Linen"] } } });
      const first = await history(world, { headerFilters, limit: "3" });
      expect(first.status, first.text).toBe(200);
      expect(first.headers["cache-control"]).toBe("private, no-store");
      expect(first.body).toMatchObject({ total: 4, totalBales: 6, totalWeight: 84, totalPages: 2, hasNextPage: true });
      const second = await history(world, { headerFilters, limit: "3", page: "2" });
      expect(labels(second.body)).toHaveLength(1);
      expect([...labels(first.body), ...labels(second.body)]).not.toContainEqual(expect.stringContaining("Linen"));

      const amalOnDay = await history(world, {
        headerFilters: rules({
          filters: { worker: { mode: "include", values: [amal] } },
          conditions: { date: { operator: "equals", value: "2026-11-28" } },
        }),
        lite: "0",
      });
      expect(amalOnDay.body).toMatchObject({ total: 1, totalBales: 2, totalWeight: 22 });
      expect(amalOnDay.body.items[0].bales).toHaveLength(2);

      const unassigned = await history(world, {
        headerFilters: rules({ filters: { worker: { mode: "include", values: [null] } } }),
      });
      expect(labels(unassigned.body)).toEqual(["2026-11-28|-|Linen", "2026-11-27|-|Linen"]);
      const articleText = await history(world, {
        headerFilters: rules({ filters: {}, conditions: { article: { operator: "contains", value: "%" } } }),
      });
      expect(articleText.body.total).toBe(0);
    });
  });

  it("lists facet values over the toolbar scope and the other rules only", async () => {
    await withFactoryWorld(async (world) => {
      const { amal, basil } = await seed(world);
      const facet = (field: string, query: Record<string, string> = {}) =>
        history(world, { headerField: field, headerSearch: "", headerOffset: "0", ...query });
      const products = await facet("product");
      expect(products.status, products.text).toBe(200);
      expect(products.body).toEqual({ values: ["Cotton", "Linen", "Wool"], nextOffset: null });
      const workers = await facet("worker", {
        headerFilters: rules({
          filters: {
            worker: { mode: "include", values: [amal] },
            product: { mode: "include", values: ["Wool", "Linen"] },
          },
        }),
      });
      expect(workers.body.values).toEqual([basil, null]);
      const days = await facet("date", { startDate: "2026-11-28", endDate: "2026-11-28" });
      expect(days.body.values).toEqual(["2026-11-28"]);
      expect((await facet("location", { headerSearch: "unk" })).body.values).toEqual(["Unknown"]);
    });
  });

  it("refuses unknown fields, header sorts, weights and rules on the legacy array", async () => {
    await withFactoryWorld(async (world) => {
      await seed(world);
      const bad: Record<string, string>[] = [
        { headerFilters: rules({ filters: { totalWeight: { mode: "include", values: ["5"] } } }) },
        { headerFilters: rules({ filters: {}, sort: { field: "worker", direction: "asc" } }) },
        { headerFilters: "{broken" },
        { headerField: "baleCount", headerSearch: "", headerOffset: "0" },
      ];
      for (const query of bad) expect((await history(world, query)).status).toBe(400);
      const legacy = await world.agent
        .get(route)
        .query({ startDate: range.startDate, endDate: range.endDate, headerFilters: rules({ filters: {} }) });
      expect(legacy.status).toBe(400);
    });
  });
});
