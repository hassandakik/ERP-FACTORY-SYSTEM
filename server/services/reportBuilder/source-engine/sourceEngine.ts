import { db, type DbTransaction } from "../../../db";
import { pinnedDbClient } from "../../../lib/pinnedDbClient";
import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import {
  reportSourceRequestSchema,
  reportRecordIdsForCompany,
  REPORT_ACCOUNT_KINDS,
  ReportSourceError,
  type ReportAccountKind,
  type ReportSourceColumn,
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
import { chargeRowBytes, readRecordSource } from "./readRecordSource";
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

// Account-keyed sources identify a row by account kind and record id together.
const ACCOUNT_KIND_SOURCES: ReadonlySet<ReportSourceId> = new Set<ReportSourceId>([
  "account-balances",
  "account-fx-closing",
]);
const DECIMAL_TEXT = /^-?\d+(\.\d+)?$/;

function isValidColumnValue(value: ReportSourceRow[string], column: ReportSourceColumn): boolean {
  if (value === null) return column.nullable;
  if (column.type === "integer") return typeof value === "number" && Number.isSafeInteger(value);
  if (column.type === "boolean") return typeof value === "boolean";
  return typeof value === "string" && (column.type !== "decimal" || DECIMAL_TEXT.test(value));
}

function assertScopedRowIdentity(
  row: ReportSourceRow,
  companyId: number,
  accountKinds: boolean,
  seen: Set<string>
): void {
  const identity = accountKinds ? String(row.kind) + ":" + row.recordId : String(row.recordId);
  if (row.companyId !== companyId || !Number.isSafeInteger(row.recordId) || row.recordId <= 0 || seen.has(identity)) {
    throw new ReportSourceError("SOURCE_CONTRACT", "Invalid or duplicate scoped source identity");
  }
  if (accountKinds && !REPORT_ACCOUNT_KINDS.includes(row.kind as ReportAccountKind)) {
    throw new ReportSourceError("SOURCE_CONTRACT", "Invalid account kind");
  }
  seen.add(identity);
}

function assertRowFields(row: ReportSourceRow, descriptor: ReportSourceDescriptor, keys: ReadonlySet<string>): void {
  if (Object.keys(row).some((key) => !keys.has(key))) {
    throw new ReportSourceError("SOURCE_CONTRACT", "Unexpected source field");
  }
  for (const column of descriptor.columns) {
    if (!isValidColumnValue(row[column.key], column)) {
      throw new ReportSourceError("SOURCE_CONTRACT", "Invalid source field value");
    }
  }
}

export function assertReportRows(
  rows: readonly ReportSourceRow[],
  descriptor: ReportSourceDescriptor,
  companyId: number
): void {
  const seen = new Set<string>();
  const keys = new Set(descriptor.columns.map((column) => column.key));
  const accountKinds = ACCOUNT_KIND_SOURCES.has(descriptor.id);
  for (const row of rows) {
    assertScopedRowIdentity(row, companyId, accountKinds, seen);
    assertRowFields(row, descriptor, keys);
  }
}

function requireTenantScope(grant: ReportSourceGrant) {
  const scope = getDatabaseScopeRuntimeContext();
  if (!scope || scope.kind !== "tenant" || !grant || typeof grant.canRead !== "function") {
    throw new ReportSourceError("FORBIDDEN", "Authorized report tenant context required");
  }
  return scope;
}

export async function authorizeReportSource(request: ReportSourceRequest, grant: ReportSourceGrant): Promise<void> {
  const scope = requireTenantScope(grant);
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

const BUILT_IN_DESCRIPTORS: ReadonlyMap<ReportSourceId, ReportSourceDescriptor> = new Map<
  ReportSourceId,
  ReportSourceDescriptor
>([
  ["account-statement", ACCOUNT_STATEMENT_DESCRIPTOR],
  ["manual-inputs", MANUAL_INPUT_DESCRIPTOR],
  ["account-balances", ACCOUNT_BALANCE_DESCRIPTOR],
  ["account-fx-closing", FX_CLOSING_DESCRIPTOR],
  ["intercompany-links", INTERCOMPANY_LINK_DESCRIPTOR],
]);

function explicitSelectionCount(request: ReportSourceRequest): number {
  if (request.source === "intercompany-links") return request.recordIds?.length ?? 0;
  return (
    request.accountSelections?.length ??
    request.companyIds.reduce(
      (count, companyId) => count + (reportRecordIdsForCompany(request, companyId)?.length ?? 0),
      0
    )
  );
}

interface CompanySourceRead {
  tx: DbTransaction;
  request: ReportSourceRequest;
  companyId: number;
  remaining: number;
  checkpoint: () => void;
  pageSize?: number;
  remainingBytes?: number;
}

/** One company per read; the request is narrowed to that company's explicit records. */
async function readCompanyRows(read: CompanySourceRead): Promise<ReportSourceRow[]> {
  const { tx, request, companyId, remaining, checkpoint } = read;
  const companyRequest = {
    ...request,
    companyIds: [companyId],
    companyRecords: undefined,
    recordIds: reportRecordIdsForCompany(request, companyId),
  };
  switch (request.source) {
    case "account-statement":
      return readAccountStatement(tx, companyRequest, companyId, remaining);
    case "manual-inputs":
      return readManualInputs(tx, request, companyId, remaining, checkpoint);
    case "account-fx-closing":
      return readFxClosing(tx, request, companyId, checkpoint);
    case "intercompany-links":
      return readIntercompanyLinks(tx, request, companyId);
    case "account-balances":
      return request.accountSelections
        ? readMixedAccountBalances(tx, request, companyId, checkpoint)
        : readAccountBalances(tx, companyRequest, companyId);
  }
  const recordSource = RECORD_SOURCE_BY_ID.get(request.source);
  if (!recordSource) throw new ReportSourceError("SOURCE_UNAVAILABLE", "Unsupported report source");
  return readRecordSource(tx, recordSource, companyRequest, companyId, {
    remaining,
    pageSize: read.pageSize,
    checkpoint,
    maxBytes: read.remainingBytes,
  });
}

function assertIntercompanyLinksComplete(request: ReportSourceRequest, rows: readonly ReportSourceRow[]): void {
  if (
    request.source === "intercompany-links" &&
    (rows.length !== request.recordIds?.length ||
      request.recordIds?.some((id) => rows.filter((row) => row.recordId === id).length !== 1))
  ) {
    throw new ReportSourceError("MISSING_RECORD", "Required authorized intercompany link unavailable");
  }
}

/** Server-internal, authorized source execution within the caller's held transaction. */
export async function executeReportSource(
  tx: DbTransaction,
  request: ReportSourceRequest,
  checkpoint: () => void = () => {
    // Callers without a cancellation or budget check pass no checkpoint.
  },
  pageSize?: number,
  maxBytes?: number
): Promise<ReportSourceResult> {
  const descriptor = BUILT_IN_DESCRIPTORS.get(request.source) ?? RECORD_SOURCE_BY_ID.get(request.source)?.descriptor;
  if (!descriptor) throw new ReportSourceError("SOURCE_UNAVAILABLE", "Unsupported report source");
  if (explicitSelectionCount(request) > request.maxRows) {
    throw new ReportSourceError("SOURCE_LIMIT", "Explicit selection exceeds report row budget");
  }
  const rows: ReportSourceRow[] = [];
  const emptyCompanyIds: number[] = [];
  let rowBytes = 0;
  for (const companyId of [...request.companyIds].sort((a, b) => a - b)) {
    checkpoint();
    const remaining = request.maxRows - rows.length;
    const next = await readCompanyRows({
      tx,
      request,
      companyId,
      remaining,
      checkpoint,
      pageSize,
      remainingBytes: maxBytes === undefined ? undefined : maxBytes - rowBytes,
    });
    checkpoint();
    if (next.length > remaining) throw new ReportSourceError("SOURCE_LIMIT", "Source exceeds report row budget");
    assertReportRows(next, descriptor, companyId);
    rowBytes = chargeRowBytes(next, rowBytes, maxBytes);
    if (!next.length) emptyCompanyIds.push(companyId);
    rows.push(...next);
  }
  assertIntercompanyLinksComplete(request, rows);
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
