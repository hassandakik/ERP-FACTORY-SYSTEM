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

// Contractual transporter deadlines used when the template has no override.
const TRANSPORTER_DEADLINE_DAYS: ReadonlyMap<string, number> = new Map([
  ["farhat", 11],
  ["continental", 11],
  ["trh", 14],
]);

type LogisticsStage = "active" | "completed" | "unknown";

function logisticsStage(status: string): LogisticsStage {
  if (active.has(status)) return "active";
  if (completed.has(status)) return "completed";
  return "unknown";
}

function deadlineDays(config: OperationalConfig, transporter: string): number {
  return (
    config.deadlineOverrides.find((item) => norm(item.transporter) === transporter)?.days ??
    TRANSPORTER_DEADLINE_DAYS.get(transporter) ??
    config.defaultDeadlineDays
  );
}

function daysDelayed(stage: LogisticsStage, numberPlate: unknown, eta: number | null, today: number): number | null {
  if (stage !== "active" || norm(numberPlate) || eta === null || eta >= today) return null;
  return (today - eta) / DAY;
}

function etaCalendarFields(eta: number | null, today: number) {
  return {
    etaYear: eta === null ? null : new Date(eta).getUTCFullYear(),
    etaMonth: eta === null ? null : new Date(eta).getUTCMonth() + 1,
    etaInReportingYear: eta !== null && new Date(eta).getUTCFullYear() === new Date(today).getUTCFullYear(),
  };
}

export function deriveLogisticsRow(
  row: ReportSourceRow,
  config: OperationalConfig,
  reportingDate: string
): ReportSourceRow {
  const today = dateMillis(reportingDate);
  if (today === null) throw new WorksheetLayoutError("INVALID_FIELD", "Invalid operational reporting date");
  const stage = logisticsStage(norm(row.status));
  const days = deadlineDays(config, norm(row.transporter));
  const border = dateMillis(row.borderDate);
  const eta = dateMillis(row.eta);
  const max = border === null ? null : border + days * DAY;
  return {
    ...row,
    stage,
    maxOffloadDate: max === null ? null : new Date(max).toISOString().slice(0, 10),
    daysDelayed: daysDelayed(stage, row.numberPlate, eta, today),
    isOverdue: stage === "active" && max !== null && max < today,
    docsReadyNotSent: row.documentsReceived === true && !row.documentsSentDate,
    ...etaCalendarFields(eta, today),
    reportingDate,
  };
}
