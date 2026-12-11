/**
 * Weekly production bonus routes over HTTP: the money views (review list,
 * payments, reconciliation, preview) answer only Admins and Owners, and every
 * weekly route also carries the Production Targets tab guard, which refuses a
 * user whose tab is hidden before the role check.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const BASE = "/api/factory/production-target-bonuses";
const WEEK = "2026-01-05";
const reads: Array<[string, Record<string, string>]> = [
  [`${BASE}/weekly-reviews`, { weekOf: WEEK }],
  [`${BASE}/weekly-payments`, { start: WEEK, end: "2026-01-11" }],
  [`${BASE}/weekly-reconciliation`, { start: WEEK, end: "2026-01-11" }],
];

async function hideProductionTargets(w: FactoryWorld, role: string) {
  const [user] = await w.q<{ id: string }>(
    `SELECT user_id AS id FROM user_company_roles WHERE company_id = $1 AND role = $2`,
    [w.companyId, role]
  );
  await w.q(
    `INSERT INTO factory_user_profiles (company_id, user_id, display_name, hidden_cost_fields)
     VALUES ($1, $2, 'Hidden', ARRAY['hide_tab_stockentry_production_targets'])`,
    [w.companyId, user.id]
  );
}

describe("weekly production bonus route access", () => {
  it("answers the money views to Admins only, and refuses a user with the tab hidden", () =>
    withFactoryWorld(async (w) => {
      for (const [path, query] of reads) {
        const admin = await w.agent.get(path).query(query);
        expect(admin.status, `${path}: ${admin.text}`).toBe(200);
      }
      const manager = await w.agentFor("Manager");
      for (const [path, query] of reads) {
        expect((await manager.get(path).query(query)).status, path).toBe(403);
      }
      expect((await manager.post(`${BASE}/weekly-reviews/decide`).send({})).status).toBe(403);

      const preview = `${BASE}/weekly-preview`;
      const all = [[preview, { weekOf: WEEK }] as const, ...reads];
      for (const [path, query] of all) {
        const byRole = await manager.get(path).query(query);
        expect([byRole.status, byRole.body.code], path).toEqual([403, "ADMIN_OR_OWNER_REQUIRED"]);
      }
      // With the Production Targets tab hidden, the tab guard refuses first.
      await hideProductionTargets(w, "Manager");
      for (const [path, query] of all) {
        const hidden = await manager.get(path).query(query);
        expect(hidden.status, path).toBe(403);
        expect(hidden.body.code, path).toMatch(/^FACTORY_/);
      }
    }));
});
