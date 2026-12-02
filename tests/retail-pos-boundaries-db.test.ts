/**
 * Retail POS boundaries in a rolled-back world: a Retail company cannot post
 * through the legacy quantity-only POS sale endpoint, and the database itself
 * refuses a second sale, return, stock operation or stock movement carrying an
 * already-used idempotency key or event. (Retrying the sale, return, transfer
 * and cancellation routes is exercised end to end in
 * tests/retail-pos-integration.test.ts and
 * tests/retail-pos-inventory-workflow-integration.test.ts.)
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function constraintRefusing(w: FactoryWorld, insert: () => Promise<unknown>) {
  await w.q("SAVEPOINT dup");
  try {
    await insert();
    return null;
  } catch (error) {
    return (error as { constraint?: string }).constraint ?? String(error);
  } finally {
    await w.q("ROLLBACK TO SAVEPOINT dup");
  }
}

describe("Retail POS boundaries", () => {
  it("sends Retail companies to the exact-variant POS instead of the legacy sale endpoint", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'retail' WHERE id = $1`, [w.companyId]);
      const res = await w.agent.post("/api/pos/sales").send({ locationId: w.locationId, items: [] });
      expect([res.status, res.body.code]).toEqual([409, "RETAIL_POS_ENDPOINT_REQUIRED"]);
    }));

  it("refuses a repeated sale idempotency key per company", () =>
    withFactoryWorld(async (w) => {
      const sale = () =>
        w.q(
          `INSERT INTO retail_pos_sales (company_id, location_id, created_by, idempotency_key)
           VALUES ($1, $2, $3, $4)`,
          [w.companyId, w.locationId, w.userId, `${w.tag}-sale`]
        );
      await sale();
      expect(await constraintRefusing(w, sale)).toBe("retail_pos_sales_company_idempotency_unique");
    }));

  it("declares the return, stock-operation and movement-event uniqueness in the database", () =>
    withFactoryWorld(async (w) => {
      const rows = await w.q<{ conname: string; def: string }>(
        `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
          WHERE conname = ANY($1::text[])
         UNION ALL
         SELECT indexname, indexdef FROM pg_indexes WHERE indexname = ANY($1::text[])`,
        [
          [
            "retail_pos_returns_company_idempotency_unique",
            "retail_stock_operations_company_idempotency_unique",
            "retail_stock_movements_company_event_unique",
          ],
        ]
      );
      const names = new Set(rows.map((row) => row.conname));
      expect([...names].sort()).toEqual([
        "retail_pos_returns_company_idempotency_unique",
        "retail_stock_movements_company_event_unique",
        "retail_stock_operations_company_idempotency_unique",
      ]);
      for (const row of rows) expect(row.def, row.conname).toMatch(/UNIQUE/i);
    }));
});
