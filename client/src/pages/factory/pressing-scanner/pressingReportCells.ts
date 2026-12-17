import type { PressingCondensedRow } from "./pressingReportClient";
import type { PressingDetailRow } from "./PressingDetailRow";
import type { PressingReportColumn } from "@shared/pressingReportContracts";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
export function pressingDisplayDateTime(time: string | null | undefined, _recordedTimeZone?: string) {
  if (!time) return "—";
  const date = new Date(time);
  if (!Number.isFinite(date.getTime())) return "—";
  // Even older confirmations recorded as UTC must display in Beirut.
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZone: PRESSING_TIME_ZONE,
  });
}
type ReportRow = PressingDetailRow | PressingCondensedRow;
const cellFormatters: Record<PressingReportColumn, (row: ReportRow) => string | number> = {
  referenceNumber: (row) => ("id" in row ? row.referenceNumber : "—"),
  articleCode: (row) => row.articleCode || "",
  productName: (row) => row.productName || "",
  weightKg: (row) => Number(row.weightKg),
  machineName: (row) => row.machineName,
  operatorName: (row) => row.operatorName?.trim() || "Display name not set",
  shiftId: (row) => row.shiftId ?? "—",
  productionDate: (row) => row.productionDate.split("-").reverse().join("/"),
  confirmedAt: (row) => ("id" in row ? pressingDisplayDateTime(row.confirmedAt, row.timezoneName) : "—"),
  deviceCapturedAt: (row) => ("id" in row ? pressingDisplayDateTime(row.deviceCapturedAt) : "—"),
  secondsSincePrevious: (row) =>
    "id" in row && row.secondsSincePrevious !== null ? Number(row.secondsSincePrevious) : "",
  status: (row) => (("id" in row ? row.voidedAt !== null : row.voided) ? "Voided" : "Confirmed"),
  bales: (row) => ("id" in row ? 1 : row.bales),
  firstScanAt: (row) => ("id" in row ? "" : pressingDisplayDateTime(row.firstScanAt, row.timezoneName)),
  lastScanAt: (row) => ("id" in row ? "" : pressingDisplayDateTime(row.lastScanAt, row.timezoneName)),
};
export function pressingCell(row: ReportRow, key: PressingReportColumn): string | number {
  return cellFormatters[key](row);
}
