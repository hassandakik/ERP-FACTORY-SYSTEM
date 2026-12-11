/**
 * Insurance routes act on the session's company only: another company's
 * members are neither listed nor changed, a request-supplied companyId for
 * another company is refused even for an Admin, and generated insurance
 * journals go through the central posting engine as ERP vouchers.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function member(world: FactoryWorld, companyId: number, name: string) {
  return world.one(
    `INSERT INTO insurance_members (company_id, name, amount, start_date, active)
     VALUES ($1, $2, 100, '2026-01-01', true) RETURNING id`,
    [companyId, name]
  );
}

describe("insurance company isolation over HTTP", () => {
  it("keeps reads and writes inside the session company", async () => {
    await withFactoryWorld(async (world) => {
      const otherCompanyId = await world.one(
        `INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'factory') RETURNING id`,
        [`INS${world.tag}`.slice(0, 18)]
      );
      const foreign = await member(world, otherCompanyId, `Foreign ${world.tag}`);

      const list = await world.agent.get("/api/insurance/members");
      expect(list.status, list.text).toBe(200);
      expect(list.body.map((row: { id: number }) => row.id)).not.toContain(foreign);

      expect((await world.agent.patch(`/api/insurance/members/${foreign}/toggle`)).status).toBe(404);
      expect((await world.agent.delete(`/api/insurance/members/${foreign}`)).status).toBe(404);
      const [still] = await world.q(`SELECT active FROM insurance_members WHERE id = $1`, [foreign]);
      expect(still.active).toBe(true);

      const crossCompany = await world.agent
        .post("/api/insurance/members")
        .send({ companyId: otherCompanyId, name: `Smuggled ${world.tag}`, amount: "50", startDate: "2026-01-01" });
      expect(crossCompany.status).toBeGreaterThanOrEqual(400);
      expect(crossCompany.status).toBeLessThan(500);
      const smuggled = await world.q(`SELECT 1 FROM insurance_members WHERE name = $1`, [`Smuggled ${world.tag}`]);
      expect(smuggled).toEqual([]);
    });
  });

  it("posts the generated insurance journal through the central posting engine", async () => {
    await withFactoryWorld(async (world) => {
      const created = await world.agent
        .post("/api/insurance/members")
        .send({ name: `Member ${world.tag}`, amount: "120", startDate: "2026-01-01" });
      expect(created.status, created.text).toBeLessThan(300);

      const generated = await world.agent.post("/api/insurance/generate").send({ month: 6, year: 2026 });
      expect(generated.status, generated.text).toBeLessThan(300);
      const vouchers = await world.q(
        `SELECT v.source_module, sum(e.debit_amount)::float AS debit, sum(e.credit_amount)::float AS credit
           FROM vouchers v JOIN voucher_entries e ON e.voucher_id = v.id
          WHERE v.company_id = $1 GROUP BY v.id, v.source_module`,
        [world.companyId]
      );
      expect(vouchers).toHaveLength(1);
      expect(vouchers[0].source_module).toBe("ERP");
      expect(vouchers[0].debit).toBe(vouchers[0].credit);
    });
  });
});
