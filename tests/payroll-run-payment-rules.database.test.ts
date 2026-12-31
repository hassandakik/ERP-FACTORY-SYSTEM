import { previewDraftAdvances } from "../server/services/payroll/draftAdvanceReview";
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { payErpPayrollRun, updateErpPayrollRunDraft } from "../server/services/payroll/erpPayrollRunUpdate";
import { assertMonthlyPayrollSnapshotUnchangedTx } from "../server/services/payroll/monthlyPayrollPostingGuards";
import {
  calculateCompanyMonthlyPayroll,
  calculateMonthEndPayrollCandidates,
} from "../server/services/payroll/monthlySalaryCalculationService";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const PAY_DATE = "2026-10-31";

/** An ERP company that shows Kwacha at 20 per dollar, with one cash account. */
async function payrollWorld(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const { companyId } = w;
  await w.q("UPDATE companies SET display_currency = 'ZMW' WHERE id = $1", [companyId]);
  await insert("exchange_rates", {
    company_id: companyId,
    from_currency: "USD",
    to_currency: "ZMW",
    rate: 20,
    effective_date: "2026-10-01",
  });
  const cash = await insert("ledger_accounts", {
    company_id: companyId,
    code: `${w.tag}CASH`,
    name: "Cash",
    account_type: "Cash",
  });
  const employee = (name: string, over: object = {}) =>
    insert("employees", {
      company_id: companyId,
      code: `${w.tag}${name}`,
      first_name: name,
      last_name: "K",
      join_date: "2026-01-01",
      employee_type: "Employee",
      monthly_salary: 100,
      ...over,
    });
  const run = (over: object = {}) =>
    insert("erp_payroll_runs", {
      company_id: companyId,
      date: PAY_DATE,
      status: "DRAFT",
      created_at: `${PAY_DATE}T00:00:00Z`,
      ...over,
    });
  const item = (runId: number, employeeId: number, over: object = {}) =>
    insert("erp_payroll_run_items", {
      run_id: runId,
      employee_id: employeeId,
      employee_name: "Amal K",
      base_salary: 100,
      deduction: 0,
      payroll_deduction: 0,
      net_pay: 100,
      ...over,
    });
  const pay = (runId: number, over: object = {}) =>
    payErpPayrollRun({ companyId, runId, paymentAccountId: cash, actor: { userId: w.userId }, ...over });
  const entries = (voucherId: number) =>
    w.q<{ name: string; dr: string; cr: string }>(
      `SELECT l.name, e.debit_amount::text AS dr, e.credit_amount::text AS cr
         FROM voucher_entries e JOIN ledger_accounts l ON l.id = e.ledger_account_id
        WHERE e.voucher_id = $1 ORDER BY l.name`,
      [voucherId]
    );
  return { insert, companyId, cash, employee, run, item, pay, entries };
}

const inErpCompany = (work: (w: FactoryWorld, p: Awaited<ReturnType<typeof payrollWorld>>) => Promise<void>) => () =>
  withFactoryWorld(async (w) => work(w, await payrollWorld(w)), { companyType: "erp" });

describe("paying a payroll run", () => {
  it(
    "reviews a stale advance without posting and requires the reviewed amounts at payment",
    inErpCompany(async (w, p) => {
      const id = await p.employee("Amal");
      const run = await p.run();
      await p.item(run, id, { deduction: 20, net_pay: 80 });
      const preview = () => previewDraftAdvances(p.companyId, run);
      const first = await preview();
      expect(first.totalNet).toBe("100.00");
      await expect(p.pay(run)).rejects.toThrow("Outstanding salary advances changed");
      await p.insert("salary_advances", {
        company_id: p.companyId,
        employee_id: id,
        amount: 10,
        remaining_balance: 10,
        advance_date: PAY_DATE,
        fully_paid: false,
      });
      await expect(p.pay(run, { advanceReview: first.advanceReview })).rejects.toThrow("Payroll changed");
      const next = await preview();
      expect(next.totalNet).toBe("90.00");
      const paid = await p.pay(run, { advanceReview: next.advanceReview });
      expect(paid.updated.status).toBe("PAID");
      expect(await w.q("SELECT deduction, net_pay FROM erp_payroll_run_items WHERE run_id=$1", [run])).toEqual([
        { deduction: "10.00", net_pay: "90.00" },
      ]);
      await expect(p.pay(run, { advanceReview: next.advanceReview })).rejects.toThrow("Already paid");
    })
  );
  it(
    "posts one voucher by group and settles the advances and deductions it withheld",
    inErpCompany(async (w, p) => {
      const amal = await p.employee("Amal");
      const badr = await p.employee("Badr");
      const advance = (amount: number, date: string, balance = amount) =>
        p.insert("salary_advances", {
          company_id: p.companyId,
          employee_id: amal,
          amount,
          remaining_balance: balance,
          advance_date: date,
          fully_paid: false,
        });
      const spent = await advance(5, "2026-08-01", 0);
      const first = await advance(10, "2026-09-01");
      const second = await advance(30, "2026-09-02");
      // A Factory worker of the same company with the employee's number is someone else.
      await p.insert("factory_workers", { id: amal, company_id: p.companyId, full_name: "Someone else" });
      await p.insert("factory_worker_deductions", {
        company_id: p.companyId,
        worker_id: amal,
        amount: 3,
        deduction_date: "2026-10-01",
        applied: false,
      });
      const deduction = (amount: number) =>
        p.insert("factory_worker_deductions", {
          company_id: p.companyId,
          employee_id: amal,
          amount,
          deduction_date: "2026-10-05",
          applied: false,
        });
      const [damage, later] = [await deduction(5), await deduction(7)];
      const runId = await p.run();
      await p.item(runId, amal, { group_name: "Yard men", deduction: 25, payroll_deduction: 5, net_pay: 70 });
      await p.item(runId, badr, { employee_name: "Badr K" });

      const { voucher, updated } = await p.pay(runId);
      expect(updated).toMatchObject({ status: "PAID", paymentAccountId: p.cash });
      expect(voucher).toMatchObject({
        voucherNumber: `SAL-${runId}-1`,
        description: `Payroll run #${runId} — 2 workers`,
      });
      expect(await p.entries(voucher.id)).toEqual([
        { name: "Cash", dr: "0.00", cr: "170.00" },
        { name: "Salary Expense", dr: "100.00", cr: "0.00" },
        { name: "Salary Expense - Yard men", dr: "70.00", cr: "0.00" },
      ]);
      expect(
        await w.q("SELECT id, remaining_balance::text AS left, fully_paid AS done FROM salary_advances ORDER BY id")
      ).toEqual([
        { id: spent, left: "0.00", done: false },
        { id: first, left: "0.00", done: true },
        { id: second, left: "15.00", done: false },
      ]);
      expect(
        await w.q(
          "SELECT id, applied, erp_payroll_run_id AS run FROM factory_worker_deductions WHERE employee_id = $1 ORDER BY id",
          [amal]
        )
      ).toEqual([
        { id: damage, applied: true, run: runId },
        { id: later, applied: false, run: null },
      ]);
      await expect(p.pay(runId)).rejects.toMatchObject({ statusCode: 400, message: "Already paid" });
      await expect(updateErpPayrollRunDraft({ companyId: p.companyId, runId, notes: "x" })).rejects.toThrow(
        "Cannot edit a paid run"
      );
    })
  );

  it(
    "refuses a run it cannot pay and leaves it a draft",
    inErpCompany(async (w, p) => {
      const amal = await p.employee("Amal");
      const runId = await p.run();
      await expect(p.pay(runId, { paymentAccountId: null })).rejects.toThrow("Payment account required");
      await expect(p.pay(runId)).rejects.toThrow("Total net pay must be > 0");
      await expect(p.pay(runId + 1000)).rejects.toMatchObject({ statusCode: 404 });
      const other = await w.one("INSERT INTO companies (code, name) VALUES ($1::varchar, 'Other') RETURNING id", [
        `${w.tag}O`,
      ]);
      const foreign = await p.insert("ledger_accounts", {
        company_id: other,
        code: "F",
        name: "Foreign",
        account_type: "Cash",
      });
      await expect(p.pay(runId, { paymentAccountId: foreign })).rejects.toThrow("Payment account not found");

      const line = await p.item(runId, amal, { deduction: 20, net_pay: 80 });
      await expect(p.pay(runId)).rejects.toThrow(
        "Outstanding salary advances changed for Amal K. Refresh the payroll preview before paying."
      );
      await w.q("UPDATE erp_payroll_run_items SET deduction = 0, payroll_deduction = 20 WHERE id = $1", [line]);
      await expect(p.pay(runId)).rejects.toThrow(
        "Pending payroll deductions changed for Amal K. Refresh the payroll preview and try again."
      );
      expect(await w.q("SELECT status FROM erp_payroll_runs WHERE id = $1", [runId])).toEqual([{ status: "DRAFT" }]);
      expect(await w.q("SELECT id FROM vouchers WHERE company_id = $1", [p.companyId])).toEqual([]);
    })
  );

  it(
    "pays a Kwacha salary at its saved net and refuses a draft made at another rate",
    inErpCompany(async (w, p) => {
      const amal = await p.employee("Amal", { monthly_salary: 0, monthly_salary_zmw: 2000 });
      const badr = await p.employee("Badr");
      const runId = await p.run({ notes: "October" });
      const native = { native_salary_zmw: 2000, native_net_pay_zmw: 2000, salary_exchange_rate: 20 };
      const line = await p.item(runId, amal, { ...native, salary_exchange_rate: 19 });
      await p.item(runId, badr, { employee_name: "Badr K" });
      const stale =
        "Payroll draft's native salary rate differs from the approved rate. Regenerate the draft before payment.";
      await expect(p.pay(runId)).rejects.toThrow(stale);
      await w.q("UPDATE erp_payroll_run_items SET salary_exchange_rate = 20, native_net_pay_zmw = NULL WHERE id = $1", [
        line,
      ]);
      await expect(p.pay(runId)).rejects.toThrow(stale);
      await w.q("UPDATE erp_payroll_run_items SET native_net_pay_zmw = 2000 WHERE id = $1", [line]);
      await expect(p.pay(runId, { currency: "ZMW", exchangeRate: "19" })).rejects.toThrow(
        "The supplied USD/ZMW rate differs from the approved historical rate."
      );

      const { voucher } = await p.pay(runId, { currency: "ZMW", exchangeRate: "20" });
      expect(voucher).toMatchObject({ currency: "ZMW", description: "October" });
      const native_lines = await w.q(
        "SELECT transaction_debit_amount::numeric(12,2)::text AS dr, transaction_credit_amount::numeric(12,2)::text AS cr FROM voucher_entries WHERE voucher_id = $1 ORDER BY id",
        [voucher.id]
      );
      expect(native_lines).toEqual([
        { dr: "4000.00", cr: "0.00" },
        { dr: "0.00", cr: "4000.00" },
      ]);
    })
  );
});

describe("editing a draft payroll run", () => {
  it(
    "keeps the Kwacha salary with its rate and refuses stale or foreign rows",
    inErpCompany(async (w, p) => {
      const amal = await p.employee("Amal", { monthly_salary: 0, monthly_salary_zmw: 2000 });
      const runId = await p.run();
      const save = (over: object = {}, row: object = {}) =>
        updateErpPayrollRunDraft({
          companyId: p.companyId,
          runId,
          items: [
            { employeeId: amal, employeeName: "Amal K", baseSalary: "100", deduction: "10", netPay: "90", ...row },
          ],
          ...over,
        });
      expect(await save({ notes: "mine" })).toMatchObject({
        notes: "mine",
        date: PAY_DATE,
        items: [{ nativeSalaryZmw: "2000.00", nativeNetPayZmw: "1800.00", netPay: "90.00", groupName: null }],
      });
      await expect(save({}, { netPay: "91" })).rejects.toThrow(
        "Native salary or rate changed for Amal K. Refresh the payroll preview."
      );
      await expect(save({}, { baseSalary: "abc" })).rejects.toMatchObject({
        statusCode: 400,
        message: "Invalid payroll salary amounts",
      });
      await expect(save({}, { employeeId: amal + 1000 })).rejects.toThrow(
        "Payroll contains an employee outside the selected company."
      );
      await expect(save({ date: "2026-09-30" })).rejects.toThrow("Approved salary rate unavailable for payroll date.");
      await expect(save({ items: null, date: "2026-10-30" })).rejects.toThrow(
        "Regenerate native salary items when changing the payroll date."
      );
      const kept = await updateErpPayrollRunDraft({ companyId: p.companyId, runId });
      expect(kept).toMatchObject({ notes: "mine", date: PAY_DATE, items: [{ netPay: "90.00" }] });

      await w.q("UPDATE employees SET monthly_salary_zmw = NULL WHERE id = $1", [amal]);
      expect(await save({ date: "2026-10-30" })).toMatchObject({
        date: "2026-10-30",
        items: [{ nativeSalaryZmw: null }],
      });
    })
  );
});

describe("monthly salaries between calculation and posting", () => {
  const check = (calculation: Parameters<typeof assertMonthlyPayrollSnapshotUnchangedTx>[1]) =>
    db.transaction((tx) => assertMonthlyPayrollSnapshotUnchangedTx(tx, calculation));

  it(
    "stops when a salary, name, group, rate or the roster changed",
    inErpCompany(async (w, p) => {
      const amal = await p.employee("Amal");
      const nour = await p.employee("Nour", { monthly_salary: 0, monthly_salary_zmw: 2000 });
      const none = await p.employee("Nadia", { monthly_salary: 0 });
      const zero = await p.employee("Zed", { monthly_salary: 0, monthly_salary_zmw: 0 });
      const group = await p.insert("employee_groups", {
        company_id: p.companyId,
        name: "Yard",
        group_type: "Employee",
      });
      await p.insert("employee_group_members", { employee_group_id: group, employee_id: amal });
      const calculation = await calculateCompanyMonthlyPayroll(p.companyId, "2026-10");
      expect(calculation).toMatchObject({ calculatedEmployees: 2, skippedEmployees: 2, totalNetPay: "200.00" });
      expect(calculation.rows.map((row) => [row.employeeId, row.salaryCurrency, row.groupName])).toEqual([
        [amal, "USD", "Yard"],
        [nour, "ZMW", null],
      ]);
      await expect(check(calculation)).resolves.toBeUndefined();

      const changes: Array<[string, unknown[], string]> = [
        [
          "UPDATE employees SET monthly_salary = 101 WHERE id = $1",
          [amal],
          "Monthly salary changed for Amal K; no payroll was posted.",
        ],
        [
          "UPDATE employees SET monthly_salary_zmw = 2000 WHERE id = $1",
          [amal],
          "Monthly salary changed for Amal K; no payroll was posted.",
        ],
        [
          "UPDATE employees SET monthly_salary_zmw = 2001 WHERE id = $1",
          [nour],
          "Native salary changed for Nour K; no payroll was posted.",
        ],
        [
          "UPDATE employees SET monthly_salary_zmw = NULL WHERE id = $1",
          [nour],
          "Native salary changed for Nour K; no payroll was posted.",
        ],
        [
          "UPDATE employees SET monthly_salary = 5 WHERE id = $1",
          [none],
          "Salary was added or changed for skipped employee Nadia K; no payroll was posted.",
        ],
        [
          "UPDATE employees SET monthly_salary_zmw = 5 WHERE id = $1",
          [zero],
          "Salary was added or changed for skipped employee Zed K; no payroll was posted.",
        ],
        [
          "UPDATE employees SET join_date = '2026-01-02' WHERE id = $1",
          [amal],
          "Employee eligibility changed after payroll calculation; no payroll was posted.",
        ],
        [
          "UPDATE employees SET active = false WHERE id = $1",
          [none],
          "Eligible employee roster changed after payroll calculation; retry the next scheduler tick.",
        ],
        [
          "UPDATE employee_groups SET name = 'Office' WHERE id = $1",
          [group],
          "Employee group changed for Amal K; no payroll was posted.",
        ],
        [
          "DELETE FROM employee_group_members WHERE employee_id = $1",
          [amal],
          "Employee group changed for Amal K; no payroll was posted.",
        ],
        [
          "UPDATE exchange_rates SET rate = 21 WHERE company_id = $1",
          [p.companyId],
          "The approved USD/ZMW rate changed after payroll calculation; no payroll was posted.",
        ],
        [
          "DELETE FROM exchange_rates WHERE company_id = $1",
          [p.companyId],
          "The approved USD/ZMW rate changed after payroll calculation; no payroll was posted.",
        ],
        [
          "UPDATE companies SET company_type = 'retail' WHERE id = $1",
          [p.companyId],
          "Automatic monthly payroll only supports active ERP companies.",
        ],
      ];
      for (const [sql, params, message] of changes) {
        await w.q("SAVEPOINT change");
        await w.q(sql, params);
        await expect(check(calculation), sql).rejects.toThrow(message);
        await w.q("ROLLBACK TO SAVEPOINT change");
      }
      await expect(check(calculation)).resolves.toBeUndefined();
    })
  );

  it(
    "holds a Kwacha salary without an approved rate and skips a company that fails",
    inErpCompany(async (w, p) => {
      const empty = await calculateCompanyMonthlyPayroll(p.companyId, "2026-10");
      expect(empty).toMatchObject({ totalEmployees: 0, rows: [], totalNetPay: "0.00" });
      await p.employee("Nour", { monthly_salary: 0, monthly_salary_zmw: 2000 });
      const reasons = async () =>
        (await calculateCompanyMonthlyPayroll(p.companyId, "2026-10")).held.map((held) => held.reason);
      await w.q("UPDATE companies SET display_currency = 'USD' WHERE id = $1", [p.companyId]);
      expect(await reasons()).toEqual(["APPROVED_ZMW_RATE_UNAVAILABLE"]);
      await w.q("DELETE FROM exchange_rates WHERE company_id = $1", [p.companyId]);
      expect(await reasons()).toEqual(["APPROVED_ZMW_RATE_UNAVAILABLE"]);

      const result = await calculateMonthEndPayrollCandidates([
        { companyId: p.companyId, payrollMonth: "2026-13" },
        { companyId: p.companyId, payrollMonth: "2026-10" },
      ]);
      expect(result.failedCompanyIds).toEqual([p.companyId]);
      expect(result.calculations).toHaveLength(1);
    })
  );
});
