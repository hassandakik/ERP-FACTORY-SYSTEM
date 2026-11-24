import { db } from "../../db";
import { pinnedDbClient } from "../../lib/pinnedDbClient";
import { getDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import {
  reportSourceRequestSchema, reportRecordIdsForCompany, ReportSourceError, type ReportSourceDescriptor, type ReportSourceId,
  type ReportSourceRequest, type ReportSourceResult, type ReportSourceRow,
} from "@shared/reportBuilder/dataSources";
import { ACCOUNT_BALANCE_DESCRIPTOR, readAccountBalances } from "./accountBalanceSource";
import { RECORD_SOURCES, RECORD_SOURCE_BY_ID } from "./sourceCatalog";
import { readRecordSource } from "./readRecordSource";

export interface ReportSourceGrant {
  // Mandatory server-owned permission check for the principal, specific source,
  // company and requested selection. Must apply mode/field-level restrictions.
  // No grant may be constructed from request JSON. No HTTP endpoints in Phase 4.
  canRead(source: ReportSourceId, companyId: number, request: ReportSourceRequest): Promise<boolean>;
}

export function listReportSourceDescriptors(): readonly ReportSourceDescriptor[] {
  return [ACCOUNT_BALANCE_DESCRIPTOR, ...RECORD_SOURCES.map((source) => source.descriptor)].map((descriptor) => ({
    ...descriptor, columns: descriptor.columns.map((column) => ({ ...column })),
  }));
}

export function assertReportRows(rows: readonly ReportSourceRow[], descriptor: ReportSourceDescriptor, companyId: number): void {
  const seen = new Set<number>();
  const keys = new Set(descriptor.columns.map((column) => column.key));
  for (const row of rows) {
    if (row.companyId !== companyId || !Number.isSafeInteger(row.recordId) || row.recordId <= 0 || seen.has(row.recordId)) {
      throw new ReportSourceError("SOURCE_CONTRACT", "Invalid or duplicate scoped source identity");
    }
    seen.add(row.recordId);
    if (Object.keys(row).some((key) => !keys.has(key))) {
      throw new ReportSourceError("SOURCE_CONTRACT", "Unexpected source field");
    }
    for (const column of descriptor.columns) {
      const value = row[column.key];
      const valid = value === null ? column.nullable :
        column.type === "integer" ? typeof value === "number" && Number.isSafeInteger(value) :
        column.type === "boolean" ? typeof value === "boolean" :
        typeof value === "string" && (column.type !== "decimal" || /^-?\d+(\.\d+)?$/.test(value));
      if (!valid) throw new ReportSourceError("SOURCE_CONTRACT", "Invalid source field value");
    }
  }
}

export async function authorizeReportSource(request: ReportSourceRequest, grant: ReportSourceGrant): Promise<void> {
  const scope = getDatabaseScopeRuntimeContext();
  if (!scope || scope.kind !== "tenant" || !grant || typeof grant.canRead !== "function") {
    throw new ReportSourceError("FORBIDDEN", "Authorized report tenant context required");
  }
  const allowed = new Set([scope.companyId, ...(scope.scopeMode === "authorized-companies" ? scope.authorizedCompanyIds : [])]);
  for (const companyId of request.companyIds) {
    if (!allowed.has(companyId) || await grant.canRead(request.source, companyId, request) !== true) {
      throw new ReportSourceError("FORBIDDEN", "Report source permission denied");
    }
  }
}

/** One source, one read-only database transaction. No writes or live tracking refresh. */
export async function readReportSource(input: unknown, grant: ReportSourceGrant): Promise<ReportSourceResult> {
  const parsed = reportSourceRequestSchema.safeParse(input);
  if (!parsed.success) throw new ReportSourceError("INVALID_REQUEST", "Invalid report source request");
  const request = parsed.data;
  await authorizeReportSource(request, grant);
  // A pinned offline transaction may be writable and have a different scope.
  if (pinnedDbClient()) throw new ReportSourceError("FORBIDDEN", "Report reads require an independent read-only transaction");
  const recordSource = RECORD_SOURCE_BY_ID.get(request.source);
  const descriptor = request.source === "account-balances" ? ACCOUNT_BALANCE_DESCRIPTOR : recordSource?.descriptor;
  if (!descriptor) throw new ReportSourceError("SOURCE_UNAVAILABLE", "Unsupported report source");
  const selectedCount = request.companyIds.reduce((count, companyId) =>
    count + (reportRecordIdsForCompany(request, companyId)?.length ?? 0), 0);
  if (selectedCount > request.maxRows) {
    throw new ReportSourceError("SOURCE_LIMIT", "Explicit selection exceeds report row budget");
  }
  const result = await db.transaction(async (tx) => {
    const rows: ReportSourceRow[] = [];
    const emptyCompanyIds: number[] = [];
    for (const companyId of [...request.companyIds].sort((a, b) => a - b)) {
      const remaining = request.maxRows - rows.length;
      const companyRequest = {
        ...request, companyIds: [companyId], companyRecords: undefined, recordIds: reportRecordIdsForCompany(request, companyId),
      };
      const next = request.source === "account-balances"
        ? await readAccountBalances(tx, companyRequest, companyId)
        : await readRecordSource(tx, recordSource!, companyRequest, companyId, remaining);
      if (next.length > remaining) throw new ReportSourceError("SOURCE_LIMIT", "Source exceeds report row budget");
      assertReportRows(next, descriptor, companyId);
      if (!next.length) emptyCompanyIds.push(companyId);
      rows.push(...next);
    }
    return { rows, emptyCompanyIds };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  return {
    source: request.source, companyIds: [...request.companyIds], columns: descriptor.columns.map((column) => ({ ...column })),
    basis: descriptor.basis, from: request.from ?? null, asOf: request.asOf ?? null,
    consistency: "single-read-transaction", ...result,
  };
}
