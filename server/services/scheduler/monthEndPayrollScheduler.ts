import { pool } from "../../db";
import { logger } from "../../lib/logger";

type CompanyTimezoneRow = {
  id: number;
  timezone: string | null;
};

export type MonthEndPayrollCandidate = {
  companyId: number;
  payrollMonth: string;
  businessDate: string;
  timezone: string;
  trigger: "month-end" | "missed-month-end-catch-up";
  timezoneFallback: boolean;
};

type LocalDateTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  timezone: string;
  timezoneFallback: boolean;
};

function localDateTime(now: Date, configuredTimezone: string | null | undefined): LocalDateTime {
  const requestedTimezone = configuredTimezone?.trim() || "UTC";
  let timezone = requestedTimezone;
  let timezoneFallback = false;
  let formatter: Intl.DateTimeFormat;

  try {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatter.format(now);
  } catch {
    timezone = "UTC";
    timezoneFallback = true;
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
  }

  const parts = formatter.formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    year: Number(value("year")),
    month: Number(value("month")),
    day: Number(value("day")),
    hour: Number(value("hour")),
    timezone,
    timezoneFallback,
  };
}

function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * Resolve the payroll period due for one company's local clock.
 *
 * The scheduler starts the current month's payroll during the final local
 * hour. If the app was unavailable at month-end, the first day of the next
 * month is a catch-up window for the just-completed month. The enrollment
 * rollout and durable month claim are handled separately from this clock
 * resolver; no payroll or accounting records are written here.
 */
export function monthEndPayrollPeriodAt(
  now: Date,
  configuredTimezone: string | null | undefined
): Omit<MonthEndPayrollCandidate, "companyId"> | null {
  const local = localDateTime(now, configuredTimezone);
  if (!Number.isInteger(local.year) || !Number.isInteger(local.month) || !Number.isInteger(local.day)) return null;

  const businessDate = `${local.year}-${String(local.month).padStart(2, "0")}-${String(local.day).padStart(2, "0")}`;
  const daysInMonth = new Date(Date.UTC(local.year, local.month, 0)).getUTCDate();

  if (local.day === daysInMonth && local.hour === 23) {
    return {
      payrollMonth: monthKey(local.year, local.month),
      businessDate,
      timezone: local.timezone,
      trigger: "month-end",
      timezoneFallback: local.timezoneFallback,
    };
  }

  if (local.day === 1) {
    const previousMonth = new Date(Date.UTC(local.year, local.month - 2, 1));
    return {
      payrollMonth: monthKey(previousMonth.getUTCFullYear(), previousMonth.getUTCMonth() + 1),
      businessDate,
      timezone: local.timezone,
      trigger: "missed-month-end-catch-up",
      timezoneFallback: local.timezoneFallback,
    };
  }

  return null;
}

/**
 * Discover active companies dynamically on every tick. There is deliberately
 * no company allowlist or one-time enrollment step: companies created later
 * are picked up automatically, and a missing company_settings row means UTC,
 * matching companyBusinessDate's existing fallback.
 *
 * Salary expense accounts are not pre-created during discovery. The existing
 * payroll posting path resolves company-scoped SALARY_EXPENSE / SAL_EXP_<GROUP>
 * accounts and creates a missing account in the posting transaction, avoiding
 * chart-of-accounts changes before a payroll voucher is actually posted.
 */
export async function findMonthEndPayrollCandidates(now: Date = new Date()): Promise<MonthEndPayrollCandidate[]> {
  const { rows } = await pool.query<CompanyTimezoneRow>(
    `SELECT c.id, NULLIF(BTRIM(cs.timezone), '') AS timezone
       FROM companies c
       LEFT JOIN company_settings cs ON cs.company_id = c.id
      WHERE c.active = TRUE
      ORDER BY c.id`
  );

  const candidates: MonthEndPayrollCandidate[] = [];
  for (const company of rows) {
    const period = monthEndPayrollPeriodAt(now, company.timezone);
    if (!period) continue;
    candidates.push({ companyId: company.id, ...period });
  }

  return candidates;
}

/**
 * Phase 2 is discovery-only. Later payroll phases will replace this reporting
 * step with the existing salary calculation and employee-credit posting path.
 * Keeping this tick read-only prevents partial implementation from changing
 * live accounting.
 */
export async function runMonthEndPayrollSchedulerTick(now: Date = new Date()): Promise<{
  candidateCount: number;
  candidates: MonthEndPayrollCandidate[];
}> {
  const candidates = await findMonthEndPayrollCandidates(now);
  if (candidates.length > 0) {
    const invalidTimezoneCompanies = candidates
      .filter((candidate) => candidate.timezoneFallback)
      .map((candidate) => candidate.companyId);
    logger.info("Month-end payroll periods discovered; automatic posting is not enabled yet", {
      module: "scheduler",
      action: "automaticMonthlyPayroll",
      candidateCount: candidates.length,
      payrollMonths: [...new Set(candidates.map((candidate) => candidate.payrollMonth))],
      invalidTimezoneCompanies,
    });
  }
  return { candidateCount: candidates.length, candidates };
}
