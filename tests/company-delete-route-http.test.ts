/**
 * DELETE /api/companies/:id over HTTP in a rolled-back world: only an
 * inactive company the Admin may manage can be deleted, never the session's
 * active company, never a company outside the Admin's memberships, and its
 * accounting history only with the exact company code. A permitted delete
 * removes the company's vouchers and their lines together with the company.
 * (The test database role bypasses row-level security, so the route's widening
 * of the database scope to the authorized companies is not observable here.)
 */
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

afterAll(() => closeTestServer());

async function otherCompany(w: FactoryWorld, suffix: string, options: { member?: boolean; active?: boolean } = {}) {
  const id = await w.one(
    `INSERT INTO companies (code, name, company_type, base_currency, active)
     VALUES ($1::varchar, $1::text, 'erp', 'USD', $2) RETURNING id`,
    [`${w.tag}${suffix}`, options.active ?? false]
  );
  if (options.member !== false) {
    await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [w.userId, id]);
  }
  return id;
}

async function withHistory(w: FactoryWorld, companyId: number) {
  const cash = await w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::varchar, $2::text, 'Asset') RETURNING id`,
    [companyId, `${w.tag}C${companyId}`]
  );
  const income = await w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::varchar, $2::text, 'Income') RETURNING id`,
    [companyId, `${w.tag}I${companyId}`]
  );
  const voucher = await w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, currency)
     VALUES ($1, $2, 'Journal', '2026-06-01', 10, 'USD') RETURNING id`,
    [companyId, `${w.tag}-V${companyId}`]
  );
  await w.q(
    `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount)
     VALUES ($1, $2, 10, 0), ($1, $3, 0, 10)`,
    [voucher, cash, income]
  );
  return voucher;
}

const exists = async (w: FactoryWorld, companyId: number) =>
  (await w.q(`SELECT 1 FROM companies WHERE id = $1`, [companyId])).length === 1;

describe("company delete route", () => {
  it("deletes an authorized inactive company with its history only after the exact code", () =>
    withFactoryWorld(async (w) => {
      const target = await otherCompany(w, "DEL");
      const voucher = await withHistory(w, target);

      const unconfirmed = await w.agent
        .delete(`/api/companies/${target}`)
        .send({ forceDeleteWithHistory: true, confirmedCompanyCode: "WRONG" });
      expect(unconfirmed.status).toBe(400);
      expect(await exists(w, target)).toBe(true);

      const deleted = await w.agent
        .delete(`/api/companies/${target}`)
        .send({ forceDeleteWithHistory: true, confirmedCompanyCode: `${w.tag}DEL` });
      expect(deleted.status, deleted.text).toBe(200);
      expect(await exists(w, target)).toBe(false);
      const [{ vouchers, entries }] = await w.q<{ vouchers: number; entries: number }>(
        `SELECT (SELECT count(*)::int FROM vouchers WHERE company_id = $1) AS vouchers,
                (SELECT count(*)::int FROM voucher_entries WHERE voucher_id = $2) AS entries`,
        [target, voucher]
      );
      expect({ vouchers, entries }).toEqual({ vouchers: 0, entries: 0 });
    }));

  it("refuses an active company, the session's own company and a company outside the Admin's memberships", () =>
    withFactoryWorld(async (w) => {
      const active = await otherCompany(w, "ACT", { active: true });
      const refusedActive = await w.agent.delete(`/api/companies/${active}`).send({});
      expect([refusedActive.status, refusedActive.body.code]).toEqual([409, "COMPANY_MUST_BE_INACTIVE"]);

      await w.q(`UPDATE companies SET active = FALSE WHERE id = $1`, [w.companyId]);
      const own = await w.agent.delete(`/api/companies/${w.companyId}`).send({});
      expect([own.status, own.body.code]).toEqual([409, "ACTIVE_COMPANY_DELETE_FORBIDDEN"]);

      const stranger = await otherCompany(w, "STR", { member: false });
      const outside = await w.agent.delete(`/api/companies/${stranger}`).send({});
      expect(outside.status).toBeGreaterThanOrEqual(400);
      expect(outside.status).toBeLessThan(500);

      for (const id of [active, w.companyId, stranger]) expect(await exists(w, id)).toBe(true);
    }));
});
