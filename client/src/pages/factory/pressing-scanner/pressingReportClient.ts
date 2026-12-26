import { pressingCell, pressingDisplayDateTime } from "./pressingReportCells";
import { readCompleteHistory } from "@/lib/readCompleteHistory";
import { API } from "@/lib/api/endpoints";
import { apiGetFresh } from "@/lib/api/request";
import { appendUniqueHistoryRows } from "@/lib/completeHistoryPageValidation";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "@/lib/companyCacheScope";
import {
  PRESSING_COLUMN_LABELS,
  type PressingReportColumn,
  type PressingReportFilters,
} from "@shared/pressingReportContracts";
import { type PressingDetailRow } from "./PressingDetailRow";
import { factorySetupText } from "@/i18n/catalog/factory-setup";
export { type PressingDetailRow } from "./PressingDetailRow";
export interface PressingCondensedRow {
  productionDate: string;
  machineId: number;
  machineName: string;
  operatorUserId: string;
  operatorName: string | null;
  shiftId: number | null;
  articleCode: string | null;
  productName: string | null;
  voided: boolean;
  timezoneName: string;
  bales: number;
  weightKg: string;
  firstScanAt: string;
  lastScanAt: string;
}
export interface PressingReportResponse {
  rows: Array<PressingDetailRow | PressingCondensedRow>;
  total: number;
  summary: {
    totalBales: number;
    totalKg: string;
    voidedBales: number;
    byOperator: Array<{ userId: string; name: string | null; totalBales: number; totalKg: string }>;
  };
  overview: PressingReportResponse["summary"];
  page: number;
  limit: number;
  mode: "detailed" | "condensed";
  asOf: string;
}
export interface PressingSavedView {
  id: number;
  name: string;
  reportMode: "detailed" | "condensed";
  filters: Omit<PressingReportFilters, "asOf" | "mode" | "page" | "limit">;
  visibleColumns: PressingReportColumn[];
  isDefault: boolean;
}
export interface PressingReportOptions {
  canViewAll: boolean;
  serverToday: string;
  timeZone: string;
  machines: Array<{ id: number; code: string; name: string; active: boolean }>;
  operators: Array<{
    userId: string;
    name: string;
    displayName?: string | null;
    username?: string;
    isPressingWorker?: boolean;
  }>;
  weightsKg: string[];
  canCorrect: boolean;
}
/**
 * P1/P2/P3 are account identifiers, never the KPI labels. Show the current
 * company-scoped Factory display name and attach totals by stable user ID.
 * Operators with no confirmations still appear with zero bales and KG.
 */
export function pressingKpiWorkers(
  operators: PressingReportOptions["operators"],
  byOperator: PressingReportResponse["summary"]["byOperator"]
) {
  return (["P1", "P2", "P3"] as const).map((slot, index) => {
    const operator = operators.find(
      (item) => item.isPressingWorker === true && item.username?.trim().toUpperCase() === slot
    );
    const workerTotals = byOperator.find((item) => item.userId === operator?.userId);
    return {
      slot,
      label:
        operator?.displayName?.trim() ||
        factorySetupText("factory-setup.workerDisplayNameNot", { value: String(index + 1) }),
      userId: operator?.userId,
      bales: Number(workerTotals?.totalBales || 0),
      kg: Number(workerTotals?.totalKg || 0),
    };
  });
}

export function pressingParams(filters: PressingReportFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  return params;
}
export async function fetchPressingReport(
  filters: PressingReportFilters,
  signal?: AbortSignal
): Promise<PressingReportResponse> {
  return apiGetFresh<PressingReportResponse>(
    API.factory.pressingReport.path + "?" + pressingParams(filters).toString(),
    (status) => factorySetupText("factory-setup.couldNotLoadPressing", { status: String(status) }),
    { signal }
  );
}
function pressingRowKey(row: PressingDetailRow | PressingCondensedRow): string {
  if ("id" in row) {
    if (!Number.isSafeInteger(row.id) || row.id <= 0)
      throw new Error(factorySetupText("factory-setup.invalidPressingScanIdentity"));
    return "scan:" + row.id;
  }
  return JSON.stringify([
    row.productionDate,
    row.machineId,
    row.operatorUserId,
    row.shiftId,
    row.articleCode,
    row.productName,
    row.voided,
  ]);
}
export async function fetchCompletePressingReport(
  filters: PressingReportFilters,
  companyId: number,
  headerFilters: string,
  signal?: AbortSignal
): Promise<PressingReportResponse> {
  const params = pressingParams({ ...filters, page: 1, asOf: undefined });
  if (headerFilters) params.set("headerFilters", headerFilters);
  const { items, metadata } = await readCompleteHistory<
    PressingDetailRow | PressingCondensedRow,
    Omit<PressingReportResponse, "rows">
  >(API.factory.pressingReport.path + "?" + params, companyId, pressingRowKey, signal);
  if (!metadata || metadata.mode !== filters.mode || metadata.total !== items.length)
    throw new Error(factorySetupText("factory-setup.incompletePressingReport"));
  return { ...metadata, rows: items };
}
export { pressingCell, pressingDisplayDateTime } from "./pressingReportCells";
export const PRESSING_EXPORT_LIMIT = 30000;
function pressingSheetColumns(columns: PressingReportColumn[]) {
  return columns.map((key) => ({
    key,
    header: PRESSING_COLUMN_LABELS[key],
    type:
      key === "weightKg" || key === "secondsSincePrevious"
        ? ("decimal" as const)
        : key === "bales"
          ? ("integer" as const)
          : ("auto" as const),
    width: Math.min(40, Math.max(14, (PRESSING_COLUMN_LABELS[key] || "").length + 5)),
  }));
}

export async function exportPressingReport(
  filters: PressingReportFilters,
  columns: PressingReportColumn[],
  onProgress?: (text: string) => void,
  completeReport?: PressingReportResponse
): Promise<void> {
  const scope = captureCompanyReadSnapshot();
  // The application supplies a complete snapshot; legacy direct callers retain the cutoff protocol with strict page validation.
  const first = completeReport ?? (await fetchPressingReport({ ...filters, asOf: undefined, page: 1, limit: 250 }));
  if (!completeReport && first.total > PRESSING_EXPORT_LIMIT) {
    throw new Error(
      factorySetupText("factory-setup.theReportHasGroupsRows", {
        total: first.total.toLocaleString(),
        limit: PRESSING_EXPORT_LIMIT.toLocaleString(),
      })
    );
  }
  const hasInvalidPressingExportSnapshot = () =>
    first.mode !== filters.mode || !Number.isSafeInteger(first.total) || first.total < 0;
  if (hasInvalidPressingExportSnapshot())
    throw new Error(factorySetupText("factory-setup.invalidPressingExportSnapshot"));
  const all: Array<PressingDetailRow | PressingCondensedRow> = [];
  const seen = new Set<string>();
  appendUniqueHistoryRows(all, seen, first.rows, pressingRowKey);
  const pages = completeReport ? 1 : Math.ceil(first.total / 250);
  for (let page = 2; page <= pages; page++) {
    onProgress?.(`Downloading page ${page} of ${pages}`);
    const result = await fetchPressingReport({ ...filters, asOf: first.asOf, page, limit: 250 });
    assertCompanyReadSnapshot(scope);
    const hasPressingRecordsChangedDuring = () =>
      result.asOf !== first.asOf ||
      result.total !== first.total ||
      result.mode !== first.mode ||
      result.page !== page ||
      result.limit !== 250;
    if (hasPressingRecordsChangedDuring())
      throw new Error(factorySetupText("factory-setup.pressingRecordsChangedDuring"));
    appendUniqueHistoryRows(all, seen, result.rows, pressingRowKey);
  }
  // Never silently distribute a partial workbook.
  if (all.length !== first.total) throw new Error(factorySetupText("factory-setup.pressingRecordsChangedDuring"));
  if (columns.length === 0) throw new Error(factorySetupText("factory-setup.selectAtLeastOne"));
  const { exportOperationalWorkbook } = await import("@/lib/operationalExcelExport");
  const rows = all.map((item) => Object.fromEntries(columns.map((key) => [key, pressingCell(item, key)])));
  const footer = Object.fromEntries(
    columns.map((key) => [
      key,
      key === "weightKg"
        ? Number(first.summary.totalKg)
        : key === "bales"
          ? first.summary.totalBales
          : key === columns[0]
            ? factorySetupText("factory-setup.totalActive")
            : "",
    ])
  );
  const stamp = (filters.from || "all-time") + "_" + (filters.to || "all-time");
  onProgress?.("Preparing Excel workbook");
  assertCompanyReadSnapshot(scope);
  await exportOperationalWorkbook({
    title:
      filters.mode === "condensed"
        ? factorySetupText("factory-setup.pressingMachinesDailySummary")
        : factorySetupText("factory-setup.pressingMachinesDetailedHistor"),
    fileName: "pressing-machines-" + filters.mode + "-" + stamp + ".xlsx",
    filters: [
      {
        label: factorySetupText("factory-setup.periodBeirut"),
        value: resolveStartDate(filters),
      },
      { label: factorySetupText("factory-setup.asOf"), value: pressingDisplayDateTime(first.asOf) },
      { label: factorySetupText("factory-setup.acceptedBales"), value: String(first.summary.totalBales) },
      { label: factorySetupText("factory-setup.voidedBales"), value: String(first.summary.voidedBales) },
      { label: factorySetupText("factory-setup.acceptedKg"), value: first.summary.totalKg },
    ],
    sheets: [
      {
        name: filters.mode === "condensed" ? "Daily Summary" : "Detailed History",
        columns: pressingSheetColumns(columns),
        rows,
        footer,
      },
    ],
  });
}

function resolveStartDate(filters: PressingReportFilters) {
  const allTime = factorySetupText("factory-setup.allTime");
  return factorySetupText("factory-setup.to", {
    from: filters.from ? filters.from + (filters.fromTime ? " " + filters.fromTime : "") : allTime,
    to: filters.to ? filters.to + (filters.toTime ? " " + filters.toTime : "") : allTime,
  });
}
