import type { ReportSourceRow } from "@shared/reportBuilder/dataSources";
import type { OperationalConfig } from "@shared/reportBuilder/operationalConfig";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";

const DAY = 86400000;
const active = new Set(["otw", "sea", "at port", "left dar", "at border", "in transit", "arrived"]);
const completed = new Set(["offloaded", "closed", "completed"]);
const norm = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase() : "");
function dateMillis(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const millis = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 10) === value ? millis : null;
}

export function deriveLogisticsRow(
  row: ReportSourceRow,
  config: OperationalConfig,
  reportingDate: string
): ReportSourceRow {
  const today = dateMillis(reportingDate);
  if (today === null) throw new WorksheetLayoutError("INVALID_FIELD", "Invalid operational reporting date");
  const status = norm(row.status);
  const stage = active.has(status) ? "active" : completed.has(status) ? "completed" : "unknown";
  const transporter = norm(row.transporter);
  const days =
    config.deadlineOverrides.find((item) => norm(item.transporter) === transporter)?.days ??
    (transporter === "farhat" || transporter === "continental"
      ? 11
      : transporter === "trh"
        ? 14
        : config.defaultDeadlineDays);
  const border = dateMillis(row.borderDate);
  const eta = dateMillis(row.eta);
  const max = border === null ? null : border + days * DAY;
  return {
    ...row,
    stage,
    maxOffloadDate: max === null ? null : new Date(max).toISOString().slice(0, 10),
    daysDelayed:
      stage !== "active" || norm(row.numberPlate) || eta === null || eta >= today ? null : (today - eta) / DAY,
    isOverdue: stage === "active" && max !== null && max < today,
    docsReadyNotSent: row.documentsReceived === true && !row.documentsSentDate,
    etaYear: eta === null ? null : new Date(eta).getUTCFullYear(),
    etaMonth: eta === null ? null : new Date(eta).getUTCMonth() + 1,
    etaInReportingYear: eta !== null && new Date(eta).getUTCFullYear() === new Date(today).getUTCFullYear(),
    reportingDate,
  };
}
