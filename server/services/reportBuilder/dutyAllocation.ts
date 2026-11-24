import Decimal from "decimal.js";
import type { ReportSourceResult, ReportSourceRow } from "@shared/reportBuilder/dataSources";
import type { OperationalConfig } from "@shared/reportBuilder/operationalConfig";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";

type DutyConfig = Extract<OperationalConfig, { mode: "duties" }>;
const D = Decimal.clone({ precision: 100 });
function fail(message: string): never {
  throw new WorksheetLayoutError("INVALID_FIELD", message);
}
const norm = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase() : "");
/**
 * Whole cents only, judged on the value rather than its text: numeric(20,4)
 * columns render 100.0000, which is exact cents. Sub-cent values are refused,
 * never rounded.
 */
const amount = (value: unknown): Decimal => {
  if (typeof value !== "string" || value.length > 60 || !/^-?\d+(\.\d+)?$/.test(value))
    return fail("Missing or invalid duty amount");
  const parsed = new D(value);
  if (parsed.decimalPlaces() > 2) return fail("Duty amount must be a whole number of cents");
  return parsed;
};
const validDay = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
};

type DutyAgent = DutyConfig["agents"][number];
interface OffloadedFee {
  row: ReportSourceRow;
  fee: Decimal;
}

function verifyDutyBalanceScope(balance: ReportSourceResult, config: DutyConfig, reportingDate: string) {
  if (
    balance.source !== "account-balances" ||
    balance.basis !== "posted-ledger-usd" ||
    balance.asOf !== reportingDate ||
    balance.emptyCompanyIds.length ||
    balance.rows.length !== config.agents.length
  )
    fail("Duty balance scope or date is incomplete");
}

/** The single mapped USD ledger balance, signed so that a duty liability is non-negative. */
function mappedOutstanding(balance: ReportSourceResult, mapping: DutyAgent): Decimal {
  const accounts = balance.rows.filter(
    (r) => r.companyId === mapping.companyId && r.kind === "ledger" && r.recordId === mapping.accountId
  );
  if (accounts.length !== 1 || accounts[0].currency !== "USD" || accounts[0].openingSideAssumed !== false)
    return fail("Duty account mapping is not verified");
  const outstanding = amount(accounts[0].closing).times(mapping.sign === "credit-positive" ? -1 : 1);
  if (outstanding.lt(0)) return fail("Duty account balance has opposite sign; review mapping");
  return outstanding;
}

function containerFee(row: ReportSourceRow): Decimal {
  if (row.dutyFee === null) return fail("Mapped container is missing duty fee evidence");
  const fee = amount(row.dutyFee);
  if (row.feeCurrency !== "USD" || fee.lt(0)) return fail("Unsupported duty fee currency or sign");
  return fee;
}

/** Active containers are emitted as unallocated estimates; completed ones join the FIFO queue. */
function classifyCohort(cohort: readonly ReportSourceRow[], reportingDate: string, result: ReportSourceRow[]) {
  const offloaded: OffloadedFee[] = [];
  for (const row of cohort) {
    const fee = containerFee(row);
    if (fee.isZero()) continue;
    if (row.stage === "completed") {
      if (!validDay(row.offloadDate) || row.offloadDate > reportingDate)
        return fail("Completed duty container requires a valid offload date");
      offloaded.push({ row, fee });
    } else if (row.stage === "active") {
      result.push({
        ...row,
        allocationStatus: "Active estimate",
        estimatedClearedUsd: null,
        estimatedRemainingUsd: null,
        allocationBasis: "logistics-estimate-not-payment",
      });
    } else return fail("Unknown duty container status requires review");
  }
  return offloaded;
}

const offloadOrder = (a: OffloadedFee, b: OffloadedFee) =>
  String(a.row.offloadDate).localeCompare(String(b.row.offloadDate)) ||
  String(a.row.borderDate ?? "9999-12-31").localeCompare(String(b.row.borderDate ?? "9999-12-31")) ||
  String(a.row.createdAt ?? "").localeCompare(String(b.row.createdAt ?? "")) ||
  String(a.row.sourceKind).localeCompare(String(b.row.sourceKind)) ||
  a.row.recordId - b.row.recordId;

function allocationStatus(cleared: Decimal, remaining: Decimal) {
  if (remaining.isZero()) return "Estimated cleared";
  return cleared.isZero() ? "Estimated open" : "Estimated partial";
}

/** Oldest offloads are assumed cleared first; the residual must equal the ledger balance exactly. */
function allocateFifo(offloaded: OffloadedFee[], outstanding: Decimal, result: ReportSourceRow[]) {
  offloaded.sort(offloadOrder);
  const total = offloaded.reduce((sum, item) => sum.plus(item.fee), new D(0));
  if (outstanding.gt(total)) fail("Duty ledger exceeds complete offloaded duty estimates; reconciliation required");
  let available = total.minus(outstanding);
  let residual = new D(0);
  for (const { row, fee } of offloaded) {
    const cleared = D.min(available, fee);
    const remaining = fee.minus(cleared);
    available = available.minus(cleared);
    residual = residual.plus(remaining);
    result.push({
      ...row,
      allocationStatus: allocationStatus(cleared, remaining),
      estimatedClearedUsd: cleared.toFixed(2),
      estimatedRemainingUsd: remaining.toFixed(2),
      allocationBasis: "fifo-estimate-not-payment",
    });
  }
  if (!residual.eq(outstanding)) fail("Duty estimate reconciliation failed");
}

/** Exact-decimal estimate, not a claim of actual payment. Whole cohort only. */
export function allocateDutyEstimate(
  rows: readonly ReportSourceRow[],
  balance: ReportSourceResult,
  config: DutyConfig,
  reportingDate: string
): ReportSourceRow[] {
  verifyDutyBalanceScope(balance, config, reportingDate);
  const result: ReportSourceRow[] = [];
  for (const mapping of config.agents) {
    const outstanding = mappedOutstanding(balance, mapping);
    const cohort = rows.filter((r) => r.companyId === mapping.companyId && norm(r.agent) === norm(mapping.agent));
    allocateFifo(classifyCohort(cohort, reportingDate, result), outstanding, result);
  }
  return result;
}
