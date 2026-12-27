import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { toMoney } from "../../../lib/money";

interface LoadMonthlySalaryTotalsInput {
  companyId: number;
  monthEnd: string;
  monthStart: string;
}

export async function loadMonthlySalaryTotals({ companyId, monthEnd, monthStart }: LoadMonthlySalaryTotalsInput) {
  const [workerAgg, payrollAgg, employeeAgg] = await Promise.all([
    db.execute(sql`
          SELECT
            COALESCE(SUM(CAST(base_salary AS numeric)), 0) AS "totalWorkerBaseSalary",
            COALESCE(SUM(CAST(transport_allowance AS numeric)), 0) AS "totalWorkerTransport"
          FROM factory_workers
          WHERE company_id = ${companyId}
            AND active = true
            AND salary_type = 'Monthly'
        `),
    // Use overlap logic: any PAID payroll whose period overlaps the current month counts.
    db.execute(sql`
          SELECT COALESCE(SUM(net_salary), 0) AS "totalWorkerPaid"
          FROM factory_payrolls
          WHERE company_id = ${companyId}
            AND status = 'PAID'
            AND period_start <= ${monthEnd}::date
            AND period_end   >= ${monthStart}::date
        `),
    db.execute(sql`
          SELECT
            COALESCE(SUM(CAST(monthly_salary AS numeric)), 0) AS "totalEmployeeMonthlySalary",
            COALESCE(SUM(CAST(current_balance AS numeric)), 0) AS "totalEmployeeBalance"
          FROM employees
          WHERE company_id = ${companyId}
            AND employee_type = 'Employee'
            AND deleted_at IS NULL
        `),
  ]);

  const totalWorkerBaseSalary = toMoney(String(workerAgg.rows[0]?.totalWorkerBaseSalary ?? "0")).toNumber();
  const totalWorkerTransport = toMoney(String(workerAgg.rows[0]?.totalWorkerTransport ?? "0")).toNumber();
  const totalWorkerPaid = toMoney(String(payrollAgg.rows[0]?.totalWorkerPaid ?? "0")).toNumber();
  const totalEmployeeMonthlySalary = toMoney(String(employeeAgg.rows[0]?.totalEmployeeMonthlySalary ?? "0")).toNumber();
  const totalEmployeeBalance = toMoney(String(employeeAgg.rows[0]?.totalEmployeeBalance ?? "0")).toNumber();
  return {
    totalWorkerBaseSalary,
    totalWorkerTransport,
    totalWorkerPaid,
    totalEmployeeMonthlySalary,
    totalEmployeeBalance,
  };
}
