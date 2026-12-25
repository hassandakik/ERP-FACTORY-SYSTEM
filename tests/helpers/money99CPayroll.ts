/** An ERP company with one employee list, a cash account and paid payroll runs, for the payroll correction suites. */
import { expect } from "vitest";
import { rowInserter } from "./insertRow";
import type { FactoryWorld } from "./rolledBackFactoryApp";

export interface RunItem {
  employeeId: number;
  base: string;
  advance?: string;
  deduction?: string;
  net: string;
}

export async function erpPayrollWorld(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  await w.q("UPDATE companies SET company_type = 'erp' WHERE id = $1", [w.companyId]);
  const account = (code: string, name: string, type: string) =>
    insert("ledger_accounts", {
      company_id: w.companyId,
      code,
      name,
      account_type: type,
      opening_balance: "0",
      opening_balance_side: "Dr",
      active: true,
    });
  const cash = await account(`${w.tag}CASH`, "Payroll cash", "Cash");
  const expense = await account("SALARY_EXPENSE", "Salary Expense", "Expense");
  const employee = (code: string) =>
    insert("employees", {
      company_id: w.companyId,
      code: `${w.tag}${code}`,
      first_name: "Test",
      last_name: code,
      join_date: "2026-01-01",
      monthly_salary: "1000",
      employee_type: "Worker",
    });
  /** A one-time deduction waiting for the next run (deductions name their worker by the employee's number). */
  const pendingDeduction = async (employeeId: number, amount: string) => {
    await insert("factory_workers", { id: employeeId, company_id: w.companyId, full_name: "Worker", active: true });
    return insert("factory_worker_deductions", {
      company_id: w.companyId,
      worker_id: employeeId,
      amount,
      deduction_date: "2026-01-15",
      applied: false,
    });
  };
  const run = async (date: string, items: RunItem[], status = "DRAFT") => {
    const id = await insert("erp_payroll_runs", {
      company_id: w.companyId,
      status,
      date,
      payment_account_id: status === "PAID" ? cash : null,
      created_at: date,
    });
    const itemIds: number[] = [];
    for (const item of items)
      itemIds.push(
        await insert("erp_payroll_run_items", {
          run_id: id,
          employee_id: item.employeeId,
          employee_name: `Employee ${item.employeeId}`,
          base_salary: item.base,
          deduction: item.advance ?? "0",
          payroll_deduction: item.deduction ?? "0",
          net_pay: item.net,
        })
      );
    return { id, itemIds };
  };
  const pay = async (runId: number) => {
    const res = await w.agent.patch(`/api/payroll/runs/${runId}`).send({ action: "pay", paymentAccountId: cash });
    expect(res.status, res.text).toBe(200);
  };
  const lockThrough = (through: string) =>
    w.q(
      `INSERT INTO erp_management_period_events (company_id, revision, locked_through, baseline, snapshot_hash, actor_id, reason)
       VALUES ($1, 1, $2, '{"netPosition":0,"forUs":{"total":0,"accounts":[]},"onUs":{"total":0,"accounts":[]}}', $3, $4, 'test lock')`,
      [w.companyId, through, "a".repeat(64), w.userId]
    );
  return { insert, account, cash, expense, employee, pendingDeduction, run, pay, lockThrough };
}

export type ErpPayroll = Awaited<ReturnType<typeof erpPayrollWorld>>;

/** A run of January paid through the app, with 40 of the first worker's pay withheld as a one-time deduction. */
export async function closedRun(
  w: FactoryWorld,
  beforeClosing: (p: ErpPayroll, runId: number) => Promise<unknown> = async () => 0
) {
  const p = await erpPayrollWorld(w);
  const ada = await p.employee("ADA");
  const ben = await p.employee("BEN");
  const deduction = await p.pendingDeduction(ada, "40");
  const run = await p.run("2026-01-20", [
    { employeeId: ada, base: "1000", deduction: "40", net: "960" },
    { employeeId: ben, base: "800", net: "800" },
  ]);
  await p.pay(run.id);
  await beforeClosing(p, run.id);
  await p.lockThrough("2026-01-31");
  const correct = (items: Record<string, unknown>[], body: Record<string, unknown> = {}) =>
    w.agent.patch(`/api/payroll/runs/${run.id}`).send({
      action: "correct-closed",
      notes: "Payslip checked",
      expectedRevision: 0,
      correctionItems: items,
      ...body,
    });
  const revisions = () =>
    w.q(`SELECT id FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL`, [w.companyId]).then((r) => r.length);
  return { p, ada, ben, run, deduction, correct, vouchers: revisions };
}

/** An older salary payment that names the run only in its number. */
export const salaryVoucher = (w: FactoryWorld, runId: number) => ({
  company_id: w.companyId,
  voucher_number: `SAL-${runId}-OLD`,
  voucher_type: "Payment",
  voucher_date: "2026-01-20",
  total_amount: "1",
});
