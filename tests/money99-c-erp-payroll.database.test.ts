/** Correcting a paid payroll run after its month was closed, reviewing old advance deductions, and payroll run screens. */
import { describe, expect, it, vi } from "vitest";
import { db } from "../server/db";
import {
  resolveDeductionReviewTx,
  type DeductionReviewDecision,
} from "../server/services/payroll/advanceDeductionReview";
import { storage } from "../server/storage";
import { defined } from "../shared/defined";
import { closedRun, erpPayrollWorld, salaryVoucher, type ErpPayroll } from "./helpers/money99CPayroll";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("correcting a payroll run of a closed month", () => {
  it("pays the difference of a corrected salary and answers an unchanged one with no new revision", () =>
    withFactoryWorld(async (w) => {
      const c = await closedRun(w);
      const before = await c.vouchers();
      const same = await c.correct([
        { employeeId: c.ada, baseSalary: "1000" },
        { employeeId: c.ben, baseSalary: "800" },
      ]);
      expect([same.status, same.body]).toEqual([200, { revision: 0, changed: false, totalNet: "1760.00" }]);
      expect(await c.vouchers()).toBe(before);

      const raised = await c.correct([
        { employeeId: c.ada, baseSalary: "1025.50" },
        { employeeId: c.ben, baseSalary: "800" },
      ]);
      expect(raised.status, raised.text).toBe(200);
      expect(raised.body).toMatchObject({ revision: 1, changed: true, delta: "25.50", totalNet: "1785.50" });
      const lines = await w.q(
        `SELECT ledger_account_id AS id, (debit_amount - credit_amount)::numeric(18,2)::text AS net
           FROM voucher_entries WHERE voucher_id = $1 ORDER BY net DESC`,
        [raised.body.voucherId]
      );
      expect(lines).toEqual(
        expect.arrayContaining([
          { id: c.p.expense, net: "25.50" },
          { id: c.p.cash, net: "-25.50" },
        ])
      );
    }));

  it("refunds part of a one-time deduction, and only against the deduction rows of that run", () =>
    withFactoryWorld(async (w) => {
      const c = await closedRun(w);
      const items = (kept: string) => [
        { employeeId: c.ada, baseSalary: "1000", payrollDeduction: kept },
        { employeeId: c.ben, baseSalary: "800" },
      ];
      const tooMuch = await c.correct(items("50"));
      expect(tooMuch.body.message).toContain("cannot exceed the amount originally withheld");
      const refund = await c.correct(items("10"));
      expect(refund.status, refund.text).toBe(200);
      expect(refund.body).toMatchObject({ delta: "30.00", totalNet: "1790.00" });
      expect(refund.body.workerDeductionEvidence).toEqual([
        { employeeId: c.ada, sourceIds: [c.deduction], before: "40.00", after: "10.00" },
      ]);
    }));

  it.each<[string, (c: Awaited<ReturnType<typeof closedRun>>) => unknown[], string]>([
    ["leaves a worker out", (c) => [{ employeeId: c.ada, baseSalary: "1000" }], "Keep the original employee list"],
    [
      "has a salary that is not an exact amount",
      (c) => [
        { employeeId: c.ada, baseSalary: "1e3" },
        { employeeId: c.ben, baseSalary: "800" },
      ],
      "exact salary amount",
    ],
    [
      "repays an advance although none was withheld",
      (c) => [
        { employeeId: c.ada, baseSalary: "1000", advanceDeduction: "25" },
        { employeeId: c.ben, baseSalary: "800" },
      ],
      "advance",
    ],
  ])("refuses a correction that %s", (_label, items, message) =>
    withFactoryWorld(async (w) => {
      const c = await closedRun(w);
      const before = await c.vouchers();
      const res = await w.agent.patch(`/api/payroll/runs/${c.run.id}`).send({
        action: "correct-closed",
        notes: "Payslip checked",
        expectedRevision: 0,
        correctionItems: items(c),
      });
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.body.message).toContain(message);
      expect(await c.vouchers()).toBe(before);
    })
  );

  it.each<[string, (w: FactoryWorld, p: ErpPayroll, runId: number) => Promise<unknown>, string]>([
    [
      "lists a worker twice",
      (w, _p, run) =>
        w.q(
          `INSERT INTO erp_payroll_run_items (run_id, employee_id, employee_name, base_salary, deduction, payroll_deduction, net_pay)
           SELECT run_id, employee_id, employee_name, 0, 0, 0, 0 FROM erp_payroll_run_items WHERE run_id = $1 LIMIT 1`,
          [run]
        ),
      "payroll item evidence is incomplete",
    ],
    [
      "has two salary payments",
      (w, p, run) => p.insert("vouchers", salaryVoucher(w, run)),
      "Exactly one original posted USD payroll payment",
    ],
    [
      "no longer adds up to its payment",
      (w, _p, run) => w.q(`UPDATE erp_payroll_run_items SET net_pay = net_pay + 1 WHERE run_id = $1`, [run]),
      "Original payment and payroll rows do not balance",
    ],
    [
      "was moved to another expense group",
      async (w, p, run) => {
        await p.account("SAL_EXP_YARD", "Yard salaries", "Expense");
        await w.q(`UPDATE erp_payroll_run_items SET group_name = 'Yard' WHERE run_id = $1`, [run]);
      },
      "salary expense group does not match",
    ],
  ])("will not correct a run that %s", (_label, damage, message) =>
    withFactoryWorld(async (w) => {
      const c = await closedRun(w, (p, runId) => damage(w, p, runId));
      const before = await c.vouchers();
      const res = await c.correct([
        { employeeId: c.ada, baseSalary: "1010" },
        { employeeId: c.ben, baseSalary: "800" },
      ]);
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.body.message).toContain(message);
      expect(await c.vouchers()).toBe(before);
    })
  );

  it("refuses a run outside the closed period and a funding account that is not cash or bank", () =>
    withFactoryWorld(async (w) => {
      const c = await closedRun(w);
      const open = await c.p.run("2026-02-20", [{ employeeId: c.ada, base: "1000", net: "1000" }], "PAID");
      const body = { action: "correct-closed", notes: "x", expectedRevision: 0, correctionItems: [] };
      const late = await w.agent.patch(`/api/payroll/runs/${open.id}`).send(body);
      expect(late.body.message).toContain("paid payroll run in the closed period");
      const wrongAccount = await c.correct(
        [
          { employeeId: c.ada, baseSalary: "1000" },
          { employeeId: c.ben, baseSalary: "800" },
        ],
        { paymentAccountId: c.p.expense }
      );
      expect(wrongAccount.body.message).toContain("cash or bank ledger account");
    }));
});

describe("reviewing old advance deductions", () => {
  it("refuses a link or a missing amount that the payroll run does not prove", () =>
    withFactoryWorld(async (w) => {
      const p = await erpPayrollWorld(w);
      const [ada, ben] = [await p.employee("ADA"), await p.employee("BEN")];
      const advance = (employeeId: number) =>
        p.insert("salary_advances", {
          company_id: w.companyId,
          employee_id: employeeId,
          advance_date: "2026-01-02",
          amount: "500",
          remaining_balance: "450",
          fully_paid: false,
          is_opening_balance: true,
        });
      const [adaAdvance, benAdvance] = [await advance(ada), await advance(ben)];
      const deduction = await p.insert("salary_advance_deductions", {
        salary_advance_id: adaAdvance,
        payroll_month: "2026-02",
        deduction_amount: "50",
      });
      const run = await p.run(
        "2026-02-10",
        [
          { employeeId: ada, base: "1000", advance: "50", net: "950" },
          { employeeId: ben, base: "1000", advance: "50", net: "950" },
        ],
        "PAID"
      );
      const march = await p.run("2026-03-10", [{ employeeId: ada, base: "1000", advance: "50", net: "950" }], "PAID");
      const [adaItem, benItem] = run.itemIds.map((id) => defined(id, "run item"));
      const review = (decision: DeductionReviewDecision) =>
        db.transaction((tx) =>
          resolveDeductionReviewTx(tx, {
            companyId: w.companyId,
            actor: { userId: w.userId, username: w.username, role: "Admin" },
            reason: "Payslip evidence",
            decisions: [decision],
          })
        );
      const missing = (salaryAdvanceId: number, amount: string): DeductionReviewDecision => ({
        kind: "missing",
        runItemId: adaItem,
        salaryAdvanceId,
        amount,
      });
      const refusals: [DeductionReviewDecision, string][] = [
        [{ deductionId: deduction, kind: "payroll", runItemId: benItem }, "belongs to another employee"],
        [
          { deductionId: deduction, kind: "payroll", runItemId: march.itemIds[0] },
          "not in the deduction's payroll month",
        ],
        [missing(adaAdvance, "0"), "exact cents"],
        [missing(adaAdvance, "10.005"), "exact cents"],
        [missing(benAdvance, "10.00"), "an advance of the payroll item's employee"],
        [missing(adaAdvance, "10.00"), "unlinked deductions of that month first"],
      ];
      for (const [decision, message] of refusals) await expect(review(decision)).rejects.toThrow(message);
      expect(await w.q(`SELECT 1 FROM salary_advance_deduction_sources WHERE company_id = $1`, [w.companyId])).toEqual(
        []
      );
    }));
});

describe("payroll run screens", () => {
  it("lists each paid run with its salary vouchers, removed ones marked", () =>
    withFactoryWorld(async (w) => {
      let removed = 0;
      const c = await closedRun(w, async (p, runId) => {
        removed = await p.insert("vouchers", { ...salaryVoucher(w, runId), deleted_at: "2026-01-21" });
      });
      const res = await w.agent.get("/api/payroll/runs/diagnostic");
      expect(res.status, res.text).toBe(200);
      const [run] = Object.values<unknown>(res.body).find(Array.isArray) ?? [];
      expect(run).toMatchObject({ runId: c.run.id, status: "PAID", itemCount: 2, itemGroupNames: ["(none)"] });
      const { salVouchersActive: active, allVouchersIncDeleted: all } = run as {
        salVouchersActive: { id: number }[];
        allVouchersIncDeleted: { id: number; deleted: boolean }[];
      };
      expect(active).toHaveLength(1);
      expect(all).toHaveLength(2);
      expect(all.find((v) => v.id === removed)).toMatchObject({ deleted: true });
    }));

  it("refuses an unknown action and a withdrawal from an account that is not there", () =>
    withFactoryWorld(async (w) => {
      const p = await erpPayrollWorld(w);
      const ada = await p.employee("ADA");
      const run = await p.run("2026-02-10", [{ employeeId: ada, base: "10", net: "10" }]);
      const odd = await w.agent.patch(`/api/payroll/runs/${run.id}`).send({ action: "refund" });
      expect(odd.status).toBe(400);
      const withdraw = (paymentAccountId: number) =>
        w.agent.post("/api/payroll/bulk-withdraw-employees").send({
          withdrawals: [{ employeeId: ada, amount: "5" }],
          date: "2026-02-11",
          paymentAccountType: "cash",
          paymentAccountId,
        });
      const missing = await withdraw(2_147_483_000);
      expect([missing.status, missing.body.message]).toEqual([404, "Payment account not found"]);
      expect(await w.q(`SELECT id FROM vouchers WHERE company_id = $1`, [w.companyId])).toEqual([]);
    }));

  it("reports a bonus payment the database refused and posts nothing", () =>
    withFactoryWorld(async (w) => {
      const p = await erpPayrollWorld(w);
      const ada = await p.employee("ADA");
      const outage = vi.spyOn(storage, "getAllLedgerAccounts").mockRejectedValueOnce(new Error("no accounts"));
      const res = await w.agent.post("/api/payroll/bulk-bonus-employees").send({
        bonuses: [{ employeeId: ada, amount: "5" }],
        date: "2026-02-11",
      });
      outage.mockRestore();
      expect([res.status, res.body.message]).toEqual([500, "no accounts"]);
      expect(await w.q(`SELECT id FROM vouchers WHERE company_id = $1`, [w.companyId])).toEqual([]);
    }));
});
