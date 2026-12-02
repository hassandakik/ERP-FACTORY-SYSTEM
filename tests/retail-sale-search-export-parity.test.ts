/**
 * Retail sale search and the sale-history CSV export apply one filter
 * contract, over HTTP in a rolled-back Retail world: every receipt-number
 * spelling, UTC day bounds and the customer filter select the same sales on
 * both; an unreadable receipt finds nothing in search and is refused by the
 * export; the export is scoped to the session's Retail company and is not capped like live search (it writes every
 * matching sale, newest first, paging internally).
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function retailWorld(w: FactoryWorld) {
  await w.q(`UPDATE companies SET company_type = 'retail' WHERE id = $1`, [w.companyId]);
  const customer = await w.one(
    `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Retail Buyer') RETURNING id`,
    [w.companyId, `${w.tag}RC`]
  );
  const sale = (createdAt: string, customerId: number | null = null) =>
    w.one(
      `INSERT INTO retail_pos_sales (company_id, location_id, created_by, idempotency_key, created_at, customer_id)
       VALUES ($1, $2, $3, $4, $5::timestamptz, $6) RETURNING id`,
      [w.companyId, w.locationId, w.userId, `${w.tag}-${createdAt}`, createdAt, customerId]
    );
  return {
    customer,
    before: await sale("2026-11-22T23:59:59.999Z"),
    first: await sale("2026-11-23T00:00:00Z", customer),
    last: await sale("2026-11-23T23:59:59.999Z"),
    after: await sale("2026-11-24T00:00:00Z", customer),
  };
}

const searchIds = async (w: FactoryWorld, query: Record<string, string>) => {
  const res = await w.agent.get("/api/pos/retail/sales/search").query({ ...query, limit: "100" });
  expect(res.status, res.text).toBe(200);
  return (res.body as Array<{ id: number }>).map((sale) => sale.id).sort((a, b) => a - b);
};
const exportIds = async (w: FactoryWorld, query: Record<string, string>) => {
  const res = await w.agent.get("/api/pos/retail/sales/export.csv").query(query);
  expect(res.status, res.text).toBe(200);
  return res.text
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => Number(line.split(",")[0].replace(/"/g, "")))
    .sort((a, b) => a - b);
};

describe("Retail sale search and export share one filter contract", () => {
  it("select the same sales for receipts, UTC days and customers", () =>
    withFactoryWorld(async (w) => {
      const sales = await retailWorld(w);
      const padded = String(sales.first).padStart(6, "0");
      const cases: Array<[Record<string, string>, number[]]> = [
        [{ receipt: String(sales.first) }, [sales.first]],
        [{ receipt: `#${sales.first}` }, [sales.first]],
        [{ receipt: `R-${padded}` }, [sales.first]],
        [{ receipt: `r${padded}` }, [sales.first]],
        [{ dateFrom: "2026-11-23", dateTo: "2026-11-23" }, [sales.first, sales.last]],
        [{ customerId: String(sales.customer) }, [sales.first, sales.after]],
      ];
      for (const [query, expected] of cases) {
        expect(await searchIds(w, query), JSON.stringify(query)).toEqual(expected);
        expect(await exportIds(w, query), JSON.stringify(query)).toEqual(expected);
      }

      expect(await searchIds(w, { receipt: "abc" })).toEqual([]);
      const refused = await w.agent.get("/api/pos/retail/sales/export.csv").query({ receipt: "abc" });
      expect([refused.status, refused.body.message]).toEqual([400, "Invalid receipt number"]);
    }));

  it("exports every matching sale where live search is capped", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'retail' WHERE id = $1`, [w.companyId]);
      await w.q(
        `INSERT INTO retail_pos_sales (company_id, location_id, created_by, idempotency_key, created_at)
         SELECT $1, $2, $3, $4 || n, '2026-11-01T00:00:00Z'::timestamptz + n * interval '1 minute'
           FROM generate_series(1, 620) AS n`,
        [w.companyId, w.locationId, w.userId, `${w.tag}-bulk-`]
      );
      const capped = await w.agent.get("/api/pos/retail/sales/search").query({ limit: "101" });
      expect(capped.status).toBe(400);
      expect((await searchIds(w, {})).length).toBe(100);
      expect((await exportIds(w, {})).length).toBe(620);
    }));

  it("exports only the session company's sales and only for a Retail company", () =>
    withFactoryWorld(async (w) => {
      const sales = await retailWorld(w);
      const other = await w.one(
        `INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'retail') RETURNING id`,
        [`${w.tag}O`]
      );
      const foreign = await w.one(
        `INSERT INTO retail_pos_sales (company_id, location_id, created_by, idempotency_key, created_at)
         VALUES ($1, $2, $3, $4, '2026-11-23T12:00:00Z') RETURNING id`,
        [other, w.locationId, w.userId, `${w.tag}-foreign`]
      );
      const exported = await exportIds(w, {});
      expect(exported).toEqual([sales.before, sales.first, sales.last, sales.after]);
      expect(exported).not.toContain(foreign);
      expect(await exportIds(w, { receipt: String(foreign) })).toEqual([]);

      await w.q(`UPDATE companies SET company_type = 'factory' WHERE id = $1`, [w.companyId]);
      const refused = await w.agent.get("/api/pos/retail/sales/export.csv");
      expect([refused.status, refused.body.message]).toEqual([
        409,
        "Retail POS is only available for Retail / Variant Inventory companies",
      ]);
    }));
});
