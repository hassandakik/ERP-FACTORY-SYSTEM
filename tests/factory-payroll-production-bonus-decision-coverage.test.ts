/**
 * /api/factory/payroll/:id/production-bonuses (read and decision) through the
 * real app inside one rolled-back transaction: id/company checks, the Admin
 * gate, decision validation, non-DRAFT payrolls, unmatched allocations, the
 * block on a worker/day whose Production Targets bonus was already paid, and
 * approve/reject with the payroll bonus and net salary recalculated.
 */
import { describe, expect, it, vi } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { createBonusWorld } from "./helpers/productionBonusFixture";
import { defined } from "@shared/defined";

const url = (id: number | string) => `/api/factory/payroll/${id}/production-bonuses`;

async function payrollWithBonuses(w: FactoryWorld, companyId = w.companyId, status = "DRAFT") {
  const workerId = await w.one(
    `INSERT INTO factory_workers (company_id, full_name, active) VALUES ($1, 'Presser', TRUE) RETURNING id`,
    [companyId]
  );
  const payrollId = await w.one(
    `INSERT INTO factory_payrolls (company_id, worker_id, period_start, period_end, bonuses, net_salary, status)
     VALUES ($1, $2, '2026-05-01', '2026-05-31', '5.00', '105.00', $3) RETURNING id`,
    [companyId, workerId, status]
  );
  const positionId = await w.one(
    `INSERT INTO factory_production_positions (company_id, name) VALUES ($1, $2) RETURNING id`,
    [companyId, `Press ${status} ${Math.floor(Math.random() * 1e9)}`]
  );
  const runs: number[] = [];
  for (const [day, amount] of [
    ["2026-05-04", "10.00"],
    ["2026-05-05", "6.00"],
  ]) {
    const runId = await w.one(
      `INSERT INTO factory_production_bonus_runs (company_id, production_date, position_id, position_name_snapshot,
         target_bales, actual_bales, extra_bales, bonus_per_extra_bale, bonus_pool, member_count, status)
       VALUES ($1, $2::date, $3, 'Press', 10, 12, 2, '5.00', $4, 1, 'PENDING') RETURNING id`,
      [companyId, day, positionId, amount]
    );
    await w.q(
      `INSERT INTO factory_production_bonus_allocations (company_id, run_id, worker_id, worker_name_snapshot, amount,
         decision_status, payroll_id)
       VALUES ($1, $2, $3, 'Presser', $4, 'PENDING', $5)`,
      [companyId, runId, workerId, amount, payrollId]
    );
    runs.push(runId);
  }
  return { workerId, payrollId, runs };
}

const allocations = (w: FactoryWorld, payrollId: number) =>
  w.q(
    `SELECT run_id, decision_status AS status FROM factory_production_bonus_allocations WHERE payroll_id = $1 ORDER BY run_id`,
    [payrollId]
  );

describe("payroll production bonuses", () => {
  it("attaches outstanding proposals only to an eligible draft and preserves later list reads", () =>
    withFactoryWorld(async (w) => {
      const draft = await payrollWithBonuses(w);
      const locked = await payrollWithBonuses(w, w.companyId, "APPROVED");
      const overlapping = await w.one(
        `INSERT INTO factory_payrolls (company_id, worker_id, period_start, period_end, status)
         VALUES ($1,$2,'2026-05-01','2026-05-20','DRAFT') RETURNING id`,
        [w.companyId, draft.workerId]
      );
      await w.q("UPDATE factory_production_bonus_allocations SET payroll_id = NULL WHERE payroll_id = ANY($1::int[])", [
        [draft.payrollId, locked.payrollId],
      ]);
      const first = await w.agent.get("/api/factory/payrolls").expect(200);
      const again = await w.agent.get("/api/factory/payrolls").expect(200);
      expect(again.body).toEqual(first.body);
      expect(first.body.find((row: { id: number }) => row.id === draft.payrollId)).toMatchObject({
        productionBonusPendingCount: 2,
        pendingProductionBonus: "16.00",
      });
      expect(await allocations(w, draft.payrollId)).toHaveLength(2);
      expect(await allocations(w, locked.payrollId)).toEqual([]);
      expect(await allocations(w, overlapping)).toEqual([]);
    }));

  it.each(["workers list", "payroll list", "summary"])(
    "returns refreshed amounts immediately when %s attaches an approved outstanding bonus",
    (surface) =>
      withFactoryWorld(async (w) => {
        const draft = await payrollWithBonuses(w);
        await w.q(
          "UPDATE factory_production_bonus_allocations SET payroll_id = NULL, decision_status = 'APPROVED' WHERE payroll_id = $1",
          [draft.payrollId]
        );
        const endpoint =
          surface === "summary"
            ? `/api/factory/payroll/${draft.payrollId}/summary`
            : surface === "payroll list"
              ? `/api/factory/payroll?companyId=${w.companyId}`
              : "/api/factory/payrolls";
        const first = await w.agent.get(endpoint).expect(200);
        const payroll = Array.isArray(first.body)
          ? first.body.find((row: { id: number }) => row.id === draft.payrollId)
          : first.body;
        expect(payroll).toMatchObject({
          bonuses: "21.00",
          netSalary: "121.00",
          productionBonus: "16.00",
          otherBonuses: "5.00",
        });
        const stored = await w.q("SELECT bonuses, net_salary FROM factory_payrolls WHERE id = $1", [draft.payrollId]);
        expect(stored).toEqual([{ bonuses: payroll.bonuses, net_salary: payroll.netSalary }]);
        expect((await w.agent.get(endpoint).expect(200)).body).toEqual(first.body);
      })
  );

  it.each(["workers list", "payroll list", "summary"])(
    "keeps %s amounts consistent when another read attaches bonuses after its initial payroll read",
    (surface) =>
      withFactoryWorld(async (w) => {
        const draft = await payrollWithBonuses(w);
        await w.q(
          "UPDATE factory_production_bonus_allocations SET payroll_id = NULL, decision_status = 'APPROVED' WHERE payroll_id = $1",
          [draft.payrollId]
        );
        const endpoint =
          surface === "summary"
            ? `/api/factory/payroll/${draft.payrollId}/summary`
            : surface === "payroll list"
              ? `/api/factory/payroll?companyId=${w.companyId}`
              : "/api/factory/payrolls";
        const selectPayroll = (body: Record<string, unknown> | Array<Record<string, unknown>>) =>
          Array.isArray(body) ? body.find((row) => row.id === draft.payrollId) : body;
        const expected = {
          bonuses: "21.00",
          netSalary: "121.00",
          productionBonus: "16.00",
          otherBonuses: "5.00",
        };
        const query = w.client.query;
        let interleaved = false;
        const querySpy = vi.spyOn(w.client, "query").mockImplementation(async (...args: unknown[]) => {
          const result = await Reflect.apply(query, w.client, args);
          const statement = typeof args[0] === "string" ? args[0] : ((args[0] as { text?: string })?.text ?? "");
          if (!interleaved && /^\s*select\b/i.test(statement) && /from "factory_payrolls"/i.test(statement)) {
            interleaved = true;
            // B retains its original row while A completes the attachment.
            // Replaying this statement order on the rollback fixture gives B
            // the same visibility as READ COMMITTED after A has committed.
            const competing = await w.agent.get(endpoint).expect(200);
            expect(selectPayroll(competing.body)).toMatchObject(expected);
          }
          return result;
        });
        try {
          const response = await w.agent.get(endpoint).expect(200);
          expect(interleaved).toBe(true);
          expect(selectPayroll(response.body)).toMatchObject(expected);
          expect((await w.agent.get(endpoint).expect(200)).body).toEqual(response.body);
        } finally {
          querySpy.mockRestore();
        }
      })
  );

  it.each(["workers list", "payroll list", "summary", "worker history"])(
    "keeps %s operands and net together when a manual edit commits after its initial payroll read",
    (surface) =>
      withFactoryWorld(async (w) => {
        const draft = await payrollWithBonuses(w);
        await w.q("UPDATE factory_payrolls SET base_salary = '100.00' WHERE id = $1", [draft.payrollId]);
        const endpoint =
          surface === "summary"
            ? `/api/factory/payroll/${draft.payrollId}/summary`
            : surface === "worker history"
              ? `/api/factory/workers/${draft.workerId}/payrolls`
              : surface === "payroll list"
                ? `/api/factory/payroll?companyId=${w.companyId}`
                : "/api/factory/payrolls";
        const edit = { deductions: "20.00", advances: "10.00", overtimePay: "7.50", overtimeHours: "1.25" };
        const assertAmounts = (body: Record<string, unknown> | Array<Record<string, unknown>>) => {
          const payroll = Array.isArray(body)
            ? defined(
                body.find((row) => row.id === draft.payrollId),
                "body entry with id === draft.payrollId"
              )
            : body;
          expect(payroll).toMatchObject({
            ...edit,
            baseSalary: "100.00",
            bonuses: "5.00",
            netSalary: "82.50",
            productionBonus: "0.00",
            otherBonuses: "5.00",
          });
          const gross = ["baseSalary", "baleEarnings", "kgEarnings", "overtimePay", "bonuses", "transport"].reduce(
            (total, key) => total + Number(payroll[key] ?? 0),
            0
          );
          expect(Number(payroll.netSalary)).toBe(gross - Number(payroll.deductions) - Number(payroll.advances));
        };
        const query = w.client.query;
        let interleaved = false;
        const querySpy = vi.spyOn(w.client, "query").mockImplementation(async (...args: unknown[]) => {
          const result = await Reflect.apply(query, w.client, args);
          const statement = typeof args[0] === "string" ? args[0] : ((args[0] as { text?: string })?.text ?? "");
          if (!interleaved && /^\s*select\b/i.test(statement) && /from "factory_payrolls"/i.test(statement)) {
            interleaved = true;
            // Keep the GET's initial row while the supported PATCH commits
            // its real payroll, voucher and audit changes on the rollback fixture.
            const changed = await w.agent.patch(`/api/factory/payroll/${draft.payrollId}`).send(edit).expect(200);
            assertAmounts(changed.body);
          }
          return result;
        });
        try {
          const response = await w.agent.get(endpoint).expect(200);
          expect(interleaved).toBe(true);
          assertAmounts(response.body);
          expect((await w.agent.get(endpoint).expect(200)).body).toEqual(response.body);
        } finally {
          querySpy.mockRestore();
        }
      })
  );

  it("reads only this company's payroll", () =>
    withFactoryWorld(async (w) => {
      expect((await w.agent.get(url("abc"))).status).toBe(400);
      expect((await w.agent.get(url(2147483000))).status).toBe(404);
      const other = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
        `${w.tag}O`,
      ]);
      const theirs = await payrollWithBonuses(w, other);
      expect((await w.agent.get(url(theirs.payrollId))).status).toBe(404);
      const mine = await payrollWithBonuses(w);
      const res = await w.agent.get(url(mine.payrollId));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.totals).toMatchObject({ pendingCount: 2 });
    }));

  it("refuses non-admins, bad input, other companies and non-draft payrolls without writing", () =>
    withFactoryWorld(async (w) => {
      const p = await payrollWithBonuses(w);
      const before = await allocations(w, p.payrollId);
      const manager = await w.agentFor("Manager");
      const denied = await manager.post(`${url(p.payrollId)}/decision`).send({ decision: "APPROVED", all: true });
      expect(denied.status).toBe(403);

      const post = (id: number | string, body: Record<string, unknown>) =>
        w.agent.post(`${url(id)}/decision`).send(body);
      expect((await post("x", { decision: "APPROVED", all: true })).status).toBe(400);
      expect((await post(p.payrollId, { decision: "MAYBE", all: true })).body.message).toBe(
        "decision must be APPROVED or REJECTED"
      );
      const none = await post(p.payrollId, { decision: "APPROVED", items: [{ runId: "a", workerId: -1 }, null] });
      expect(none.status).toBe(400);
      expect(none.body.message).toBe("Invalid request data");
      const unmatched = await post(p.payrollId, { decision: "APPROVED", items: [{ runId: 2147483000, workerId: 1 }] });
      expect(unmatched.status).toBe(400);
      expect(unmatched.body.message).toMatch(/No matching production bonus/);
      expect((await post(2147483000, { decision: "APPROVED", all: true })).status).toBe(404);

      const other = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
        `${w.tag}Q`,
      ]);
      const theirs = await payrollWithBonuses(w, other);
      expect((await post(theirs.payrollId, { decision: "APPROVED", all: true })).status).toBe(404);
      const posted = await payrollWithBonuses(w, w.companyId, "APPROVED");
      const locked = await post(posted.payrollId, { decision: "REJECTED", all: true });
      expect(locked.status).toBe(409);

      expect(await allocations(w, p.payrollId)).toEqual(before);
      expect((await allocations(w, theirs.payrollId)).every((a) => a.status === "PENDING")).toBe(true);
    }));

  it("blocks approval when the worker's target bonus for that day was paid", () =>
    withFactoryWorld(async (w) => {
      const p = await payrollWithBonuses(w);
      const bonus = await createBonusWorld(w.client, w.companyId);
      const reviewId = await bonus.review("2026-05-04", p.workerId, { amount: "3.00" });
      await bonus.dailyPayment(reviewId, "2026-05-04", p.workerId, "3.00");
      const before = await allocations(w, p.payrollId);
      const res = await w.agent
        .post(`${url(p.payrollId)}/decision`)
        .send({ decision: "APPROVED", items: [{ runId: p.runs[0], workerId: p.workerId }] });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/already paid/);
      expect(await allocations(w, p.payrollId)).toEqual(before);
    }));

  it("approves and rejects allocations, moving the payroll bonus and net salary", () =>
    withFactoryWorld(async (w) => {
      const p = await payrollWithBonuses(w);
      const approve = await w.agent.post(`${url(p.payrollId)}/decision`).send({
        decision: "approved",
        items: [
          { runId: p.runs[0], workerId: p.workerId },
          { runId: p.runs[0], workerId: p.workerId },
        ],
        note: "  good week  ",
      });
      expect(approve.status, JSON.stringify(approve.body)).toBe(200);
      expect(approve.body).toMatchObject({ otherBonus: 5, totalBonus: 15, netSalary: 115, affected: 1 });
      const [note] = await w.q(
        `SELECT decision_note, decided_by FROM factory_production_bonus_allocations WHERE run_id = $1`,
        [p.runs[0]]
      );
      expect(note).toEqual({ decision_note: "good week", decided_by: w.userId });

      const reject = await w.agent.post(`${url(p.payrollId)}/decision`).send({ decision: "REJECTED", all: true });
      expect(reject.status).toBe(200);
      expect(reject.body).toMatchObject({ totalBonus: 5, netSalary: 105, affected: 2 });
      expect((await allocations(w, p.payrollId)).map((a) => a.status)).toEqual(["REJECTED", "REJECTED"]);
      const [payroll] = await w.q(
        `SELECT bonuses::text AS b, net_salary::text AS n FROM factory_payrolls WHERE id = $1`,
        [p.payrollId]
      );
      expect(payroll).toEqual({ b: "5.00", n: "105.00" });
    }));
});
