import { db, type DbTransaction } from "../../db";
import { pinnedDbClient } from "../../lib/pinnedDbClient";
import { getDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import {
  reportSourceRequestSchema,
  reportRecordIdsForCompany,
  REPORT_ACCOUNT_KINDS,
  ReportSourceError,
  type ReportAccountKind,
  type ReportSourceDescriptor,
  type ReportSourceId,
  type ReportSourceRequest,
  type ReportSourceResult,
  type ReportSourceRow,
} from "@shared/reportBuilder/dataSources";
import { ACCOUNT_BALANCE_DESCRIPTOR, readAccountBalances, readMixedAccountBalances } from "./accountBalanceSource";
import { ACCOUNT_STATEMENT_DESCRIPTOR, readAccountStatement } from "./accountStatementSource";
import { MANUAL_INPUT_DESCRIPTOR, readManualInputs } from "./manualInputSource";
import { RECORD_SOURCES, RECORD_SOURCE_BY_ID } from "./sourceCatalog";
import { readRecordSource } from "./readRecordSource";
import { FX_CLOSING_DESCRIPTOR, readFxClosing } from "./fxClosingSource";
import { INTERCOMPANY_LINK_DESCRIPTOR, readIntercompanyLinks } from "./intercompanyLinkSource";

export interface ReportSourceGrant {
  // Mandatory server-owned permission check for the principal, specific source,
  // company and requested selection. Must apply mode/field-level restrictions.
  // No grant may be constructed from request JSON. No HTTP endpoints in Phase 4.
  canRead(source: ReportSourceId, companyId: number, request: ReportSourceRequest): Promise<boolean>;
}

export function listReportSourceDescriptors(): readonly ReportSourceDescriptor[] {
  return [
    ACCOUNT_BALANCE_DESCRIPTOR,
    ACCOUNT_STATEMENT_DESCRIPTOR,
    MANUAL_INPUT_DESCRIPTOR,
    FX_CLOSING_DESCRIPTOR,
    INTERCOMPANY_LINK_DESCRIPTOR,
    ...RECORD_SOURCES.map((source) => source.descriptor),
  ].map((descriptor) => ({
    ...descriptor,
    columns: descriptor.columns.map((column) => ({ ...column })),
  }));
}

export function assertReportRows(
  rows: readonly ReportSourceRow[],
  descriptor: ReportSourceDescriptor,
  companyId: number
): void {
  const seen = new Set<string>();
  const keys = new Set(descriptor.columns.map((column) => column.key));
  for (const row of rows) {
    const identity =
      descriptor.id === "account-balances" || descriptor.id === "account-fx-closing"
        ? String(row.kind) + ":" + row.recordId
        : String(row.recordId);
    if (row.companyId !== companyId || !Number.isSafeInteger(row.recordId) || row.recordId <= 0 || seen.has(identity)) {
      throw new ReportSourceError("SOURCE_CONTRACT", "Invalid or duplicate scoped source identity");
    }
    if (
      (descriptor.id === "account-balances" || descriptor.id === "account-fx-closing") &&
      !REPORT_ACCOUNT_KINDS.includes(row.kind as ReportAccountKind)
    ) {
      throw new ReportSourceError("SOURCE_CONTRACT", "Invalid account kind");
    }
    seen.add(identity);
    if (Object.keys(row).some((key) => !keys.has(key))) {
      throw new ReportSourceError("SOURCE_CONTRACT", "Unexpected source field");
    }
    for (const column of descriptor.columns) {
      const value = row[column.key];
      const valid =
        value === null
          ? column.nullable
          : column.type === "integer"
            ? typeof value === "number" && Number.isSafeInteger(value)
            : column.type === "boolean"
              ? typeof value === "boolean"
              : typeof value === "string" && (column.type !== "decimal" || /^-?\d+(\.\d+)?$/.test(value));
      if (!valid) throw new ReportSourceError("SOURCE_CONTRACT", "Invalid source field value");
    }
  }
}

export async function authorizeReportSource(request: ReportSourceRequest, grant: ReportSourceGrant): Promise<void> {
  const scope = getDatabaseScopeRuntimeContext();
  if (!scope || scope.kind !== "tenant" || !grant || typeof grant.canRead !== "function") {
    throw new ReportSourceError("FORBIDDEN", "Authorized report tenant context required");
  }
  if (
    request.source === "manual-inputs" &&
    (request.companyIds.length !== 1 || request.companyIds[0] !== scope.companyId)
  )
    throw new ReportSourceError("FORBIDDEN", "Manual inputs require owning tenant");
  const allowed = new Set([
    scope.companyId,
    ...(scope.scopeMode === "authorized-companies" ? scope.authorizedCompanyIds : []),
  ]);
  for (const companyId of request.companyIds) {
    if (
      !allowed.has(companyId) ||
      (await grant.canRead(request.source, companyId, structuredClone(request))) !== true
    ) {
      throw new ReportSourceError("FORBIDDEN", "Report source permission denied");
    }
  }
}

export function parseReportSource(input: unknown): ReportSourceRequest {
  const parsed = reportSourceRequestSchema.safeParse(input);
  if (!parsed.success) throw new ReportSourceError("INVALID_REQUEST", "Invalid report source request");
  return parsed.data;
}

export function assertIndependentReportTransaction(): void {
  if (pinnedDbClient()) {
    throw new ReportSourceError("FORBIDDEN", "Report reads require an independent read-only transaction");
  }
}

/** Server-internal, authorized source execution within the caller's held transaction. */
export async function executeReportSource(
  tx: DbTransaction,
  request: ReportSourceRequest,
  checkpoint: () => void = () => {},
  pageSize?: number,
  maxBytes?: number
): Promise<ReportSourceResult> {
  const recordSource = RECORD_SOURCE_BY_ID.get(request.source);
  const descriptor =
    request.source === "account-statement"
      ? ACCOUNT_STATEMENT_DESCRIPTOR
      : request.source === "manual-inputs"
        ? MANUAL_INPUT_DESCRIPTOR
        : request.source === "account-balances"
          ? ACCOUNT_BALANCE_DESCRIPTOR
          : request.source === "account-fx-closing"
            ? FX_CLOSING_DESCRIPTOR
            : request.source === "intercompany-links"
              ? INTERCOMPANY_LINK_DESCRIPTOR
              : recordSource?.descriptor;
  if (!descriptor) throw new ReportSourceError("SOURCE_UNAVAILABLE", "Unsupported report source");
  const selectedCount =
    request.source === "intercompany-links"
      ? (request.recordIds?.length ?? 0)
      : (request.accountSelections?.length ??
        request.companyIds.reduce(
          (count, companyId) => count + (reportRecordIdsForCompany(request, companyId)?.length ?? 0),
          0
        ));
  if (selectedCount > request.maxRows) {
    throw new ReportSourceError("SOURCE_LIMIT", "Explicit selection exceeds report row budget");
  }
  const rows: ReportSourceRow[] = [];
  const emptyCompanyIds: number[] = [];
  let rowBytes = 0;
  for (const companyId of [...request.companyIds].sort((a, b) => a - b)) {
    checkpoint();
    const remaining = request.maxRows - rows.length;
    const companyRequest = {
      ...request,
      companyIds: [companyId],
      companyRecords: undefined,
      recordIds: reportRecordIdsForCompany(request, companyId),
    };
    const next =
      request.source === "account-statement"
        ? await readAccountStatement(tx, companyRequest, companyId, remaining)
        : request.source === "manual-inputs"
          ? await readManualInputs(tx, request, companyId, remaining, checkpoint)
          : request.source === "account-fx-closing"
            ? await readFxClosing(tx, request, companyId, checkpoint)
            : request.source === "intercompany-links"
              ? await readIntercompanyLinks(tx, request, companyId)
              : request.source === "account-balances"
                ? request.accountSelections
                  ? await readMixedAccountBalances(tx, request, companyId, checkpoint)
                  : await readAccountBalances(tx, companyRequest, companyId)
                : await readRecordSource(tx, recordSource!, companyRequest, companyId, remaining, {
                    pageSize,
                    checkpoint,
                    maxBytes: maxBytes === undefined ? undefined : maxBytes - rowBytes,
                  });
    checkpoint();
    if (next.length > remaining) throw new ReportSourceError("SOURCE_LIMIT", "Source exceeds report row budget");
    assertReportRows(next, descriptor, companyId);
    if (maxBytes !== undefined) {
      for (const row of next) {
        rowBytes += Buffer.byteLength(JSON.stringify(row), "utf8");
        if (rowBytes > maxBytes) {
          throw new ReportSourceError("SOURCE_LIMIT", "Source exceeds remaining report byte budget");
        }
      }
    }
    if (!next.length) emptyCompanyIds.push(companyId);
    rows.push(...next);
  }
  if (
    request.source === "intercompany-links" &&
    (rows.length !== request.recordIds?.length ||
      request.recordIds?.some((id) => rows.filter((row) => row.recordId === id).length !== 1))
  ) {
    throw new ReportSourceError("MISSING_RECORD", "Required authorized intercompany link unavailable");
  }
  return {
    source: request.source,
    companyIds: [...request.companyIds],
    columns: descriptor.columns.map((column) => ({ ...column })),
    basis: descriptor.basis,
    from: request.from ?? null,
    asOf: request.asOf ?? null,
    consistency: "single-read-transaction",
    rows,
    emptyCompanyIds,
  };
}

/** Compatibility entry point: one source, one read-only transaction. */
export async function readReportSource(input: unknown, grant: ReportSourceGrant): Promise<ReportSourceResult> {
  const request = parseReportSource(input);
  assertIndependentReportTransaction();
  await authorizeReportSource(request, grant);
  return db.transaction((tx) => executeReportSource(tx, request), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
