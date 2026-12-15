/**
 * The supplier-return history lists the 200 newest batches. Column rules run
 * in SQL before that cap: a rule reaches a batch older than the newest 200,
 * the answer reports how many batches matched, facet lists use the other rules
 * only, and money fields, header sorts and other companies are refused or
 * never seen.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const HISTORY = "/api/erp/supplier-returns/history";
const rules = (value: unknown) => JSON.stringify(value);

async function seed(w: FactoryWorld) {
  const batch = (companyId: number, key: string, date: string, file: string | null, by: string, qty: number) =>
    w.one(
      `INSERT INTO erp_supplier_return_batches
         (company_id, request_key, return_date, file_name, reason, created_by_name, total_quantity,
          supplier_credit_usd, inventory_reduction_usd)
       VALUES ($1, $2, $3::date, $4, 'Damaged', $5, $6, 100, 90) RETURNING id`,
      [companyId, `${w.tag}-${key}`, date, file, by, qty]
    );
  // The oldest batch is the only manual one; 200 newer file batches push it past the cap.
  const manual = await batch(w.companyId, "manual", "2026-01-05", null, "Rana", 3);
  await w.q(
    `INSERT INTO erp_supplier_return_batches
       (company_id, request_key, return_date, file_name, reason, created_by_name, total_quantity)
     SELECT $1, $2 || '-' || g, DATE '2026-02-01' + g, 'returns-' || g || '.xlsx', 'Damaged', 'Omar', 10
       FROM generate_series(1, 200) g`,
    [w.companyId, w.tag]
  );
  const foreign = await w.one("INSERT INTO companies(code,name) VALUES ($1,'Other') RETURNING id", [w.tag + "X"]);
  await batch(foreign, "foreign", "2026-01-05", null, "Foreign clerk", 3);
  return { manual };
}

describe("supplier return history column rules", () => {
  it("filters before the 200-batch cap and reports the matching count", () =>
    withFactoryWorld(async (w) => {
      const { manual } = await seed(w);
      const newest = await w.agent.get(HISTORY);
      expect(newest.status, newest.text).toBe(200);
      expect(newest.body.rows).toHaveLength(200);
      expect(newest.body.total).toBeUndefined();
      expect(newest.body.rows.map((row: { id: string }) => Number(row.id))).not.toContain(Number(manual));
      expect(Object.keys(newest.body.rows[0]).some((key) => key.startsWith("h_"))).toBe(false);

      const manualOnly = await w.agent
        .get(HISTORY)
        .query({ headerFilters: rules({ filters: { file: { mode: "include", values: [null] } } }) });
      expect(manualOnly.status, manualOnly.text).toBe(200);
      expect(manualOnly.headers["cache-control"]).toBe("private, no-store");
      expect(manualOnly.body).toMatchObject({ total: 1, unfilteredTotal: 201 });
      expect(manualOnly.body.rows).toMatchObject([
        {
          id: String(manual),
          fileName: null,
          createdBy: "Rana",
          totalQty: "3.000",
          supplierCreditUsd: "100.00",
          lineCount: 0,
        },
      ]);

      const early = await w.agent.get(HISTORY).query({
        headerFilters: rules({ filters: {}, conditions: { date: { operator: "lte", value: "2026-02-03" } } }),
      });
      expect(early.body).toMatchObject({ total: 3 });
      const omar = await w.agent.get(HISTORY).query({
        headerFilters: rules({
          filters: { by: { mode: "include", values: ["Omar"] } },
          conditions: { bales: { operator: "gt", value: "5" } },
        }),
      });
      expect(omar.body).toMatchObject({ total: 200, unfilteredTotal: 201 });
      expect(omar.body.rows).toHaveLength(200);
    }));

  it("lists facet values over the other rules and refuses money fields and sorts", () =>
    withFactoryWorld(async (w) => {
      await seed(w);
      const facet = (field: string, headerFilters?: string) =>
        w.agent.get(HISTORY).query({
          headerField: field,
          headerSearch: "",
          headerOffset: "0",
          ...(headerFilters ? { headerFilters } : {}),
        });
      expect((await facet("by")).body).toEqual({ values: ["Omar", "Rana"], nextOffset: null });
      const files = await facet("file");
      expect(files.body.values).toHaveLength(75);
      expect(files.body.nextOffset).toBe(75);
      const ranaFiles = await facet(
        "file",
        rules({ filters: { by: { mode: "include", values: ["Rana"] }, file: { mode: "include", values: ["x"] } } })
      );
      expect(ranaFiles.body.values).toEqual([null]);
      for (const query of [
        { headerFilters: rules({ filters: { supplierCreditUsd: { mode: "include", values: ["100.00"] } } }) },
        { headerFilters: rules({ filters: {}, sort: { field: "date", direction: "asc" } }) },
        { headerFilters: "{broken" },
        { headerField: "inventoryReductionUsd", headerSearch: "", headerOffset: "0" },
      ]) {
        expect((await w.agent.get(HISTORY).query({ ...query })).status).toBe(400);
      }
    }));
});
