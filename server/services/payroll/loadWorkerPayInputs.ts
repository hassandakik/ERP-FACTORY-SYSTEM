import { pool } from "../../db";
import type { PayrollAttendanceInput, PayrollWorkerInput } from "../../routes/payroll/core/workerPayAmounts";

interface WorkerDueInputs extends PayrollWorkerInput {
  id: number;
  periodStart: string;
  lastPaidThrough: string | null;
  advanceBalance: string;
  pendingDeductions: string;
  attendance: Array<PayrollAttendanceInput & { count: number }>;
}

/** One row per selected worker. Without a fixed start, each worker uses their unpaid period. */
export async function loadWorkerPayInputs(companyId: number, end: string, start?: string, workerIds?: number[]) {
  const result = await pool.query<WorkerDueInputs>(
    `
    WITH workers AS (
      SELECT id, base_salary, transport_allowance, salary_type, pay_frequency, weekly_salary, bi_weekly_salary
      FROM factory_workers WHERE company_id = $1 AND CASE WHEN $4::int[] IS NULL THEN active ELSE id = ANY($4::int[]) END
    ), paid AS (
      SELECT p.worker_id, MAX(p.period_end) AS paid_through
      FROM factory_payrolls p JOIN workers w ON p.worker_id = w.id
      WHERE $3::date IS NULL AND p.company_id = $1 AND p.status = 'PAID' GROUP BY p.worker_id
    ), periods AS (
      SELECT w.*, p.paid_through, COALESCE($3::date, p.paid_through + 1, date_trunc('month', $2::date)::date) AS period_start
      FROM workers w LEFT JOIN paid p ON p.worker_id = w.id
    ), advances AS (
      SELECT a.worker_id, SUM(NULLIF(a.remaining_balance, 'NaN'::numeric)) AS balance
      FROM factory_worker_advances a JOIN workers w ON a.worker_id = w.id
      WHERE a.company_id = $1 AND a.fully_paid = false AND a.repayment_type = 'salary_deduction'
      GROUP BY a.worker_id
    ), deductions AS (
      SELECT d.worker_id, SUM(NULLIF(d.amount, 'NaN'::numeric)) AS amount
      FROM factory_worker_deductions d JOIN workers w ON d.worker_id = w.id
      WHERE d.company_id = $1 AND d.applied = false GROUP BY d.worker_id
    ), attendance_counts AS (
      SELECT a.worker_id, a.status, COUNT(*) AS days
      FROM factory_attendance a JOIN periods p ON p.id = a.worker_id
      WHERE a.company_id = $1 AND a.attendance_date BETWEEN p.period_start AND $2::date
      GROUP BY a.worker_id, a.status
    ), attendance AS (
      SELECT worker_id, jsonb_agg(jsonb_build_object('status', status, 'count', days)) AS counts
      FROM attendance_counts GROUP BY worker_id
    )
    SELECT p.id, p.base_salary AS "baseSalary", p.transport_allowance AS "transportAllowance",
      p.salary_type AS "salaryType", p.pay_frequency AS "payFrequency", p.weekly_salary AS "weeklySalary",
      p.bi_weekly_salary AS "biWeeklySalary", p.paid_through::text AS "lastPaidThrough",
      p.period_start::text AS "periodStart", COALESCE(a.balance, 0)::text AS "advanceBalance",
      COALESCE(d.amount, 0)::text AS "pendingDeductions", COALESCE(t.counts, '[]'::jsonb) AS attendance
    FROM periods p
    LEFT JOIN advances a ON a.worker_id = p.id
    LEFT JOIN deductions d ON d.worker_id = p.id
    LEFT JOIN attendance t ON t.worker_id = p.id`,
    [companyId, end, start ?? null, workerIds?.length ? workerIds : null]
  );
  return result.rows;
}
