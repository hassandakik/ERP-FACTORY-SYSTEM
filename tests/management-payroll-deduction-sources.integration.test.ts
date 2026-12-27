/**
 * Real PostgreSQL behaviour of the permanent payroll-run/advance-deduction
 * linkage, reviewed allocation and dated advance-deduction corrections under
 * an ERP management lock. Everything runs inside one rolled-back transaction.
 */
import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "../server/db";
import { ledger } from "./helpers/dispatchFlowFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { correctClosedPayrollTx } from "../server/services/payroll/closedPayrollCorrection";
import { reassignAdvanceDeductionTx } from "../server/services/payroll/closedAdvanceDeductionCorrection";
import { runAdvanceDeductionsTx } from "../server/services/payroll/advanceDeductionSources";
import { readDeductionReviewQueue, resolveDeductionReviewTx } from "../server/services/payroll/advanceDeductionReview";
import { readErpWorkerAdvanceBalance } from "../server/services/accounting/balances/readErpWorkerAdvanceBalance";
import { loadSalaryAdvanceNetPositionAdjustments } from "../server/helpers/salaryAdvanceNetPosition";
import { postErpVoucherTx } from "../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { readErpNetPositionReconciliation } from "../server/services/stats/erpNetPositionReconciliation";

const HASH = "a".repeat(64);
async function lockManagement(w: FactoryWorld, through: string) {
  const [last] = await w.q<{ revision: number }>(
    "SELECT COALESCE(max(revision),0)::int AS revision FROM erp_management_period_events WHERE company_id=$1",
    [w.companyId]
  );
  await w.q(
    `INSERT INTO erp_management_period_events(company_id,revision,locked_through,baseline,snapshot_hash,actor_id,reason)
     VALUES($1,$2,$3,'{"netPosition":0,"forUs":{"total":0,"accounts":[]},"onUs":{"total":0,"accounts":[]}}',$4,$5,'test lock')`,
    [w.companyId, last.revision + 1, through, HASH, w.userId]
  );
}
const actorOf = (w: FactoryWorld, role = "Admin") => ({ userId: w.userId, username: w.username, role });

async function payrollWorld(w: FactoryWorld) {
  await w.q("UPDATE companies SET company_type='erp' WHERE id=$1", [w.companyId]);
  const cash = await ledger(w, "PCASH", "Cash");
  const expense = await w.one(
    "INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,opening_balance_side,active) VALUES($1,'SALARY_EXPENSE','Salary Expense','Expense',0,'Dr',true) RETURNING id",
    [w.companyId]
  );
  const employee = async (code: string) =>
    w.one(
      "INSERT INTO employees(company_id,code,first_name,last_name,join_date,monthly_salary,employee_type) VALUES($1,$2,'Test',$3,'2026-01-01',1000,'Worker') RETURNING id",
      [w.companyId, w.tag + code, code]
    );
  const advance = async (employeeId: number, amount: number, date = "2026-01-02") =>
    w.one(
      "INSERT INTO salary_advances(company_id,employee_id,advance_date,amount,remaining_balance,fully_paid,is_opening_balance) VALUES($1,$2,$3,$4,$4,false,true) RETURNING id",
      [w.companyId, employeeId, date, amount]
    );
  const draftRun = async (date: string, items: { employeeId: number; base: number; deduction: number }[]) => {
    const run = await w.one(
      "INSERT INTO erp_payroll_runs(company_id,status,date,created_at) VALUES($1,'DRAFT',$2,$2) RETURNING id",
      [w.companyId, date]
    );
    for (const i of items) {
      await w.q(
        "INSERT INTO erp_payroll_run_items(run_id,employee_id,employee_name,base_salary,deduction,payroll_deduction,net_pay) VALUES($1,$2,$3,$4,$5,0,$6)",
        [run, i.employeeId, "Emp " + i.employeeId, i.base, i.deduction, i.base - i.deduction]
      );
    }
    return run;
  };
  const pay = async (run: number) => {
    const res = await w.agent.patch("/api/payroll/runs/" + run).send({ action: "pay", paymentAccountId: cash });
    expect(res.status, res.text).toBe(200);
  };
  return { cash, expense, employee, advance, draftRun, pay };
}

describe("payroll advance deduction sources", () => {
  it("links each paid deduction to its run and undoes only that run's own deductions", async () => {
    await withFactoryWorld(async (w) => {
      const p = await payrollWorld(w);
      const emp = await p.employee("A");
      const adv = await p.advance(emp, 500);
      // A manual repayment of the same month must survive the run undo.
      const manual = await w.agent
        .post(`/api/salary-advances/${adv}/deduction`)
        .send({ payrollMonth: "2026-03", deductionAmount: "40" });
      expect(manual.status, manual.text).toBe(200);
      const run1 = await p.draftRun("2026-03-10", [{ employeeId: emp, base: 1000, deduction: 100 }]);
      const run2 = await p.draftRun("2026-03-25", [{ employeeId: emp, base: 1000, deduction: 60 }]);
      await p.pay(run1);
      await p.pay(run2);
      const sources = await w.q(
        "SELECT s.source_kind,s.payroll_run_id,d.deduction_amount::text AS amount FROM salary_advance_deduction_sources s JOIN salary_advance_deductions d ON d.id=s.deduction_id WHERE s.company_id=$1 ORDER BY d.id",
        [w.companyId]
      );
      expect(sources).toEqual([
        { source_kind: "manual", payroll_run_id: null, amount: "40.00" },
        { source_kind: "payroll", payroll_run_id: run1, amount: "100.00" },
        { source_kind: "payroll", payroll_run_id: run2, amount: "60.00" },
      ]);
      expect((await w.q("SELECT remaining_balance::text AS r FROM salary_advances WHERE id=$1", [adv]))[0].r).toBe(
        "300.00"
      );
      const undo = await w.agent.post(`/api/payroll/runs/${run1}/undo`).send({});
      expect([200, 404]).toContain(undo.status);
      if (undo.status === 404) {
        // Older route shape: undo is a PATCH action.
        const alt = await w.agent.patch(`/api/payroll/runs/${run1}`).send({ action: "undo" });
        expect(alt.status, alt.text).toBe(200);
      }
      const left = await w.q(
        "SELECT d.deduction_amount::text AS amount FROM salary_advance_deductions d WHERE d.salary_advance_id=$1 ORDER BY d.id",
        [adv]
      );
      expect(left).toEqual([{ amount: "40.00" }, { amount: "60.00" }]);
      expect((await w.q("SELECT remaining_balance::text AS r FROM salary_advances WHERE id=$1", [adv]))[0].r).toBe(
        "400.00"
      );
      // Paying it again links a fresh set and never re-applies the old rows.
      await p.pay(run1);
      expect((await w.q("SELECT remaining_balance::text AS r FROM salary_advances WHERE id=$1", [adv]))[0].r).toBe(
        "300.00"
      );
      const recon = await w.agent.post("/api/salary-advances/reconcile").send({});
      expect(recon.status, recon.text).toBe(200);
      // Reconcile must not deduct paid payroll totals a second time.
      expect((await w.q("SELECT remaining_balance::text AS r FROM salary_advances WHERE id=$1", [adv]))[0].r).toBe(
        "300.00"
      );
    });
  }, 90000);

  it("requires a reviewed source for ambiguous legacy rows and records missing deductions as dated evidence", async () => {
    await withFactoryWorld(async (w) => {
      const p = await payrollWorld(w);
      const emp = await p.employee("L");
      const adv = await p.advance(emp, 500);
      const runA = await w.one(
        "INSERT INTO erp_payroll_runs(company_id,status,date,created_at,payment_account_id,paid_at) VALUES($1,'PAID','2026-02-10','2026-02-10',$2,'2026-02-10') RETURNING id",
        [w.companyId, p.cash]
      );
      const runB = await w.one(
        "INSERT INTO erp_payroll_runs(company_id,status,date,created_at,payment_account_id,paid_at) VALUES($1,'PAID','2026-02-25','2026-02-25',$2,'2026-02-25') RETURNING id",
        [w.companyId, p.cash]
      );
      const itemA = await w.one(
        "INSERT INTO erp_payroll_run_items(run_id,employee_id,employee_name,base_salary,deduction,payroll_deduction,net_pay) VALUES($1,$2,'L',1000,50,0,950) RETURNING id",
        [runA, emp]
      );
      const itemB = await w.one(
        "INSERT INTO erp_payroll_run_items(run_id,employee_id,employee_name,base_salary,deduction,payroll_deduction,net_pay) VALUES($1,$2,'L',1000,70,0,930) RETURNING id",
        [runB, emp]
      );
      // Legacy: month-only rows, two runs in the month -> ambiguous.
      const d1 = await w.one(
        "INSERT INTO salary_advance_deductions(salary_advance_id,payroll_month,deduction_amount,created_at) VALUES($1,'2026-02',50,'2026-02-10') RETURNING id",
        [adv]
      );
      await w.q("UPDATE salary_advances SET remaining_balance=450 WHERE id=$1", [adv]);
      await expect(db.transaction((tx) => runAdvanceDeductionsTx(tx, w.companyId, runA))).rejects.toMatchObject({
        code: "ADVANCE_DEDUCTION_REVIEW_REQUIRED",
      });
      const queue = await readDeductionReviewQueue(db, w.companyId);
      expect(queue.unlinked.map((u) => u.deductionId)).toEqual([d1]);
      expect(queue.unlinked[0].candidates.map((c) => c.runItemId)).toEqual([itemA, itemB]);
      // Unauthorized reviewers are refused and nothing is recorded.
      await expect(
        db.transaction((tx) =>
          resolveDeductionReviewTx(tx, {
            companyId: w.companyId,
            actor: actorOf(w, "Accountant"),
            reason: "x",
            decisions: [{ deductionId: d1, kind: "payroll", runItemId: itemA }],
          })
        )
      ).rejects.toMatchObject({ statusCode: 403 });
      // A link larger than the item's withheld amount is refused by the database.
      await expect(
        db.transaction((tx) =>
          resolveDeductionReviewTx(tx, {
            companyId: w.companyId,
            actor: actorOf(w),
            reason: "wrong",
            decisions: [
              { deductionId: d1, kind: "payroll", runItemId: itemB },
              { kind: "missing", runItemId: itemB, salaryAdvanceId: adv, amount: "70.00" },
            ],
          })
        )
      ).rejects.toThrow();
      await db.transaction((tx) =>
        resolveDeductionReviewTx(tx, {
          companyId: w.companyId,
          actor: actorOf(w),
          reason: "Payslip evidence",
          decisions: [{ deductionId: d1, kind: "payroll", runItemId: itemA }],
        })
      );
      await lockManagement(w, "2026-02-28");
      // Run B withheld 70 but nothing was recorded: record it now, dated today.
      await db.transaction((tx) =>
        resolveDeductionReviewTx(tx, {
          companyId: w.companyId,
          actor: actorOf(w),
          reason: "Payslip shows 70 withheld",
          decisions: [{ kind: "missing", runItemId: itemB, salaryAdvanceId: adv, amount: "70.00" }],
        })
      );
      const today = await companyBusinessDate(w.companyId);
      const missingRow = await w.q(
        "SELECT created_at::date::text AS d FROM salary_advance_deductions WHERE salary_advance_id=$1 AND id<>$2",
        [adv, d1]
      );
      expect(missingRow).toEqual([{ d: today }]);
      expect(await readErpWorkerAdvanceBalance(w.companyId, "2026-02-28")).toBe(450);
      expect(await readErpWorkerAdvanceBalance(w.companyId, today)).toBe(380);
      expect((await readDeductionReviewQueue(db, w.companyId)).shortfalls).toEqual([]);
      // The reconciliation explains the Worker Advances movement once, dated like the line itself.
      const recon = (asOf: string) => readErpNetPositionReconciliation(w.companyId, asOf, true, false, []);
      expect((await recon("2026-02-28")).advanceDeductionEffect).toBe(-50);
      expect((await recon(today)).advanceDeductionEffect).toBe(-120);
      // Evidence is append-only.
      await expect(
        db.transaction((tx) =>
          tx.execute(sql`UPDATE salary_advance_deduction_sources SET evidence='x' WHERE deduction_id=${d1}`)
        )
      ).rejects.toThrow();
      await expect(
        db.transaction((tx) => tx.execute(sql`DELETE FROM salary_advance_deduction_sources WHERE deduction_id=${d1}`))
      ).rejects.toThrow();
      // The locked legacy row cannot be removed or changed.
      await expect(
        db.transaction((tx) => tx.execute(sql`DELETE FROM salary_advance_deductions WHERE id=${d1}`))
      ).rejects.toThrow();
    });
  }, 90000);

  it("corrects historical advance deductions with dated linked rows, refunds and net-zero reallocations", async () => {
    await withFactoryWorld(async (w) => {
      const p = await payrollWorld(w);
      const emp = await p.employee("C");
      const other = await p.employee("D");
      const adv1 = await p.advance(emp, 300);
      const adv2 = await p.advance(emp, 200, "2026-01-05");
      const otherAdv = await p.advance(other, 100);
      const run = await p.draftRun("2026-01-20", [
        { employeeId: emp, base: 1000, deduction: 300 },
        { employeeId: other, base: 800, deduction: 0 },
      ]);
      await p.pay(run);
      // FIFO took the whole first advance: it is fully repaid.
      expect(
        await w.q(
          "SELECT id,remaining_balance::text AS r,fully_paid FROM salary_advances WHERE id=ANY($1) ORDER BY id",
          [[adv1, adv2]]
        )
      ).toEqual([
        { id: adv1, r: "0.00", fully_paid: true },
        { id: adv2, r: "200.00", fully_paid: false },
      ]);
      await lockManagement(w, "2026-01-31");
      const original = () =>
        Promise.all([
          w.q("SELECT * FROM erp_payroll_run_items WHERE run_id=$1 ORDER BY id", [run]),
          w.q("SELECT * FROM salary_advance_deductions WHERE created_at<'2026-02-01' ORDER BY id"),
          w.q(
            "SELECT e.* FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id WHERE v.company_id=$1 AND v.voucher_number LIKE $2 ORDER BY e.id",
            [w.companyId, "SAL-" + run + "-%"]
          ),
        ]);
      const before = await original();
      const lockedBalance = await readErpWorkerAdvanceBalance(w.companyId, "2026-01-31");
      const items = (advance: string, allocations?: { salaryAdvanceId: number; amount: string }[]) => [
        {
          employeeId: emp,
          baseSalary: "1000",
          advanceDeduction: advance,
          ...(allocations ? { advanceAllocations: allocations } : {}),
        },
        { employeeId: other, baseSalary: "800" },
      ];
      const correct = (
        advance: string,
        expectedRevision: number,
        allocations?: { salaryAdvanceId: number; amount: string }[],
        role = "Admin"
      ) =>
        db.transaction((tx) =>
          correctClosedPayrollTx(tx, {
            companyId: w.companyId,
            runId: run,
            actor: actorOf(w, role),
            reason: "Payslip verified",
            expectedRevision,
            items: items(advance, allocations),
          })
        );
      await expect(correct("200", 0, undefined, "Accountant")).rejects.toMatchObject({ statusCode: 403 });
      // Refund 100: the employee is paid 100 more, the fully repaid advance reopens.
      const refund = (await correct("200", 0)) as Awaited<ReturnType<typeof correct>> & {
        voucherId: number | null;
        advanceDeductionEvidence: unknown[];
      };
      expect(refund).toMatchObject({ changed: true, delta: "100.00", settlement: "payment-account", revision: 1 });
      expect(refund.advanceDeductionEvidence).toEqual([expect.objectContaining({ before: "300.00", after: "200.00" })]);
      expect(await original()).toEqual(before);
      expect(
        (await w.q("SELECT remaining_balance::text AS r,fully_paid FROM salary_advances WHERE id=$1", [adv1]))[0]
      ).toEqual({ r: "100.00", fully_paid: false });
      const ledgerRows = await w.q(
        "SELECT e.ledger_account_id AS id,(e.debit_amount-e.credit_amount)::text AS net FROM voucher_entries e WHERE e.voucher_id=$1 ORDER BY e.id",
        [refund.voucherId]
      );
      expect(ledgerRows).toEqual(expect.arrayContaining([{ id: p.cash, net: "-100.00" }]));
      // The locked opening is unchanged; the current balance includes the refund.
      expect(await readErpWorkerAdvanceBalance(w.companyId, "2026-01-31")).toBe(lockedBalance);
      const today = await companyBusinessDate(w.companyId);
      expect(await readErpWorkerAdvanceBalance(w.companyId, today)).toBe(lockedBalance + 100);
      const memo = await loadSalaryAdvanceNetPositionAdjustments(w.companyId, "2026-01-31");
      expect(memo.reduce((s, a) => s + a.remainingBalance, 0)).toBe(lockedBalance);
      // Stale and duplicate submissions are refused.
      await expect(correct("150", 0)).rejects.toMatchObject({ code: "STALE_DOCUMENT" });
      // A 50 increase must say which advance it repays (two have open balance).
      await expect(correct("250", 1)).rejects.toMatchObject({ code: "MANAGEMENT_SOURCE_REVIEW_REQUIRED" });
      const increase = await correct("250", 1, [
        { salaryAdvanceId: adv1, amount: "200" },
        { salaryAdvanceId: adv2, amount: "50" },
      ]);
      expect(increase).toMatchObject({ delta: "-50.00", revision: 2 });
      // Over-repaying an advance is refused, nothing is written.
      await expect(
        correct("250", 2, [
          { salaryAdvanceId: adv1, amount: "301" },
          { salaryAdvanceId: adv2, amount: "-51" },
        ])
      ).rejects.toThrow();
      // Net-zero reallocation between the employee's advances: no voucher.
      const realloc = await correct("250", 2, [
        { salaryAdvanceId: adv1, amount: "250" },
        { salaryAdvanceId: adv2, amount: "0" },
      ]);
      expect(realloc).toMatchObject({
        changed: true,
        settlement: "net-zero",
        voucherId: null,
        delta: "0.00",
        revision: 3,
      });
      expect(
        await w.q("SELECT id,remaining_balance::text AS r FROM salary_advances WHERE id=ANY($1) ORDER BY id", [
          [adv1, adv2],
        ])
      ).toEqual([
        { id: adv1, r: "50.00" },
        { id: adv2, r: "200.00" },
      ]);
      expect(await original()).toEqual(before);
      // Every correction row is linked to run, item and revision, and immutable.
      const corrections = await w.q(
        "SELECT s.correction_revision,d.deduction_amount::text AS amount FROM salary_advance_deduction_sources s JOIN salary_advance_deductions d ON d.id=s.deduction_id WHERE s.payroll_run_id=$1 AND s.source_kind='correction' ORDER BY d.id",
        [run]
      );
      expect(corrections.map((c) => c.correction_revision)).toEqual([1, 2, 3, 3]);
      const rowId = (
        await w.q(
          "SELECT deduction_id FROM salary_advance_deduction_sources WHERE payroll_run_id=$1 AND source_kind='correction' LIMIT 1",
          [run]
        )
      )[0].deduction_id;
      await expect(
        db.transaction((tx) =>
          tx.execute(sql`UPDATE salary_advance_deductions SET deduction_amount=1 WHERE id=${rowId}`)
        )
      ).rejects.toThrow();
      await expect(
        db.transaction((tx) => tx.execute(sql`DELETE FROM salary_advance_deductions WHERE id=${rowId}`))
      ).rejects.toThrow();
      // A payroll deduction never moves to another employee; a manual one may.
      const payrollRow = (
        await w.q<{ deduction_id: number }>(
          "SELECT deduction_id FROM salary_advance_deduction_sources WHERE payroll_run_id=$1 AND source_kind='payroll' LIMIT 1",
          [run]
        )
      )[0].deduction_id;
      await expect(
        db.transaction((tx) =>
          reassignAdvanceDeductionTx(tx, {
            companyId: w.companyId,
            deductionId: payrollRow,
            targetAdvanceId: otherAdv,
            reason: "wrong",
            actor: actorOf(w),
          })
        )
      ).rejects.toMatchObject({ code: "MANAGEMENT_SOURCE_REVIEW_REQUIRED" });
      const manualRes = await w.agent
        .post(`/api/salary-advances/${adv2}/deduction`)
        .send({ payrollMonth: "2026-02", deductionAmount: "30" });
      expect(manualRes.status, manualRes.text).toBe(200);
      const manualRow = (
        await w.q(
          "SELECT deduction_id FROM salary_advance_deduction_sources WHERE source_kind='manual' AND company_id=$1",
          [w.companyId]
        )
      )[0].deduction_id;
      const totalBefore = await readErpWorkerAdvanceBalance(w.companyId, today);
      const moved = await w.agent
        .post(`/api/salary-advances/deductions/${manualRow}/reassign`)
        .send({ targetAdvanceId: otherAdv, reason: "Repayment was by employee D" });
      expect(moved.status, moved.text).toBe(200);
      expect(await readErpWorkerAdvanceBalance(w.companyId, today)).toBe(totalBefore);
      expect(
        await w.q("SELECT id,remaining_balance::text AS r FROM salary_advances WHERE id=ANY($1) ORDER BY id", [
          [adv2, otherAdv],
        ])
      ).toEqual([
        { id: adv2, r: "200.00" },
        { id: otherAdv, r: "70.00" },
      ]);
      const again = await w.agent
        .post(`/api/salary-advances/deductions/${manualRow}/reassign`)
        .send({ targetAdvanceId: adv1, reason: "duplicate" });
      expect(again.status).toBe(409);
      // Reconcile agrees with the recorded rows (no second deduction of payroll totals).
      const recon = await w.agent.post("/api/salary-advances/reconcile").send({});
      expect(recon.status, recon.text).toBe(200);
      expect(
        await w.q("SELECT id,remaining_balance::text AS r FROM salary_advances WHERE id=ANY($1) ORDER BY id", [
          [adv1, adv2, otherAdv],
        ])
      ).toEqual([
        { id: adv1, r: "50.00" },
        { id: adv2, r: "200.00" },
        { id: otherAdv, r: "70.00" },
      ]);
      // Undo of a locked run is refused; history is intact.
      const undo = await w.agent.post(`/api/payroll/runs/${run}/undo`).send({});
      expect(undo.status).not.toBe(200);
      expect(await original()).toEqual(before);
    });
  }, 120000);
});

describe("management lock coverage", () => {
  it("enforces the lock regardless of the writer's tenant scope and on newly covered tables", async () => {
    await withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='erp' WHERE id=$1", [w.companyId]);
      const emp = await w.one(
        "INSERT INTO employees(company_id,code,first_name,last_name,join_date,monthly_salary) VALUES($1,$2,'S','S','2026-01-01',1) RETURNING id",
        [w.companyId, w.tag + "S"]
      );
      const adv = await w.one(
        "INSERT INTO salary_advances(company_id,employee_id,advance_date,amount,remaining_balance,is_opening_balance) VALUES($1,$2,'2026-01-02',100,100,true) RETURNING id",
        [w.companyId, emp]
      );
      const worker = await w.one(
        "INSERT INTO factory_workers(company_id,full_name) VALUES($1,'Lock worker') RETURNING id",
        [w.companyId]
      );
      const fwd = await w.one(
        "INSERT INTO factory_worker_deductions(company_id,worker_id,amount,deduction_date,applied,reason) VALUES($1,$2,10,'2026-01-10',false,'tools') RETURNING id",
        [w.companyId, worker]
      );
      const other = await w.one(
        "INSERT INTO companies(code,name,company_type,base_currency) VALUES($1,$2,'erp','USD') RETURNING id",
        [w.tag + "OTHER", w.tag + "OTHER"]
      );
      await lockManagement(w, "2026-01-31");
      const asOtherCompany = async (statement: string, params: unknown[]) => {
        await w.q("SAVEPOINT scoped");
        try {
          await w.q("SET LOCAL ROLE erp_app");
          await w.q(
            "SELECT set_config('app.current_company_id',$1,true), set_config('app.authorized_company_ids','',true), set_config('app.company_scope_maintenance','off',true)",
            [String(other)]
          );
          await w.q(statement, params);
          await w.q("RELEASE SAVEPOINT scoped");
          return "written";
        } catch (error) {
          await w.q("ROLLBACK TO SAVEPOINT scoped");
          return String((error as Error).message);
        } finally {
          await w.q("RESET ROLE");
        }
      };
      // Scoped to another company, the deduction table has no row security of
      // its own; the lock must still be enforced for the advance's company.
      expect(
        await asOtherCompany(
          "INSERT INTO salary_advance_deductions(salary_advance_id,payroll_month,deduction_amount,created_at) VALUES($1,'2026-01',5,'2026-01-20')",
          [adv]
        )
      ).toMatch(/ACCOUNTING_PERIOD_CLOSED/);
      const guarded = async (statement: string, params: unknown[]) => {
        await w.q("SAVEPOINT g");
        try {
          await w.q(statement, params);
          await w.q("RELEASE SAVEPOINT g");
          return "written";
        } catch (error) {
          await w.q("ROLLBACK TO SAVEPOINT g");
          return String((error as Error).message);
        }
      };
      expect(
        await guarded(
          "INSERT INTO exchange_rates(company_id,from_currency,to_currency,rate,effective_date) VALUES($1,'ZMW','USD',0.04,'2026-01-15')",
          [w.companyId]
        )
      ).toMatch(/ACCOUNTING_PERIOD_CLOSED/);
      expect(
        await guarded(
          "INSERT INTO exchange_rates(company_id,from_currency,to_currency,rate,effective_date) VALUES(NULL,'ZMW','USD',0.04,'2026-01-15')",
          []
        )
      ).toMatch(/ACCOUNTING_PERIOD_CLOSED/);
      expect(
        await guarded(
          "INSERT INTO exchange_rates(company_id,from_currency,to_currency,rate,effective_date) VALUES($1,'ZMW','USD',0.04,'2026-02-15')",
          [w.companyId]
        )
      ).toBe("written");
      expect(await guarded("UPDATE factory_worker_deductions SET amount=20 WHERE id=$1", [fwd])).toMatch(
        /ACCOUNTING_PERIOD_CLOSED/
      );
      expect(await guarded("UPDATE factory_worker_deductions SET applied=true WHERE id=$1", [fwd])).toBe("written");
      expect(
        await guarded(
          "INSERT INTO employee_bonuses(company_id,employee_id,amount,bonus_date) VALUES($1,$2,5,'2026-01-20')",
          [w.companyId, emp]
        )
      ).toMatch(/ACCOUNTING_PERIOD_CLOSED/);
      expect(
        await guarded(
          "INSERT INTO fixed_assets(company_id,code,name,purchase_date,purchase_amount) VALUES($1,$2,'Truck','2026-01-20',1000)",
          [w.companyId, w.tag + "FA"]
        )
      ).toMatch(/ACCOUNTING_PERIOD_CLOSED/);
      // A fiscal reopen override does not bypass the management lock.
      await w.q("SELECT set_config('app.closed_period_override','on',true)");
      expect(
        await guarded(
          "INSERT INTO employee_bonuses(company_id,employee_id,amount,bonus_date) VALUES($1,$2,5,'2026-01-20')",
          [w.companyId, emp]
        )
      ).toMatch(/ACCOUNTING_PERIOD_CLOSED/);
      await w.q("SELECT set_config('app.closed_period_override','off',true)");
      // The lock history itself is append-only.
      expect(
        await guarded("UPDATE erp_management_period_events SET locked_through='2025-01-01' WHERE company_id=$1", [
          w.companyId,
        ])
      ).toMatch(/append-only/);
      expect(await guarded("DELETE FROM erp_management_period_events WHERE company_id=$1", [w.companyId])).toMatch(
        /append-only/
      );
      // An unrelated open-period voucher still posts normally.
      const cash = await ledger(w, "LCASH", "Cash");
      const exp = await ledger(w, "LEXP", "Expense");
      const today = await companyBusinessDate(w.companyId);
      await db.transaction((tx) =>
        postErpVoucherTx(tx, {
          companyId: w.companyId,
          voucherType: "Journal",
          voucherDate: today,
          currency: "USD",
          lines: [
            { ledgerAccountId: exp, debit: "5" },
            { ledgerAccountId: cash, credit: "5" },
          ],
          source: { type: "manual-journal", id: "lock-open-" + w.tag },
          actor: { userId: w.userId, username: w.username },
        })
      );
    });
  }, 90000);
});
