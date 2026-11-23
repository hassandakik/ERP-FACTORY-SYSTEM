/**
 * Company scope of the factory payroll routes (generate, preview, mark-paid,
 * payment summary PDF), one rolled-back factory company per test.
 *
 * Each route takes its company from the session. A companyId in the body that
 * names another company is refused before the handler runs, and every row id
 * the request names (payroll, worker, cash account) must belong to the
 * session company: another company's row answers exactly like a missing one
 * and nothing is written to it.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function otherCompany(w: FactoryWorld, suffix: string) {
  return w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
    [`${w.tag}${suffix}`]
  );
}

const worker = (w: FactoryWorld, companyId: number, name: string) =>
  w.one(
    `INSERT INTO factory_workers (company_id, full_name, salary_type, base_salary, active)
     VALUES ($1, $2, 'Monthly', '1000.00', true) RETURNING id`,
    [companyId, name]
  );

const payroll = (w: FactoryWorld, companyId: number, workerId: number, net: string) =>
  w.one(
    `INSERT INTO factory_payrolls (company_id, worker_id, period_start, period_end, net_salary, status)
     VALUES ($1, $2, '2026-05-01', '2026-05-31', $3, 'APPROVED') RETURNING id`,
    [companyId, workerId, net]
  );

const cashAccount = (w: FactoryWorld, companyId: number, code: string) =>
  w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Till', 'Cash') RETURNING id`,
    [companyId, `${w.tag}-${code}`]
  );

async function payrollRow(w: FactoryWorld, id: number) {
  const [row] = await w.q<{ status: string; cash_account_id: number | null; paid_at: string | null }>(
    `SELECT status, cash_account_id, paid_at FROM factory_payrolls WHERE id = $1`,
    [id]
  );
  return row;
}

const countWhere = async (w: FactoryWorld, sql: string, params: unknown[]) =>
  Number((await w.q<{ n: string }>(sql, params))[0].n);

describe("POST /api/factory/payroll/generate company scope", () => {
  it("refuses another company named in the body and generates nothing for it", () =>
    withFactoryWorld(async (w) => {
      const other = await otherCompany(w, "G");
      await worker(w, other, "Foreign Worker");
      const res = await w.agent
        .post("/api/factory/payroll/generate")
        .send({ companyId: other, startDate: "2026-05-01", endDate: "2026-05-31" });
      expect(res.status).toBe(403);
      expect(await countWhere(w, `SELECT count(*) AS n FROM factory_payrolls WHERE company_id = $1`, [other])).toBe(0);
    }));

  it("generates for the session company", () =>
    withFactoryWorld(async (w) => {
      const own = await worker(w, w.companyId, "Own Worker");
      const other = await otherCompany(w, "H");
      await worker(w, other, "Foreign Worker");
      const res = await w.agent
        .post("/api/factory/payroll/generate")
        .send({ companyId: w.companyId, startDate: "2026-05-01", endDate: "2026-05-31" });
      expect(res.status, res.text).toBe(200);
      expect(res.body.map((row: { workerId: number }) => row.workerId)).toEqual([own]);
      expect(await countWhere(w, `SELECT count(*) AS n FROM factory_payrolls WHERE company_id = $1`, [other])).toBe(0);
    }));
});

describe("POST /api/factory/payrolls/preview company scope", () => {
  it("refuses another company in the body and never previews its workers by id", () =>
    withFactoryWorld(async (w) => {
      const other = await otherCompany(w, "P");
      const foreignWorker = await worker(w, other, "Foreign Worker");
      const own = await worker(w, w.companyId, "Own Worker");
      const period = { periodStart: "2026-05-01", periodEnd: "2026-05-31" };

      const named = await w.agent.post("/api/factory/payrolls/preview").send({ companyId: other, ...period });
      expect(named.status).toBe(403);

      const byId = await w.agent
        .post("/api/factory/payrolls/preview")
        .send({ workerIds: [foreignWorker, own], ...period });
      expect(byId.status).toBe(200);
      expect(byId.body.map((row: { id: number }) => row.id)).toEqual([own]);
    }));
});

describe("PATCH /api/factory/payrolls/:id/mark-paid company scope", () => {
  it("answers 404 for another company's payroll and leaves it unpaid", () =>
    withFactoryWorld(async (w) => {
      const other = await otherCompany(w, "M");
      const foreign = await payroll(w, other, await worker(w, other, "Foreign Worker"), "0.00");
      const res = await w.agent.patch(`/api/factory/payrolls/${foreign}/mark-paid`).send({});
      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/);
      expect((await payrollRow(w, foreign)).status).toBe("APPROVED");

      const named = await w.agent.patch(`/api/factory/payrolls/${foreign}/mark-paid`).send({ companyId: other });
      expect(named.status).toBe(403);
      expect((await payrollRow(w, foreign)).status).toBe("APPROVED");
    }));

  it("refuses another company's cash account, even on a zero payroll, and writes nothing", () =>
    withFactoryWorld(async (w) => {
      const other = await otherCompany(w, "N");
      const foreignCash = await cashAccount(w, other, "FC");
      const ownWorker = await worker(w, w.companyId, "Own Worker");
      const zero = await payroll(w, w.companyId, ownWorker, "0.00");
      const paid = await payroll(w, w.companyId, ownWorker, "250.00");

      for (const id of [zero, paid]) {
        const res = await w.agent
          .patch(`/api/factory/payrolls/${id}/mark-paid`)
          .send({ cashAccountId: foreignCash, paymentDate: "2026-06-05" });
        expect([res.status, res.body.message]).toEqual([400, "Cash account not found"]);
        expect(await payrollRow(w, id)).toMatchObject({ status: "APPROVED", cash_account_id: null, paid_at: null });
      }
      expect(
        await countWhere(w, `SELECT count(*) AS n FROM voucher_entries WHERE ledger_account_id = $1`, [foreignCash])
      ).toBe(0);
    }));

  it("still pays the session company's payroll from its own cash account", () =>
    withFactoryWorld(async (w) => {
      const cash = await cashAccount(w, w.companyId, "OC");
      const id = await payroll(w, w.companyId, await worker(w, w.companyId, "Own Worker"), "250.00");
      const res = await w.agent
        .patch(`/api/factory/payrolls/${id}/mark-paid`)
        .send({ companyId: w.companyId, cashAccountId: cash, paymentDate: "2026-06-05" });
      expect(res.status, res.text).toBe(200);
      expect(await payrollRow(w, id)).toMatchObject({ status: "PAID", cash_account_id: cash });
    }));
});

describe("POST /api/factory/payrolls/mark-paid-bulk company scope", () => {
  it("refuses a batch holding another company's payroll or cash account and pays none of it", () =>
    withFactoryWorld(async (w) => {
      const other = await otherCompany(w, "B");
      const foreignPayroll = await payroll(w, other, await worker(w, other, "Foreign Worker"), "0.00");
      const foreignCash = await cashAccount(w, other, "BC");
      const own = await payroll(w, w.companyId, await worker(w, w.companyId, "Own Worker"), "0.00");

      const mixed = await w.agent
        .post("/api/factory/payrolls/mark-paid-bulk")
        .send({ payrollIds: [own, foreignPayroll], paymentDate: "2026-06-05" });
      expect(mixed.status).toBe(404);

      const cash = await w.agent
        .post("/api/factory/payrolls/mark-paid-bulk")
        .send({ payrollIds: [own], cashAccountId: foreignCash, paymentDate: "2026-06-05" });
      expect([cash.status, cash.body.message]).toEqual([400, "Cash account not found"]);

      expect((await payrollRow(w, own)).status).toBe("APPROVED");
      expect(await payrollRow(w, foreignPayroll)).toMatchObject({ status: "APPROVED", cash_account_id: null });

      const ok = await w.agent
        .post("/api/factory/payrolls/mark-paid-bulk")
        .send({ payrollIds: [own], paymentDate: "2026-06-05" });
      expect(ok.status, ok.text).toBe(200);
      expect((await payrollRow(w, own)).status).toBe("PAID");
    }));
});
