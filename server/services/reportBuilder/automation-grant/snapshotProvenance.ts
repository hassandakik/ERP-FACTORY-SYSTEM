import { createHash } from "node:crypto";
import {
  sortAccountIdentities,
  type ReportSourceRequest,
  type ReportSourceResult,
} from "@shared/reportBuilder/dataSources";
import type { ReportDatasetProvenance } from "@shared/reportBuilder/snapshot";

export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function reportDateAt(instant: string, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    calendar: "iso8601",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return [get("year"), get("month"), get("day")].join("-");
}

export function normalizeSourceRequest(request: ReportSourceRequest): ReportSourceRequest {
  return {
    source: request.source,
    companyIds: [...request.companyIds].sort((a, b) => a - b),
    recordIds: request.recordIds && [...request.recordIds].sort((a, b) => a - b),
    companyRecords: request.companyRecords
      ?.map((item) => ({
        companyId: item.companyId,
        recordIds: [...item.recordIds].sort((a, b) => a - b),
      }))
      .sort((a, b) => a.companyId - b.companyId),
    accountKind: request.accountKind,
    fxClosing: request.fxClosing,
    manualInputs: request.manualInputs && {
      templateId: request.manualInputs.templateId,
      entries: [...request.manualInputs.entries].sort((a, b) => a.key.localeCompare(b.key)),
    },
    accountSelections: request.accountSelections && sortAccountIdentities(request.accountSelections),
    from: request.from,
    asOf: request.asOf,
    maxRows: request.maxRows,
  };
}

export function freezeReportData<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeReportData(child);
    Object.freeze(value);
  }
  return value;
}

export function describeDataset(key: string, requestSha256: string, data: ReportSourceResult): ReportDatasetProvenance {
  // Canonical array ordering avoids dependency on driver object property order.
  const serialized = JSON.stringify({
    source: data.source,
    companyIds: data.companyIds,
    columns: data.columns.map((column) => [column.key, column.type, column.nullable]),
    basis: data.basis,
    from: data.from,
    asOf: data.asOf,
    emptyCompanyIds: data.emptyCompanyIds,
    rows: data.rows.map((row) => data.columns.map((column) => row[column.key])),
  });
  return {
    key,
    requestSha256,
    dataSha256: sha256(serialized),
    source: data.source,
    companyIds: [...data.companyIds],
    basis: data.basis,
    from: data.from,
    asOf: data.asOf,
    rowCount: data.rows.length,
    bytes: Buffer.byteLength(JSON.stringify(data), "utf8"),
    emptyCompanyIds: [...data.emptyCompanyIds],
  };
}
