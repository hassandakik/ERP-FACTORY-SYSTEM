/**
 * Heavy list endpoints page in SQL instead of loading every row for the
 * runtime pagination bridge to slice (system audit BP-04), against the real
 * database in one rolled-back transaction each:
 *  - a legacy caller (no pagination parameter) still gets a plain array of the
 *    first 100 rows in the old order, now with X-Has-More saying rows were
 *    left out and X-Total-Count from SQL;
 *  - limit/offset callers get the bridge's structured page plus `hasMore`;
 *  - the SQL statement carries the LIMIT.
 */
import { describe, expect, it } from "vitest";

import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("GET /api/stock-items", () => {
  it("cuts the legacy array and the structured page in SQL", () =>
    withFactoryWorld(async (w) => {
      // 103 items named I-000 .. I-102 (inserted in reverse to prove the order is by name).
      await w.q(
        `INSERT INTO stock_items (company_id, code, name, uom)
         SELECT $1, $2 || '-' || n, 'I-' || lpad(n::text, 3, '0'), 'PCS' FROM generate_series(102, 0, -1) n`,
        [w.companyId, w.tag]
      );
      await w.q(`UPDATE stock_items SET deleted_at = now() WHERE company_id = $1 AND name = 'I-050'`, [w.companyId]);

      let legacy: { body: Array<{ name: string }>; headers: Record<string, string> } = { body: [], headers: {} };
      const issued = await recordWorldQueries(w.client, async () => {
        legacy = await w.agent.get("/api/stock-items").expect(200);
      });
      expect(legacy.body).toHaveLength(100);
      expect(legacy.body[0].name).toBe("I-000");
      expect(legacy.body[99].name).toBe("I-100");
      expect(legacy.body.some((item) => item.name === "I-050")).toBe(false);
      expect([legacy.headers["x-total-count"], legacy.headers["x-has-more"]]).toEqual(["102", "true"]);
      expect(issued.some((sql) => /from "stock_items".* limit \$\d+$/i.test(sql))).toBe(true);

      const page = await w.agent.get("/api/stock-items").query({ limit: 5, offset: 99 }).expect(200);
      expect(page.body).toMatchObject({ total: 102, page: 20, limit: 5, totalPages: 21, hasMore: false });
      expect(page.body.items.map((item: { name: string }) => item.name)).toEqual(["I-100", "I-101", "I-102"]);
      expect(page.headers["x-has-more"]).toBe("false");
    }));
});

describe("GET /api/factory/bales", () => {
  it("tells a legacy caller more bales exist and answers limit/offset with a structured page", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO factory_bales (company_id, bale_code, reference_number, status, created_at)
         SELECT $1, $2 || '-' || lpad(n::text, 3, '0'), $2 || 'R' || n, 'IN_STOCK', timestamp '2026-01-01' + n * interval '1 minute'
           FROM generate_series(1, 101) n`,
        [w.companyId, w.tag]
      );
      const legacy = await w.agent.get("/api/factory/bales").expect(200);
      expect(legacy.body).toHaveLength(100);
      expect(legacy.body[0].bale.baleCode).toBe(`${w.tag}-101`);
      expect(legacy.headers["x-has-more"]).toBe("true");

      const small = await w.agent.get("/api/factory/bales").query({ status: "IN_STOCK", limit: 250 }).expect(200);
      expect(small.body).toMatchObject({ total: 101, hasMore: false, page: 1, limit: 250 });
      expect(small.body.items).toHaveLength(101);

      const tail = await w.agent.get("/api/factory/bales").query({ limit: 10, offset: 95 }).expect(200);
      expect(tail.body).toMatchObject({ total: 101, hasMore: false, totalPages: 11 });
      expect(tail.body.items.map((row: { bale: { baleCode: string } }) => row.bale.baleCode)).toEqual(
        [6, 5, 4, 3, 2, 1].map((n) => `${w.tag}-${String(n).padStart(3, "0")}`)
      );
    }));
});

describe("GET /api/factory/daybook", () => {
  it("cuts the legacy array in SQL and reports the full count", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, description)
         SELECT $1, $2 || '-' || n, 'Payment', '2026-03-10', n, 'Payment ' || n FROM generate_series(1, 103) n`,
        [w.companyId, w.tag]
      );
      const range = { startDate: "2026-03-01", endDate: "2026-03-31" };
      const legacy = await w.agent.get("/api/factory/daybook").query(range).expect(200);
      expect(Array.isArray(legacy.body)).toBe(true);
      expect(legacy.body).toHaveLength(100);
      expect([legacy.headers["x-total-count"], legacy.headers["x-has-more"]]).toEqual(["103", "true"]);

      const paged = await w.agent
        .get("/api/factory/daybook")
        .query({ ...range, page: 1, limit: 250 })
        .expect(200);
      expect(paged.body.total).toBe(103);
      // The legacy array is exactly the first page of the structured read.
      expect(legacy.body.map((row: { id: number }) => row.id)).toEqual(
        paged.body.items.slice(0, 100).map((row: { id: number }) => row.id)
      );
    }));
});
