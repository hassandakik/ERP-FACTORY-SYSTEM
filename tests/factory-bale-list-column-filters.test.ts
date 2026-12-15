import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const BALES = "/api/factory/bales";
const MASTERS = "/api/factory/master-bales";
const DAY = "2026-03-04";
const rules = (value: unknown) => JSON.stringify(value);

async function otherCompany(world: FactoryWorld) {
  const companyId = await world.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
    [`${world.tag}X`]
  );
  const productId = await world.one(
    `INSERT INTO factory_bale_products (company_id, code, name, article_code) VALUES ($1, $2, 'Foreign Cotton', 'ART-F') RETURNING id`,
    [companyId, `${world.tag}F`]
  );
  const locationId = await world.one(
    `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Foreign Yard') RETURNING id`,
    [companyId, `${world.tag}FL`]
  );
  return { companyId, productId, locationId };
}

async function seedBales(world: FactoryWorld) {
  const product = (code: string, name: string, article: string) =>
    world.one(
      `INSERT INTO factory_bale_products (company_id, code, name, article_code) VALUES ($1, $2, $3, $4) RETURNING id`,
      [world.companyId, `${world.tag}${code}`, name, article]
    );
  const cotton = await product("C", "Cotton", "ART-1");
  const wool = await product("W", "Wool", "ART-2");
  let seq = 0;
  const bale = (companyId: number, productId: number, weight: number, status = "IN_STOCK", created = "") =>
    world.one(
      `INSERT INTO factory_bales
         (company_id, reference_number, bale_code, product_id, stock_entry_date, weight_kg, status, quantity, created_at)
       VALUES ($1, $2, $2, $3, $4, $5, $6, 1, $7::timestamp) RETURNING id`,
      [companyId, `${world.tag}-${++seq}`, productId, DAY, weight, status, created || `${DAY} 08:00:00`]
    );
  // Same created_at for three bales: the id tie-breaker keeps pages from overlapping.
  const c1 = await bale(world.companyId, cotton, 100);
  const c2 = await bale(world.companyId, cotton, 120, "RESERVED");
  const c3 = await bale(world.companyId, cotton, 140);
  const w1 = await bale(world.companyId, wool, 90, "IN_STOCK", `${DAY} 09:00:00`);
  await bale(world.companyId, wool, 999, "REMOVED");
  const foreign = await otherCompany(world);
  await bale(foreign.companyId, foreign.productId, 100);
  return { c1, c2, c3, w1 };
}

function balePage(world: FactoryWorld, query: Record<string, string>) {
  return world.agent.get(BALES).query({ lite: "1", page: "1", limit: "100", date: DAY, ...query });
}

const ids = (body: { items: { bale: { id: number } }[] }) => body.items.map((row) => row.bale.id);

describe("Bales History server column rules", () => {
  it("filters before the count and the page, with a stable newest-first order", async () => {
    await withFactoryWorld(async (world) => {
      const { c1, c2, c3, w1 } = await seedBales(world);
      const unfiltered = await balePage(world, {});
      expect(unfiltered.status, unfiltered.text).toBe(200);
      expect(unfiltered.body.total).toBe(4);
      expect(unfiltered.body.unfilteredTotal).toBeUndefined();
      expect(ids(unfiltered.body)).toEqual([w1, c3, c2, c1]);

      const headerFilters = rules({ filters: { product: { mode: "include", values: ["Cotton"] } } });
      const first = await balePage(world, { headerFilters, limit: "2" });
      expect(first.status, first.text).toBe(200);
      expect(first.headers["cache-control"]).toBe("private, no-store");
      expect(first.body).toMatchObject({ total: 3, unfilteredTotal: 4, totalPages: 2, page: 1 });
      expect(ids(first.body)).toEqual([c3, c2]);
      const second = await balePage(world, { headerFilters, limit: "2", page: "2" });
      expect(ids(second.body)).toEqual([c1]);

      const heavy = await balePage(world, {
        headerFilters: rules({
          filters: {},
          conditions: { weight: { operator: "gte", value: "120" } },
          sort: { field: "weight", direction: "asc" },
        }),
      });
      expect(ids(heavy.body)).toEqual([c2, c3]);

      const reserved = await balePage(world, {
        headerFilters: rules({ filters: { status: { mode: "exclude", values: ["IN STOCK"] } } }),
      });
      expect(ids(reserved.body)).toEqual([c2]);
      expect(reserved.body.items[0].product).toMatchObject({ name: "Cotton", articleCode: "ART-1" });
    });
  });

  it("lists facet values from the company's toolbar result, ignoring the field's own rule", async () => {
    await withFactoryWorld(async (world) => {
      await seedBales(world);
      const facet = (field: string, headerFilters?: string, search = "") =>
        balePage(world, {
          headerField: field,
          headerSearch: search,
          headerOffset: "0",
          ...(headerFilters ? { headerFilters } : {}),
        });
      const own = rules({ filters: { product: { mode: "include", values: ["Cotton"] } } });
      const products = await facet("product", own);
      expect(products.status, products.text).toBe(200);
      expect(products.body).toEqual({ values: ["Cotton", "Wool"], nextOffset: null });
      const statuses = await facet("status", own);
      expect(statuses.body.values).toEqual(["IN STOCK", "RESERVED"]);
      const articles = await facet(
        "article",
        rules({ filters: {}, conditions: { weight: { operator: "lt", value: "95" } } })
      );
      expect(articles.body.values).toEqual(["ART-2"]);
      expect((await facet("product", undefined, "coT")).body.values).toEqual(["Cotton"]);
    });
  });

  it("rejects malformed rules, unknown or money fields and rules outside the paged list", async () => {
    await withFactoryWorld(async (world) => {
      await seedBales(world);
      for (const headerFilters of [
        "{bad",
        rules({ filters: { sellingPrice: { mode: "include", values: ["1"] } } }),
        rules({ filters: {}, conditions: { weight: { operator: "contains", value: "1" } } }),
      ]) {
        const res = await balePage(world, { headerFilters });
        expect(res.status).toBe(400);
      }
      expect((await balePage(world, { headerField: "cost", headerSearch: "", headerOffset: "0" })).status).toBe(400);
      const legacy = await world.agent
        .get(BALES)
        .query({ headerFilters: rules({ filters: { product: { mode: "include", values: ["Cotton"] } } }) });
      expect(legacy.status).toBe(400);
    });
  });
});

async function seedMasters(world: FactoryWorld) {
  const product = (code: string, name: string) =>
    world.one(
      `INSERT INTO factory_bale_products (company_id, code, name, article_code) VALUES ($1, $2, $3, $2) RETURNING id`,
      [world.companyId, `${world.tag}${code}`, name]
    );
  const cotton = await product("C", "Cotton");
  const wool = await product("W", "Wool");
  const master = (
    companyId: number,
    productId: number,
    locationId: number,
    weight: string,
    date: string,
    notes: string | null = null
  ) =>
    world.one(
      `INSERT INTO factory_master_bales (company_id, product_id, location_id, original_weight_kg, business_date, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, 'test') RETURNING id`,
      [companyId, productId, locationId, weight, date, notes]
    );
  const sack = async (masterId: number, weight: string, voided = false) => {
    const id = await world.one(
      `INSERT INTO factory_ref_sacs (company_id, master_bale_id, weight_kg, selling_price, created_by)
       VALUES ($1, $2, $3, '10.00', 'test') RETURNING id`,
      [world.companyId, masterId, weight]
    );
    // A voided sack no longer counts toward the allocated weight.
    if (voided) await world.q(`UPDATE factory_ref_sacs SET voided_at = now(), voided_by = 'test' WHERE id = $1`, [id]);
  };
  const available = await master(world.companyId, cotton, world.locationId, "100.000", "2026-01-05", "Front row");
  const full = await master(world.companyId, wool, world.locationId, "50.000", "2026-01-06");
  await sack(full, "50.000");
  const partial = await master(world.companyId, cotton, world.locationId, "80.000", "2026-01-07");
  await sack(partial, "20.000");
  await sack(partial, "30.000", true);
  const foreign = await otherCompany(world);
  await master(foreign.companyId, foreign.productId, foreign.locationId, "100.000", "2026-01-08");
  return { available, full, partial, cotton };
}

describe("Master Bales server column rules", () => {
  const list = (world: FactoryWorld, query: Record<string, string> = {}) =>
    world.agent.get(MASTERS).query({ expectedCompanyId: String(world.companyId), ...query });
  const rowIds = (body: { rows: { id: number }[] }) => body.rows.map((row) => row.id);

  it("filters derived status, remaining kg and notes before paging, keeping the unfiltered count", async () => {
    await withFactoryWorld(async (world) => {
      const { available, full, partial } = await seedMasters(world);
      const plain = await list(world);
      expect(plain.status, plain.text).toBe(200);
      expect(rowIds(plain.body)).toEqual([partial, full, available]);
      expect(plain.body.matchingRows).toBeUndefined();

      const inProgress = await list(world, {
        headerFilters: rules({ filters: { status: { mode: "include", values: ["In progress"] } } }),
      });
      expect(inProgress.status, inProgress.text).toBe(200);
      expect(inProgress.body).toMatchObject({ matchingRows: 1, totalRows: 3, hasMore: false, page: 1 });
      expect(inProgress.body.rows[0]).toMatchObject({
        id: partial,
        allocatedWeightKg: "20.000",
        remainingWeightKg: "60.000",
        sackCount: 1,
        productName: "Cotton",
      });

      const remaining = await list(world, {
        headerFilters: rules({
          filters: {},
          conditions: { remaining: { operator: "gte", value: "60" } },
          sort: { field: "original", direction: "asc" },
        }),
      });
      expect(rowIds(remaining.body)).toEqual([partial, available]);

      const blankNotes = await list(world, {
        headerFilters: rules({ filters: { notes: { mode: "include", values: [null] } } }),
      });
      expect(rowIds(blankNotes.body)).toEqual([partial, full]);
      const dated = await list(world, {
        headerFilters: rules({
          filters: {},
          conditions: { date: { operator: "between", value: "2026-01-05", end: "2026-01-06" } },
        }),
      });
      expect(rowIds(dated.body)).toEqual([full, available]);
    });
  });

  it("lists facets from the company's master bales only, ignoring the field's own rule", async () => {
    await withFactoryWorld(async (world) => {
      await seedMasters(world);
      const facet = (field: string, headerFilters?: string) =>
        list(world, {
          headerField: field,
          headerSearch: "",
          headerOffset: "0",
          ...(headerFilters ? { headerFilters } : {}),
        });
      const own = rules({ filters: { status: { mode: "include", values: ["In progress"] } } });
      const statuses = await facet("status", own);
      expect(statuses.status, statuses.text).toBe(200);
      expect(statuses.body.values).toEqual(["Available", "Fully allocated", "In progress"]);
      const products = await facet("product", own);
      expect(products.body.values).toEqual([`Cotton — ${world.tag}C`]);
      const locations = await facet("location");
      expect(locations.body.values).toEqual(["Yard"]);
    });
  });

  it("rejects malformed rules and facet requests", async () => {
    await withFactoryWorld(async (world) => {
      await seedMasters(world);
      expect((await list(world, { headerFilters: "{bad" })).status).toBe(400);
      expect(
        (await list(world, { headerFilters: rules({ filters: { sellingPrice: { mode: "include", values: ["1"] } } }) }))
          .status
      ).toBe(400);
      expect((await list(world, { headerField: "status" })).status).toBe(400);
      expect((await list(world, { headerField: "cost", headerSearch: "", headerOffset: "0" })).status).toBe(400);
    });
  });
});
