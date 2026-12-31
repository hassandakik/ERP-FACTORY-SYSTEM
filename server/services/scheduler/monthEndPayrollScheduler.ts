import { DEFAULT_COMPANY_TIME_ZONE } from "@shared/companyTimeZone";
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
  const requestedTimezone = configuredTimezone?.trim() || DEFAULT_COMPANY_TIME_ZONE;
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
  } catch {
    timezone = DEFAULT_COMPANY_TIME_ZONE;
    timezoneFallback = true;
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: DEFAULT_COMPANY_TIME_ZONE,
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
 * hour. If the app was unavailable at month-end, or payroll was held pending
 * corrected employee data, the first seven local days of the next month are
 * a catch-up window for the just-completed month. The enrollment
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

  if (local.day >= 1 && local.day <= 7) {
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
 * Discover active ERP companies dynamically on every tick. There is deliberately
 * no company allowlist or one-time enrollment step: ERP companies created later
 * are picked up automatically, and a missing company_settings row means Beirut time,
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
        AND c.company_type = 'erp'
      ORDER BY c.id`
  );

  const candidates: MonthEndPayrollCandidate[] = [];
  for (const company of rows) {
    const period = monthEndPayrollPeriodAt(now, company.timezone);
    if (!period) continue;
    candidates.push({ companyId: company.id, ...period });
  }
  if (candidates.length === 0) return candidates;

  // Once the company's source identity exists, do not recalculate the same
  // payroll on every 15-minute catch-up tick. This includes retired vouchers:
  // an existing monthly identity is never silently re-created.
  const { rows: existingPostings } = await pool.query<{ company_id: number; source_id: string }>(
    `SELECT company_id, source_id
       FROM accounting_posting_requests
      WHERE company_id = ANY($1::int[])
        AND source_type = $2
        AND source_id = ANY($3::text[])`,
    [
      [...new Set(candidates.map((candidate) => candidate.companyId))],
      "automatic-monthly-payroll",
      [...new Set(candidates.map((candidate) => candidate.payrollMonth))],
    ]
  );
  const existingKeys = new Set(existingPostings.map((posting) => `${posting.company_id}:${posting.source_id}`));
  const due = candidates.filter((candidate) => !existingKeys.has(`${candidate.companyId}:${candidate.payrollMonth}`));
  if (due.length !== candidates.length) {
    logger.info("Monthly payroll periods already have a durable posting identity; repeated calculation skipped", {
      module: "scheduler",
      action: "automaticMonthlyPayroll",
      skippedCompanyMonths: candidates.length - due.length,
    });
  }
  return due;
}

/**
 * Discover, calculate and (only after explicit production opt-in) post payroll
 * for each due company. Calculation remains read-only. Posting is disabled by
 * default until Phase 5 configures AUTO_MONTHLY_PAYROLL_POSTING_ENABLED=true.
 */
export async function runMonthEndPayrollSchedulerTick(now: Date = new Date()): Promise<{
  candidateCount: number;
  calculatedCompanyCount: number;
  failedCompanyIds: number[];
  postingEnabled: boolean;
  postingResults: Array<{
    companyId: number;
    payrollMonth: string;
    status: string;
    voucherId?: number;
    employeeCount: number;
    totalSalary: string;
    heldReasons?: Record<string, number>;
    error?: string;
  }>;
  candidates: MonthEndPayrollCandidate[];
}> {
  const candidates = await findMonthEndPayrollCandidates(now);
  if (candidates.length === 0) {
    return {
      candidateCount: 0,
      calculatedCompanyCount: 0,
      failedCompanyIds: [],
      postingEnabled: false,
      postingResults: [],
      candidates,
    };
  }

  const { calculateMonthEndPayrollCandidates } = await import("../payroll/monthlySalaryCalculationService");
  const result = await calculateMonthEndPayrollCandidates(
    candidates.map(({ companyId, payrollMonth }) => ({ companyId, payrollMonth }))
  );
  const invalidTimezoneCompanies = candidates
    .filter((candidate) => candidate.timezoneFallback)
    .map((candidate) => candidate.companyId);
  const { automaticMonthlyPayrollPostingEnabled } = await import("../payroll/monthlyPayrollPostingHelpers");
  const postingEnabled = automaticMonthlyPayrollPostingEnabled(process.env.AUTO_MONTHLY_PAYROLL_POSTING_ENABLED);
  let postingResults: Array<{
    companyId: number;
    payrollMonth: string;
    status: string;
    voucherId?: number;
    employeeCount: number;
    totalSalary: string;
    heldReasons?: Record<string, number>;
    error?: string;
  }> = [];

  if (postingEnabled) {
    const { postMonthEndPayrollCalculations } = await import("../payroll/monthlyPayrollPostingService");
    const invalidTimezoneSet = new Set(invalidTimezoneCompanies);
    const safeCalculations = result.calculations.filter(
      (calculation) => !invalidTimezoneSet.has(calculation.companyId)
    );
    postingResults = await postMonthEndPayrollCalculations(safeCalculations);
    postingResults.push(
      ...result.calculations
        .filter((calculation) => invalidTimezoneSet.has(calculation.companyId))
        .map((calculation) => ({
          companyId: calculation.companyId,
          payrollMonth: calculation.payrollMonth,
          status: "held",
          employeeCount: calculation.calculatedEmployees,
          totalSalary: calculation.totalBaseSalary,
          heldReasons: { INVALID_COMPANY_TIMEZONE: 1 },
        }))
    );
  }

  const postingByCompany = new Map(postingResults.map((item) => [item.companyId, item]));
  for (const calculation of result.calculations) {
    const heldReasons = calculation.held.reduce<Record<string, number>>((counts, item) => {
      counts[item.reason] = (counts[item.reason] ?? 0) + 1;
      return counts;
    }, {});
    const posting = postingByCompany.get(calculation.companyId);
    logger.info(
      postingEnabled
        ? "Monthly payroll calculation and posting attempt completed"
        : "Monthly payroll calculation completed; posting remains disabled",
      {
        module: "scheduler",
        action: "automaticMonthlyPayroll",
        companyId: calculation.companyId,
        payrollMonth: calculation.payrollMonth,
        payrollDate: calculation.payrollDate,
        calculatedEmployees: calculation.calculatedEmployees,
        heldEmployees: calculation.heldEmployees,
        totalBaseSalary: calculation.totalBaseSalary,
        currency: calculation.currency,
        heldReasons,
        postingStatus: posting?.status ?? "disabled",
        voucherId: posting?.voucherId ?? null,
        postingError: posting?.error ?? null,
      }
    );
  }

  if (
    result.failedCompanyIds.length > 0 ||
    invalidTimezoneCompanies.length > 0 ||
    postingResults.some((item) => item.status === "failed" || item.status === "held")
  ) {
    logger.warn("Monthly payroll calculation/posting has company-level exceptions", {
      module: "scheduler",
      action: "automaticMonthlyPayroll",
      failedCompanyIds: result.failedCompanyIds,
      invalidTimezoneCompanies,
      postingFailures: postingResults.filter((item) => item.status === "failed" || item.status === "held"),
    });
  }
  return {
    candidateCount: candidates.length,
    calculatedCompanyCount: result.calculations.length,
    failedCompanyIds: result.failedCompanyIds,
    postingEnabled,
    postingResults,
    candidates,
  };
}
