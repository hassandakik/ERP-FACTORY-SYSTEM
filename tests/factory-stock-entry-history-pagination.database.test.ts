import { expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const route = "/api/factory/bales/stock-entry-history";
const range = { startDate: "2026-11-27", endDate: "2026-11-27", pagination: 1 };

async function history(world: FactoryWorld, query: Record<string, string | number> = {}) {
  return world.agent
    .get(route)
    .query({ ...range, ...query })
    .expect(200);
}

it("paginates groups without truncating global totals or duplicating the full-result read", async () => {
  await withFactoryWorld(async (world) => {
    await world.q(
      `INSERT INTO factory_bales
         (company_id, reference_number, product_name, article_code, status, stock_entry_date, weight_kg, finalized_at)
       SELECT $1, $2 || '-' || g || '-' || b, 'Product ' || lpad(g::text, 3, '0'),
              'P' || g, 'IN_STOCK', $3::date, 20.125, $3::date + b * interval '1 second'
       FROM generate_series(1, 105) g CROSS JOIN generate_series(1, 2) b`,
      [world.companyId, world.tag, range.startDate]
    );
    const original = await world.q("SELECT * FROM factory_bales WHERE company_id = $1 ORDER BY id", [world.companyId]);
    const first = await history(world);
    const second = await history(world, { page: 2 });
    const full = await history(world, { limit: 9999 });
    const empty = await history(world, { page: 3 });
    for (const response of [first, second, full, empty]) {
      expect(response.body).toMatchObject({ total: 105, totalBales: 210, totalWeight: 4226.25 });
      expect(response.headers["x-total-count"]).toBe("105");
    }
    expect(first.body).toMatchObject({ page: 1, limit: 100, totalPages: 2, hasNextPage: true, hasPreviousPage: false });
    expect(first.body.items).toHaveLength(100);
    expect(second.body.items).toHaveLength(5);
    expect(second.body.hasNextPage).toBe(false);
    expect(empty.body.items).toEqual([]);
    expect((await history(world, { offset: 100 })).body.items).toEqual(second.body.items);
    expect((await history(world, { limit: 500 })).body.limit).toBe(250);
    expect([...first.body.items, ...second.body.items]).toEqual(full.body.items);
    const returnedIds = full.body.items.flatMap((group: { bales: { id: number }[] }) =>
      group.bales.map((bale) => bale.id)
    );
    expect(returnedIds).toHaveLength(210);
    expect(new Set(returnedIds).size).toBe(210);
    expect([...returnedIds].sort((a, b) => a - b)).toEqual(original.map((bale) => bale.id));
    const lite = await history(world, { lite: 1 });
    expect(lite.body.items).toEqual(
      first.body.items.map((group: Record<string, unknown>) => ({ ...group, bales: [] }))
    );
    expect(await world.q("SELECT * FROM factory_bales WHERE company_id = $1 ORDER BY id", [world.companyId])).toEqual(
      original
    );
    expect(await world.q("SELECT id FROM vouchers WHERE company_id = $1", [world.companyId])).toEqual([]);
  });
});

it("preserves nullable legacy groups, production-date fallback, and company isolation", async () => {
  await withFactoryWorld(async (world) => {
    const foreign = await world.one("INSERT INTO companies(code,name) VALUES ($1,'Other') RETURNING id", [
      world.tag + "X",
    ]);
    await world.q(
      `INSERT INTO factory_bales
         (company_id, reference_number, status, stock_entry_date, created_at, weight_kg, deleted_at)
       VALUES ($1,$3 || '-date','IN_STOCK',$4,'2026-12-04 15:00',10.125,NULL),
              ($1,$3 || '-legacy','SOLD',NULL,$4::date + time '09:00',5.375,NULL),
              ($1,$3 || '-removed','REMOVED',$4,now(),200,NULL),
              ($1,$3 || '-deleted','IN_STOCK',$4,now(),200,now()),
              ($2,$3 || '-foreign','IN_STOCK',$4,now(),200,NULL)`,
      [world.companyId, foreign, world.tag, range.startDate]
    );
    const response = await history(world);
    expect(response.body).toMatchObject({ total: 1, totalBales: 2, totalWeight: 15.5 });
    expect(response.body.items[0]).toMatchObject({
      workerId: null,
      productId: null,
      erpLocationId: null,
      baleCount: 2,
    });
    expect(
      response.body.items[0].bales.map((bale: { referenceNumber: string }) => bale.referenceNumber).sort()
    ).toEqual([world.tag + "-date", world.tag + "-legacy"]);
    expect((await history(world, { workerId: "null", productId: "null", locationId: "null" })).body).toEqual(
      response.body
    );
    expect((await history(world, { startDate: "2026-11-28", endDate: "2026-11-28" })).body.total).toBe(0);
    expect((await history(world, { search: world.tag + "-foreign" })).body.total).toBe(0);
    const globalSearch = await history(world, {
      startDate: "2026-12-04",
      endDate: "2026-12-04",
      search: world.tag + "-legacy",
    });
    expect(globalSearch.body.totalBales).toBe(1);
    expect(
      (
        await history(world, {
          startDate: "2026-12-04",
          endDate: "2026-12-04",
          search: world.tag + "-legacy",
          scopeDate: 1,
        })
      ).body.totalBales
    ).toBe(0);
  });
});

it("preserves action timestamps only for historically attributed Stock Entry bales", async () => {
  await withFactoryWorld(async (world) => {
    const bales = await world.q<{ id: number; reference_number: string }>(
      `INSERT INTO factory_bales
         (company_id, reference_number, status, stock_entry_date, created_at, finalized_at, weight_kg)
       VALUES ($1,$2 || '-attributed','IN_STOCK',$3::date,'2026-12-01 14:35',$3::date::timestamp,20),
              ($1,$2 || '-import','IN_STOCK',$3::date,'2026-12-01 16:00',$3::date::timestamp,20)
       RETURNING id, reference_number`,
      [world.companyId, world.tag, range.startDate]
    );
    await world.q(
      "INSERT INTO factory_bale_production_attributions(company_id,bale_id,stock_entry_date) VALUES ($1,$2,$3)",
      [world.companyId, bales[0].id, range.startDate]
    );
    const response = await history(world);
    const group = response.body.items[0];
    expect(
      group.bales.map((bale: { id: number; finalizedAt: string }) => ({
        id: bale.id,
        finalizedAt: new Date(bale.finalizedAt).toISOString(),
      }))
    ).toEqual([
      { id: bales[1].id, finalizedAt: "2026-11-27T00:00:00.000Z" },
      { id: bales[0].id, finalizedAt: "2026-12-01T14:35:00.000Z" },
    ]);
    expect(new Date(group.firstFinalizedAt).toISOString()).toBe("2026-11-27T00:00:00.000Z");
    expect(new Date(group.lastFinalizedAt).toISOString()).toBe("2026-12-01T14:35:00.000Z");
  });
});
