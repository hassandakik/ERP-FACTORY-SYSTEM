/**
 * The Production Value report's Balance on Table over HTTP in a rolled-back
 * world: the overall card is the as-of balance (cumulative mix minus produced
 * bales through the end date, at the cumulative batch rate), the period card
 * is the net movement between the day before the period and its end (here a
 * drawdown, valued at the period's mixing rate), and a user whose report costs
 * are hidden sees the weights but no cost or value.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

let seq = 0;
async function mix(w: FactoryWorld, date: string, kg: string, cost: string) {
  await w.q(
    `INSERT INTO factory_mix_batches (company_id, batch_code, batch_number, batch_date, total_weight_kg, used_kg,
       cost_per_kg, total_cost, status, created_at)
     VALUES ($1, $2::varchar, $2::text, $3, $4, '0', ($5::numeric / $4::numeric), $5, 'OPEN', $3::date + interval '8 hours')`,
    [w.companyId, `${w.tag}M${++seq}`, date, kg, cost]
  );
}

async function bale(w: FactoryWorld, date: string, kg: string) {
  await w.q(
    `INSERT INTO factory_bales (company_id, reference_number, weight_kg, status, stock_entry_date, created_at)
     VALUES ($1, $2, $3, 'IN_STOCK', $4, $4::date + interval '10 hours')`,
    [w.companyId, `${w.tag}B${++seq}`, kg, date]
  );
}

describe("Production Value report Balance on Table", () => {
  it("reports the as-of balance and the period's drawdown, and hides costs from restricted users", () =>
    withFactoryWorld(async (w) => {
      // Before the period: 1000 kg mixed at $0.50, 300 kg pressed -> 700 kg on the table.
      await mix(w, "2026-01-02", "1000", "500");
      await bale(w, "2026-01-02", "300");
      // In the period: 200 kg mixed at $0.60, 500 kg pressed -> 400 kg left.
      await mix(w, "2026-01-05", "200", "120");
      await bale(w, "2026-01-05", "500");

      const res = await w.agent
        .get("/api/factory/production-value-report")
        .query({ from: "2026-01-05", to: "2026-01-06" });
      expect(res.status, res.text).toBe(200);
      expect(res.body.balanceOnTable.weightKg).toBe(400);
      // Cumulative batch rate: $620 / 1200 kg.
      expect(res.body.balanceOnTable.costPerKg).toBeCloseTo(0.5166667, 6);
      expect(res.body.filteredBalanceOnTable).toMatchObject({
        weightKg: 300,
        netChangeKg: -300,
        direction: "decrease",
        costPerKg: 0.6,
        value: 180,
      });
      expect(res.body.summary.remainingMaterialValue).toBe(res.body.balanceOnTable.value);

      // The display-only calculation must leave every existing reporting field identical.
      const before = await w.q(
        "SELECT id, total_cost, cost_per_kg FROM factory_mix_batches WHERE company_id = $1 ORDER BY id",
        [w.companyId]
      );
      const production = await w.agent
        .get("/api/factory/production-value-report")
        .query({ from: "2026-01-05", to: "2026-01-06", view: "production" });
      expect(production.status, production.text).toBe(200);
      const { runningTableBalance, ...legacyPayload } = production.body;
      expect(legacyPayload).toEqual(res.body);
      expect(runningTableBalance).toEqual({ weightKg: 400, costPerKg: 0.5222222222, value: 208.89 });
      expect(
        await w.q("SELECT id, total_cost, cost_per_kg FROM factory_mix_batches WHERE company_id = $1 ORDER BY id", [
          w.companyId,
        ])
      ).toEqual(before);

      const restricted = await w.agentFor("Manager");
      const [user] = await w.q<{ id: string }>(
        `SELECT user_id AS id FROM user_company_roles WHERE company_id = $1 AND role = 'Manager'`,
        [w.companyId]
      );
      await w.q(
        `INSERT INTO factory_user_profiles (company_id, user_id, display_name, hidden_cost_fields)
         VALUES ($1, $2, 'M', ARRAY['production_report_costing'])`,
        [w.companyId, user.id]
      );
      const hidden = await restricted
        .get("/api/factory/production-value-report")
        .query({ from: "2026-01-05", to: "2026-01-06", view: "production" });
      expect(hidden.status, hidden.text).toBe(200);
      expect(hidden.body.costsHidden).toBe(true);
      expect(hidden.body.balanceOnTable).toEqual({ weightKg: 400, costPerKg: 0, value: 0 });
      expect(hidden.body.filteredBalanceOnTable).toMatchObject({ weightKg: 300, costPerKg: 0, value: 0 });
      expect(hidden.body.summary.remainingMaterialValue).toBe(0);
      expect(hidden.body).not.toHaveProperty("runningTableBalance");
    }));
});
