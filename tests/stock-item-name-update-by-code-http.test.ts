/**
 * POST /api/stock-items/update-names-by-code renames live items of the session
 * company by code, changes nothing but the name, and audits each change.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function item(world: FactoryWorld, companyId: number, code: string, deleted = false) {
  return world.one(
    `INSERT INTO stock_items (company_id, code, name, uom, selling_price, opening_qty, deleted_at)
     VALUES ($1, $2::text, $3::text, 'PCS', 12, 7, $4) RETURNING id`,
    [companyId, code, `Old ${code}`, deleted ? new Date() : null]
  );
}

describe("stock item rename by code", () => {
  it("renames only the company's live items and only their name, with an audit entry", async () => {
    await withFactoryWorld(async (world) => {
      const other = await world.one(
        `INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'erp') RETURNING id`,
        [`REN${world.tag}`.slice(0, 18)]
      );
      const code = `RN-${world.tag}`.slice(0, 30);
      const own = await item(world, world.companyId, code);
      const foreign = await item(world, other, code);
      const deletedCode = `${code}-D`.slice(0, 30);
      const deleted = await item(world, world.companyId, deletedCode, true);

      const res = await world.agent.post("/api/stock-items/update-names-by-code").send({
        rows: [
          { code, newName: "Renamed bale" },
          { code: deletedCode, newName: "Should not apply" },
        ],
      });
      expect(res.status, res.text).toBe(200);

      const rows = await world.q(
        `SELECT id, name, selling_price::float AS price, opening_qty::float AS qty FROM stock_items WHERE id = ANY($1::int[]) ORDER BY id`,
        [[own, foreign, deleted]]
      );
      const byId = new Map(rows.map((row) => [row.id, row]));
      expect(byId.get(own)).toMatchObject({ name: "Renamed bale", price: 12, qty: 7 });
      expect(byId.get(foreign)?.name).toBe(`Old ${code}`);
      expect(byId.get(deleted)?.name).toBe(`Old ${deletedCode}`);

      const audit = await world.q(
        `SELECT 1 FROM audit_log WHERE company_id = $1 AND table_name = 'stock_items' AND record_id::text = $2::text`,
        [world.companyId, String(own)]
      );
      expect(audit.length).toBeGreaterThan(0);

      expect((await world.agent.post("/api/stock-items/update-names-by-code").send({ rows: [] })).status).toBe(400);
    });
  });
});
