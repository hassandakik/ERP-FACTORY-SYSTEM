/**
 * Formerly unbounded list endpoints answer through sendBoundedList
 * (server/lib/sqlListPage.ts), against the real database in one rolled-back
 * transaction each:
 *  - a legacy caller (no pagination parameter) gets the same plain array as
 *    before while the list is under the legacy ceiling, cut in SQL with
 *    X-Has-More when it is over;
 *  - limit/offset callers get the structured page with `total` and `hasMore`.
 */
import { afterEach, describe, expect, it } from "vitest";

import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

afterEach(() => {
  delete process.env.API_LEGACY_LIST_CEILING;
});

describe("GET /api/bale-transfers", () => {
  it("keeps the legacy array, cuts it at the ceiling in SQL and pages on request", () =>
    withFactoryWorld(async (w) => {
      const other = await w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Shop') RETURNING id`, [
        w.companyId,
        `${w.tag}S`,
      ]);
      await w.q(
        `INSERT INTO bale_transfers (company_id, source_location_id, destination_location_id, transfer_date, created_by, created_at)
         SELECT $1, $2, $3, '2026-03-01', $4, timestamp '2026-03-01' + n * interval '1 minute' FROM generate_series(1, 7) n`,
        [w.companyId, w.locationId, other, w.userId]
      );

      const legacy = await w.agent.get("/api/bale-transfers").expect(200);
      expect(legacy.body).toHaveLength(7);
      expect(legacy.body[0]).toMatchObject({
        sourceLocationName: "Yard",
        destinationLocationName: "Shop",
        itemCount: 0,
      });
      expect(legacy.headers["x-has-more"]).toBe("false");

      process.env.API_LEGACY_LIST_CEILING = "5";
      let cut: { body: unknown[]; headers: Record<string, string> } = { body: [], headers: {} };
      const issued = await recordWorldQueries(w.client, async () => {
        cut = await w.agent.get("/api/bale-transfers").expect(200);
      });
      expect(cut.body).toHaveLength(5);
      expect(cut.headers["x-has-more"]).toBe("true");
      expect(issued.some((sql) => /from "bale_transfers".* limit \$\d+/i.test(sql))).toBe(true);

      const page = await w.agent.get("/api/bale-transfers").query({ limit: 3, offset: 6 }).expect(200);
      expect(page.body).toMatchObject({ total: 7, page: 3, limit: 3, hasMore: false });
      expect(page.body.items).toHaveLength(1);
      // Newest first: the last page holds the oldest transfer.
      expect(page.body.items[0].id).toBe((legacy.body as Array<{ id: number }>)[6].id);
    }));
});

describe("GET /api/factory/customers", () => {
  it("pages customers by name and computes balances only for the page", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO customers (company_id, code, legal_name)
         SELECT $1, $2 || n, 'C-' || lpad(n::text, 2, '0') FROM generate_series(4, 1, -1) n`,
        [w.companyId, w.tag]
      );
      const legacy = await w.agent.get("/api/factory/customers").expect(200);
      expect(legacy.body.map((c: { legalName: string }) => c.legalName)).toEqual(["C-01", "C-02", "C-03", "C-04"]);
      expect(legacy.body[0]).toHaveProperty("balance");

      const page = await w.agent.get("/api/factory/customers").query({ page: 2, limit: 3 }).expect(200);
      expect(page.body).toMatchObject({ total: 4, page: 2, totalPages: 2, hasMore: false });
      expect(page.body.items.map((c: { legalName: string }) => c.legalName)).toEqual(["C-04"]);
      expect(page.body.items[0]).toHaveProperty("balance");
    }));
});
