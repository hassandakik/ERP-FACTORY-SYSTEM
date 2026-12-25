/**
 * Worker categories and worker bonuses belong to the Factory company, even
 * while the same login has another company open in ERP. Over HTTP in a
 * rolled-back world: the other company's rows stay unseen and untouched.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

/** Give the login a second, ERP company and open it, leaving the Factory company assigned. */
async function openErpCompany(w: FactoryWorld) {
  const erpId = await w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
    [`${w.tag}E`]
  );
  await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [w.userId, erpId]);
  const set = await w.agent.post("/api/auth/set-company").send({ companyId: erpId });
  expect(set.status, set.text).toBe(200);
  return erpId;
}

const worker = (w: FactoryWorld, companyId: number, name: string) =>
  w.one(
    `INSERT INTO factory_workers (company_id, full_name, active, hourly_rate) VALUES ($1, $2, true, '1') RETURNING id`,
    [companyId, name]
  );

const category = (w: FactoryWorld, companyId: number, name: string) =>
  w.one(
    `INSERT INTO factory_worker_categories (company_id, name, worker_ids) VALUES ($1, $2, '[]'::jsonb) RETURNING id`,
    [companyId, name]
  );

const bonus = (w: FactoryWorld, companyId: number, workerId: number) =>
  w.one(
    `INSERT INTO worker_bonuses (company_id, worker_id, bonus_date, amount, status) VALUES ($1, $2, '2026-01-05', '10', 'pending') RETURNING id`,
    [companyId, workerId]
  );

const ids = (rows: Array<{ id: unknown }>) => rows.map((row) => Number(row.id));

describe("Factory worker pages with another company open in ERP", () => {
  it("lists, adds, renames and deletes the Factory company's categories only", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      const member = await worker(w, w.companyId, "Factory worker");
      const ours = await category(w, w.companyId, "Factory team");
      const theirs = await category(w, erpId, "ERP team");
      const url = "/api/factory/worker-categories";

      const list = await w.agent.get(url);
      expect(list.status, list.text).toBe(200);
      expect(ids(list.body)).toEqual([ours]);

      const created = await w.agent.post(url).send({ name: "New team", workerIds: [member] });
      expect(created.status, created.text).toBe(200);
      expect(created.body).toMatchObject({ companyId: w.companyId, workerIds: [member] });

      expect((await w.agent.patch(`${url}/${ours}`).send({ name: "Renamed" })).status).toBe(200);
      expect((await w.agent.patch(`${url}/${theirs}`).send({ name: "Taken over" })).status).toBe(404);

      await w.agent.delete(`${url}/${theirs}`).send({});
      expect((await w.agent.delete(`${url}/${ours}`).send({})).status).toBe(200);
      const left = await w.q<{ id: number; name: string }>(
        `SELECT id, name FROM factory_worker_categories WHERE company_id = ANY($1) ORDER BY id`,
        [[w.companyId, erpId]]
      );
      expect(left.map((row) => row.name)).toEqual(["ERP team", "New team"]);
    }));

  it("lists, adds, pays and deletes the Factory company's bonuses only", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      const member = await worker(w, w.companyId, "Factory worker");
      const ours = await bonus(w, w.companyId, member);
      const theirs = await bonus(w, erpId, await worker(w, erpId, "ERP worker"));
      const cash = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Factory cash', 'Cash') RETURNING id`,
        [w.companyId, `${w.tag}C`]
      );
      const url = "/api/factory/worker-bonuses";

      const list = await w.agent.get(url);
      expect(list.status, list.text).toBe(200);
      expect(ids(list.body)).toEqual([ours]);

      const created = await w.agent.post(url).send({ workerId: member, bonusDate: "2026-01-06", amount: "5" });
      expect(created.status, created.text).toBe(201);
      expect(Number(created.body.company_id)).toBe(w.companyId);

      const pay = (id: number) =>
        w.agent.post(`${url}/${id}/pay`).send({ cashAccountId: cash, paidDate: "2026-01-07" });
      expect((await pay(theirs)).status).toBe(404);
      const paid = await pay(ours);
      expect(paid.status, paid.text).toBe(200);
      const vouchers = await w.q<{ company_id: number }>(
        `SELECT company_id FROM vouchers WHERE voucher_number LIKE $1`,
        [`WBONUS-${ours}-%`]
      );
      expect(vouchers.map((row) => row.company_id)).toEqual([w.companyId]);

      expect((await w.agent.delete(`${url}/${theirs}`).send({})).status).toBe(404);
      expect((await w.agent.delete(`${url}/${created.body.id}`).send({})).status).toBe(200);
      expect(await w.q(`SELECT id FROM worker_bonuses WHERE id = $1`, [theirs])).toHaveLength(1);
    }));
});
