/**
 * Labor earned per person and day. Only pay that is an expense counts: salary payments, advances,
 * loan repayments and balance settlements move money already earned and are never read here.
 */
import type Decimal from "decimal.js";
import { sql, type SQL } from "drizzle-orm";
import { scheduledMinutes } from "@shared/factoryIntelligence/calendar";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { sqlArray } from "../../lib/sqlArray";
import { BALE_DAY, BALE_ELIGIBLE, UNASSIGNED } from "./baleSql";
import { dec, ZERO } from "./decimal";
import { partialDay, type ReportContext, warn, once } from "./reportContext";

export const LABOR_DIMENSIONS = ["total", "day", "month", "person", "department"] as const;
export type LaborDimension = (typeof LABOR_DIMENSIONS)[number];

export interface LaborFact {
  key: string;
  label: string;
  department: string;
  base: Decimal;
  transport: Decimal;
  overtime: Decimal;
  bonus: Decimal;
  total: Decimal;
  direct: Decimal;
  indirect: Decimal;
  hours: Decimal;
  overtimeHours: Decimal;
  people: number;
  attendedDays: Decimal;
}
export type LaborFacts = Record<LaborDimension, LaborFact[]> & { source: "accrual" | "payroll" };

type Row = Record<
  "key" | "label" | "department" | "base" | "transport" | "overtime" | "bonus" | "direct" | "hours" | "overtime_hours",
  string | null
> & { dimension: LaborDimension; people: string; attended: string; uncovered: string; no_rate: string };

export const EMPTY_LABOR: LaborFact = {
  key: "",
  label: "",
  department: "",
  base: ZERO,
  transport: ZERO,
  overtime: ZERO,
  bonus: ZERO,
  total: ZERO,
  direct: ZERO,
  indirect: ZERO,
  hours: ZERO,
  overtimeHours: ZERO,
  people: 0,
  attendedDays: ZERO,
};

const WEIGHT = sql.raw(
  "(CASE WHEN a.status IN ('Present', 'Late', 'Leave') THEN 1 WHEN a.status = 'Half Day' THEN 0.5 ELSE 0 END)"
);
const MONTH_DAYS = sql.raw("EXTRACT(DAY FROM (date_trunc('month', d.day) + interval '1 month - 1 day'))::numeric");

/** A day in progress has earned only the hours that have passed; piecework follows the output itself. */
function dayPart(context: ReportContext, day: SQL): SQL {
  const partial = partialDay(context);
  return partial ? sql`(CASE WHEN ${day} = ${partial.day}::date THEN ${partial.share}::numeric ELSE 1 END)` : sql`1`;
}

/**
 * Same daily rates as payroll (workerPayAmounts): weekly pay over 7 calendar days, bi-weekly over 14,
 * daily and hourly pay on attended days, monthly pay over the days of the month. A monthly worker with
 * no attendance at all in a month accrues every calendar day, as payroll does.
 */
function accrualDays(context: ReportContext, through: string): SQL {
  const { companyId, from, config } = context;
  const minutes = scheduledMinutes(config.schedule);
  return sql`
    days AS (SELECT day::date AS day FROM generate_series(${from}::date, ${through}::date, interval '1 day') day),
    attended_months AS (
      SELECT worker_id, date_trunc('month', attendance_date) AS month FROM factory_attendance
       WHERE company_id = ${companyId}
         AND attendance_date BETWEEN date_trunc('month', ${from}::date) AND ${through}::date GROUP BY 1, 2
    ),
    approved AS (
      SELECT DISTINCT ON (worker_id, work_date) worker_id, work_date,
             (approval -> 'calculation' ->> 'regularMinutes')::numeric AS regular_minutes,
             (approval -> 'calculation' ->> 'overtimeMinutes')::numeric AS overtime_minutes
        FROM factory_attendance_shift_days
       WHERE company_id = ${companyId} AND worker_id IS NOT NULL AND approval IS NOT NULL
         AND work_date BETWEEN ${from}::date AND ${through}::date
       ORDER BY worker_id, work_date, id DESC
    ),
    pieces AS (
      SELECT b.finalized_by AS worker_id, ${BALE_DAY} AS day,
             COUNT(*) AS bales, SUM(b.weight_kg) AS kg
        FROM factory_bales b
        JOIN factory_workers w ON w.id = b.finalized_by AND w.company_id = ${companyId}
         AND w.salary_type IN ('Per Bale', 'Per KG')
       WHERE b.company_id = ${companyId} AND ${BALE_ELIGIBLE}
         AND ${BALE_DAY} BETWEEN ${from}::date AND ${through}::date
       GROUP BY 1, 2
    ),
    worker_day AS (
      SELECT w.id, w.full_name, COALESCE(NULLIF(w.department, ''), ${UNASSIGNED}) AS department, d.day,
             COALESCE(NULLIF(w.pay_frequency, ''), NULLIF(w.salary_type, ''), 'Monthly') AS frequency,
             COALESCE(w.salary_type, '') AS salary_type, ${WEIGHT}::numeric AS weight, a.status, m.worker_id IS NULL AS unmarked,
             ${MONTH_DAYS} AS month_days, w.base_salary, w.weekly_salary, w.bi_weekly_salary, w.hourly_rate,
             w.overtime_rate, w.transport_allowance, w.per_bale_rate, w.per_kg_rate, p.bales, p.kg,
             ap.regular_minutes, ap.overtime_minutes, ${dayPart(context, sql`d.day`)}::numeric AS part
        FROM factory_workers w CROSS JOIN days d
        LEFT JOIN factory_attendance a ON a.company_id = ${companyId} AND a.worker_id = w.id AND a.attendance_date = d.day
        LEFT JOIN attended_months m ON m.worker_id = w.id AND m.month = date_trunc('month', d.day)
        LEFT JOIN pieces p ON p.worker_id = w.id AND p.day = d.day
        LEFT JOIN approved ap ON ap.worker_id = w.id AND ap.work_date = d.day
       WHERE w.company_id = ${companyId} AND (w.date_joined IS NULL OR w.date_joined <= d.day)
         AND (a.id IS NOT NULL OR p.worker_id IS NOT NULL OR
              (w.active AND (w.contract_end_date IS NULL OR w.contract_end_date >= d.day)))
    ),
    earned AS (
      SELECT 'w' || id AS key, full_name AS label, department, day, weight,
             (CASE WHEN salary_type = 'Per Bale' THEN COALESCE(bales, 0) * per_bale_rate
                   WHEN salary_type = 'Per KG' THEN COALESCE(kg, 0) * per_kg_rate
                   WHEN frequency = 'Hourly' OR salary_type = 'Hourly'
                     THEN hourly_rate * COALESCE(regular_minutes / 60, weight * part * ${minutes}::numeric / 60)
                   WHEN frequency = 'Weekly' THEN part * COALESCE(NULLIF(weekly_salary, 0), base_salary) / 7
                   WHEN frequency = 'Bi-Weekly' THEN part * COALESCE(NULLIF(bi_weekly_salary, 0), base_salary) / 14
                   WHEN frequency = 'Daily' OR salary_type = 'Daily' THEN part * base_salary * weight
                   ELSE part * base_salary * (CASE WHEN unmarked THEN 1 ELSE weight END) / month_days END) AS base,
             part * COALESCE(transport_allowance, 0) * (CASE WHEN unmarked THEN 1 ELSE weight END) / month_days AS transport,
             COALESCE(overtime_rate, 0) * COALESCE(overtime_minutes, 0) / 60 AS overtime,
             COALESCE(regular_minutes / 60, weight * part * ${minutes}::numeric / 60) AS hours,
             COALESCE(overtime_minutes, 0) / 60 AS overtime_hours, unmarked AS uncovered
        FROM worker_day
    )`;
}

/** Payroll rows, one per worker and day: the longest period wins, so overlapping runs are not added twice. */
function payrollDays(context: ReportContext, through: string): SQL {
  const { companyId, from, config } = context;
  const minutes = scheduledMinutes(config.schedule);
  const part = dayPart(context, sql`c.day`);
  return sql`
    chosen AS (
      SELECT DISTINCT ON (p.worker_id, d.day) p.*, d.day::date AS day, (p.period_end - p.period_start + 1)::numeric AS length
        FROM factory_payrolls p
        CROSS JOIN LATERAL generate_series(GREATEST(p.period_start, ${from}::date), LEAST(p.period_end, ${through}::date), interval '1 day') d(day)
       WHERE p.company_id = ${companyId} AND UPPER(p.status) NOT IN ('CANCELLED', 'VOID', 'VOIDED', 'REVERSED', 'DELETED')
         AND p.period_start <= ${through}::date AND p.period_end >= ${from}::date
       ORDER BY p.worker_id, d.day, (p.period_end - p.period_start) DESC, p.id DESC
    ),
    earned AS (
      SELECT 'w' || w.id AS key, w.full_name AS label, COALESCE(NULLIF(w.department, ''), ${UNASSIGNED}) AS department,
             c.day, ${WEIGHT}::numeric AS weight,
             (COALESCE(c.base_salary, 0) + COALESCE(c.bale_earnings, 0) + COALESCE(c.kg_earnings, 0)) * ${part} / c.length AS base,
             COALESCE(c.transport, 0) * ${part} / c.length AS transport, COALESCE(c.overtime_pay, 0) * ${part} / c.length AS overtime,
             ${WEIGHT}::numeric * ${part} * ${minutes}::numeric / 60 AS hours, COALESCE(c.overtime_hours, 0) * ${part} / c.length AS overtime_hours,
             false AS uncovered
        FROM chosen c JOIN factory_workers w ON w.id = c.worker_id AND w.company_id = ${companyId}
        LEFT JOIN factory_attendance a ON a.company_id = ${companyId} AND a.worker_id = w.id AND a.attendance_date = c.day
    )`;
}

function officeDays(context: ReportContext, through: string): SQL {
  const { companyId, from, config } = context;
  if (!config.labor.includeOfficeEmployees) return sql``;
  const part = dayPart(context, sql`d.day`);
  return sql`
    UNION ALL
    SELECT 'e' || e.id, BTRIM(COALESCE(e.first_name, '') || ' ' || COALESCE(e.last_name, '')),
           COALESCE(NULLIF(e.department, ''), 'Office'), d.day, ${WEIGHT}::numeric,
           COALESCE(e.monthly_salary, 0) * ${WEIGHT} * ${part} / ${MONTH_DAYS}, 0, 0,
           ${WEIGHT}::numeric * ${part} * ${scheduledMinutes(config.schedule)}::numeric / 60, 0, false
      FROM employees e
      JOIN employee_attendance a ON a.employee_id = e.id AND a.company_id = ${companyId}
      CROSS JOIN LATERAL (SELECT a.attendance_date AS day) d
     WHERE e.company_id = ${companyId} AND e.deleted_at IS NULL AND a.attendance_date BETWEEN ${from}::date AND ${through}::date`;
}

/** Payroll rows already include the bonuses paid with them; the accrual adds each bonus on its own date. */
function bonuses(context: ReportContext, through: string, payroll: boolean): SQL {
  const { companyId, from } = context;
  if (payroll)
    return sql`SELECT 'w' || c.worker_id AS key, c.day, COALESCE(c.bonuses, 0) / c.length AS amount FROM chosen c`;
  return sql`
    SELECT 'w' || worker_id AS key, bonus_date AS day, amount FROM worker_bonuses
     WHERE company_id = ${companyId} AND LOWER(status) NOT IN ('cancelled', 'rejected', 'reversed', 'void')
       AND bonus_date BETWEEN ${from}::date AND ${through}::date
    UNION ALL
    SELECT 'w' || worker_id, production_date, bonus_amount FROM factory_target_bonus_payments
     WHERE company_id = ${companyId} AND status = 'POSTED' AND production_date BETWEEN ${from}::date AND ${through}::date`;
}

function toFact(row: Row): LaborFact {
  const base = dec(row.base);
  const transport = dec(row.transport);
  const overtime = dec(row.overtime);
  const bonus = dec(row.bonus);
  const total = base.plus(transport).plus(overtime).plus(bonus);
  const direct = dec(row.direct);
  return {
    key: row.key ?? "",
    label: row.label ?? row.key ?? "",
    department: row.department ?? "",
    base,
    transport,
    overtime,
    bonus,
    total,
    direct,
    indirect: total.minus(direct),
    hours: dec(row.hours),
    overtimeHours: dec(row.overtime_hours),
    people: Number(row.people),
    attendedDays: dec(row.attended),
  };
}

export const loadLaborFacts = (context: ReportContext): Promise<LaborFacts> =>
  once(context, "LaborFacts", readLaborFacts);

async function readLaborFacts(context: ReportContext): Promise<LaborFacts> {
  // Nobody has earned tomorrow's pay yet.
  const through = context.to > context.today ? context.today : context.to;
  const payroll = context.config.labor.source === "payroll";
  const departments = sqlArray(context.config.labor.indirectDepartments.map((name) => name.toLowerCase()));
  const result = await db.execute(sql`
    WITH ${payroll ? payrollDays(context, through) : accrualDays(context, through)},
    people AS (SELECT * FROM earned ${officeDays(context, through)}),
    bonus AS (${bonuses(context, through, payroll)}),
    named AS (SELECT 'w' || id AS key, full_name AS label, COALESCE(NULLIF(department, ''), ${UNASSIGNED}) AS department
                FROM factory_workers WHERE company_id = ${context.companyId}),
    cost AS (
      SELECT key, label, department, day, weight, COALESCE(base, 0) AS base, transport, overtime, 0::numeric AS bonus, hours,
             overtime_hours, uncovered, base IS NULL AND weight > 0 AS no_rate FROM people
      UNION ALL
      SELECT b.key, n.label, n.department, b.day, 0, 0, 0, 0, b.amount, 0, 0, false, false FROM bonus b JOIN named n ON n.key = b.key
    ),
    split AS (SELECT cost.*, to_char(day, 'YYYY-MM') AS month,
                     CASE WHEN LOWER(department) = ANY(${departments}) THEN 0 ELSE base + transport + overtime + bonus END AS direct
                FROM cost)
    SELECT CASE GROUPING(day, month, key, department) WHEN 15 THEN 'total' WHEN 7 THEN 'day' WHEN 11 THEN 'month'
                WHEN 13 THEN 'person' ELSE 'department' END AS dimension,
           COALESCE(day::text, month, key, department) AS key,
           CASE WHEN GROUPING(key) = 0 THEN MAX(label) END AS label,
           CASE WHEN GROUPING(key) = 0 THEN MAX(split.department) END AS department,
           SUM(base) AS base, SUM(transport) AS transport, SUM(overtime) AS overtime, SUM(bonus) AS bonus,
           SUM(direct) AS direct, SUM(hours) AS hours, SUM(overtime_hours) AS overtime_hours,
           COUNT(DISTINCT key) FILTER (WHERE weight > 0) AS people, SUM(weight) AS attended,
           COUNT(DISTINCT key) FILTER (WHERE uncovered) AS uncovered, COUNT(DISTINCT key) FILTER (WHERE no_rate) AS no_rate
      FROM split GROUP BY GROUPING SETS ((), (day), (month), (key), (department))
  `);
  const facts: LaborFacts = {
    source: payroll ? "payroll" : "accrual",
    total: [],
    day: [],
    month: [],
    person: [],
    department: [],
  };
  const rows = resultRows<Row>(result);
  for (const row of rows) if (row.dimension !== "total" || row.base !== null) facts[row.dimension].push(toFact(row));
  for (const name of ["day", "month"] as const) facts[name].sort((a, b) => a.key.localeCompare(b.key));
  for (const name of ["person", "department"] as const) facts[name].sort((a, b) => b.total.comparedTo(a.total));
  noteGaps(
    context,
    rows.find((row) => row.dimension === "total"),
    payroll
  );
  return facts;
}

function noteGaps(context: ReportContext, total: Row | undefined, payroll: boolean) {
  if (payroll && !total?.base)
    warn(context, "payroll_missing", "No payroll covers this period, so labor is unknown. Use the accrual source.");
  if (Number(total?.uncovered ?? 0) > 0)
    warn(
      context,
      "attendance_missing",
      `Workers with a month without attendance: ${total?.uncovered}. Their monthly pay is accrued by calendar day.`,
      "info"
    );
  if (Number(total?.no_rate ?? 0) > 0)
    warn(context, "pay_rate_missing", `Attending workers without a pay rate: ${total?.no_rate}. Labor is understated.`);
}
