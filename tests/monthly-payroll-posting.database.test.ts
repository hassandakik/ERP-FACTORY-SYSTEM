import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { calculateCompanyMonthlyPayroll } from "../server/services/payroll/monthlySalaryCalculationService";
import { postCompanyMonthlyPayroll } from "../server/services/payroll/monthlyPayrollPostingService";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const PREFIX = "autopayrollpost";
let ctx: TestContext;
let employeeId: number;
let factoryCompanyId: number;

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  const result = await pool.query<{ id: number }>(
    `INSERT INTO employees
       (company_id, code, first_name, last_name, join_date, employee_type, monthly_salary, active, current_balance, total_deposits, total_withdrawals)
     VALUES ($1, $2, 'Monthly', 'Employee', '2025-01-01', 'Employee', '1250.00', true, '0', '0', '0')
     RETURNING id`,
    [ctx.companyId, `${PREFIX.toUpperCase()}-E1`]
  );
  employeeId = result.rows[0].id;
  const factory = await pool.query<{ id: number }>(
    `INSERT INTO companies (code, name, company_type, active, base_currency)
     VALUES ($1, $2, 'factory', true, 'USD') RETURNING id`,
    [`${PREFIX.toUpperCase()}-FACTORY`, `${PREFIX}_FactoryScope`]
  );
  factoryCompanyId = factory.rows[0].id;
}, 120_000);

afterAll(async () => {
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60_000);

describe("automatic monthly payroll journal posting", () => {
  it("refuses non-ERP companies even when they contain Employee-type records", async () => {
    await expect(calculateCompanyMonthlyPayroll(factoryCompanyId, "2026-11")).rejects.toThrow(
      "Automatic monthly payroll only supports active ERP companies."
    );
  });

  it("debits salary expense, credits the employee balance, and replays without a second credit", async () => {
    const calculation = await calculateCompanyMonthlyPayroll(ctx.companyId, "2026-11");
    expect(calculation.held).toEqual([]);
    expect(calculation.rows).toHaveLength(1);
    expect(calculation.rows[0]).toMatchObject({ employeeId, baseSalary: "1250.00" });

    const posted = await postCompanyMonthlyPayroll(calculation);
    expect(posted.status).toBe("posted");
    expect(posted.employeeCount).toBe(1);
    expect(posted.totalSalary).toBe("1250.00");
    expect(posted.voucherId).toBeTruthy();

    const voucher = await pool.query<{ voucher_type: string; voucher_date: string; total_amount: string }>(
      `SELECT voucher_type, voucher_date::text AS voucher_date, total_amount::text AS total_amount
         FROM vouchers WHERE id = $1 AND company_id = $2`,
      [posted.voucherId, ctx.companyId]
    );
    expect(voucher.rows[0]).toEqual({
      voucher_type: "Journal",
      voucher_date: "2026-11-30",
      total_amount: "1250.00",
    });

    const entries = await pool.query<{
      ledger_account_id: number | null;
      employee_id: number | null;
      bank_account_id: number | null;
      debit_amount: string;
      credit_amount: string;
    }>(
      `SELECT ledger_account_id, employee_id, bank_account_id, debit_amount::text, credit_amount::text
         FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`,
      [posted.voucherId]
    );
    expect(entries.rows).toHaveLength(2);
    expect(entries.rows[0]).toMatchObject({
      ledger_account_id: expect.any(Number),
      employee_id: null,
      bank_account_id: null,
      debit_amount: "1250.00",
      credit_amount: "0.00",
    });
    expect(entries.rows[1]).toMatchObject({
      ledger_account_id: null,
      employee_id: employeeId,
      bank_account_id: null,
      debit_amount: "0.00",
      credit_amount: "1250.00",
    });

    const employee = await pool.query<{ current_balance: string; total_deposits: string }>(
      `SELECT current_balance::text, total_deposits::text FROM employees WHERE id = $1 AND company_id = $2`,
      [employeeId, ctx.companyId]
    );
    expect(employee.rows[0]).toEqual({ current_balance: "1250.00", total_deposits: "1250.00" });

    const replay = await postCompanyMonthlyPayroll(calculation);
    expect(replay.status).toBe("already-posted");
    expect(replay.voucherId).toBe(posted.voucherId);

    const counts = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM accounting_posting_requests
        WHERE company_id = $1 AND source_type = 'automatic-monthly-payroll' AND source_id = '2026-11'`,
      [ctx.companyId]
    );
    expect(counts.rows[0].count).toBe("1");

    const afterReplay = await pool.query<{ current_balance: string; total_deposits: string }>(
      `SELECT current_balance::text, total_deposits::text FROM employees WHERE id = $1 AND company_id = $2`,
      [employeeId, ctx.companyId]
    );
    expect(afterReplay.rows[0]).toEqual({ current_balance: "1250.00", total_deposits: "1250.00" });
  });

  it("aborts if a skipped employee receives a salary after the calculation snapshot", async () => {
    const unpaidEmployee = await pool.query<{ id: number }>(
      `INSERT INTO employees
         (company_id, code, first_name, last_name, join_date, employee_type, monthly_salary, active, current_balance, total_deposits, total_withdrawals)
       VALUES ($1, $2, 'Changed', 'Salary', '2025-01-01', 'Employee', '0', true, '0', '0', '0')
       RETURNING id`,
      [ctx.companyId, `${PREFIX.toUpperCase()}-E3`]
    );
    try {
      const calculation = await calculateCompanyMonthlyPayroll(ctx.companyId, "2026-09");
      expect(calculation.skipped).toMatchObject([{ employeeId: unpaidEmployee.rows[0].id, reason: "NO_SALARY_CONFIGURED" }]);
      await pool.query(
        "UPDATE employees SET monthly_salary = '500.00' WHERE id = $1 AND company_id = $2",
        [unpaidEmployee.rows[0].id, ctx.companyId]
      );

      const result = await postCompanyMonthlyPayroll(calculation);
      expect(result.status).toBe("failed");
      expect(result.error).toContain("Salary was added or changed for skipped employee");

      const postingRequests = await pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM accounting_posting_requests
          WHERE company_id = $1 AND source_type = 'automatic-monthly-payroll' AND source_id = '2026-09'`,
        [ctx.companyId]
      );
      expect(postingRequests.rows[0].count).toBe("0");
    } finally {
      await pool.query("DELETE FROM employees WHERE id = $1 AND company_id = $2", [unpaidEmployee.rows[0].id, ctx.companyId]);
    }
  });

  it("posts salaried employees while skipping an employee with no salary and leaving their balance untouched", async () => {
    const unpaidEmployee = await pool.query<{ id: number }>(
      `INSERT INTO employees
         (company_id, code, first_name, last_name, join_date, employee_type, monthly_salary, active, current_balance, total_deposits, total_withdrawals)
       VALUES ($1, $2, 'No', 'Salary', '2025-01-01', 'Employee', '0', true, '0', '0', '0')
       RETURNING id`,
      [ctx.companyId, `${PREFIX.toUpperCase()}-E2`]
    );
    try {
      const calculation = await calculateCompanyMonthlyPayroll(ctx.companyId, "2026-10");
      expect(calculation.held).toEqual([]);
      expect(calculation.rows).toHaveLength(1);
      expect(calculation.skipped).toMatchObject([{ employeeId: unpaidEmployee.rows[0].id, reason: "NO_SALARY_CONFIGURED" }]);

      const result = await postCompanyMonthlyPayroll(calculation);
      expect(result.status).toBe("posted");
      expect(result.employeeCount).toBe(1);
      expect(result.skippedEmployeeCount).toBe(1);
      expect(result.totalSalary).toBe("1250.00");

      const voucherEntries = await pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM voucher_entries
          WHERE voucher_id = $1 AND employee_id = $2`,
        [result.voucherId, unpaidEmployee.rows[0].id]
      );
      expect(voucherEntries.rows[0].count).toBe("0");

      const unpaidBalance = await pool.query<{ current_balance: string; total_deposits: string }>(
        `SELECT current_balance::text, total_deposits::text FROM employees WHERE id = $1 AND company_id = $2`,
        [unpaidEmployee.rows[0].id, ctx.companyId]
      );
      expect(unpaidBalance.rows[0]).toEqual({ current_balance: "0.00", total_deposits: "0.00" });

      const postingRequests = await pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM accounting_posting_requests
          WHERE company_id = $1 AND source_type = 'automatic-monthly-payroll' AND source_id = '2026-10'`,
        [ctx.companyId]
      );
      expect(postingRequests.rows[0].count).toBe("1");
    } finally {
      await pool.query("DELETE FROM employees WHERE id = $1 AND company_id = $2", [unpaidEmployee.rows[0].id, ctx.companyId]);
    }
  });
});
