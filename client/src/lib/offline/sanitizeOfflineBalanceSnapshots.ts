/** Sanitizers for the complete offline balance books and voucher history. */
import {
  hasOtherParams,
  objectRecord,
  pick,
  pickEachStrict,
  type Row,
  type SanitizeInput,
} from "./sanitizeOfflineSnapshotShared";

export function sanitizeAccountBalances({ parsedUrl, parsed, activeCompanyId }: SanitizeInput): string {
  const record = objectRecord(parsed, "OFFLINE_ACCOUNT_BALANCES_SHAPE");
  if (
    parsedUrl.search ||
    record.basisVersion !== "offline-account-balances-book-v1" ||
    record.companyId !== activeCompanyId ||
    record.complete !== true ||
    !Array.isArray(record.rows) ||
    record.rows.length > 10_000
  )
    throw new Error("OFFLINE_ACCOUNT_BALANCES_ROWS");
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyId: record.companyId,
    capturedAt: record.capturedAt,
    complete: true,
    rows: pickEachStrict(
      record.rows,
      ["accountId", "type", "code", "name", "balance", "balanceSide"],
      "OFFLINE_ACCOUNT_BALANCES_ROW"
    ),
    ...pick(record, ["asOfDate", "allPosted"]),
  });
}

export function sanitizePartyBalances({ parsedUrl, path, parsed, activeCompanyId }: SanitizeInput): string {
  const record = objectRecord(parsed, "OFFLINE_PARTY_BALANCES_SHAPE");
  const basisVersion = path.includes("customer-") ? "offline-customer-balances-v1" : "offline-supplier-balances-v1";
  if (
    parsedUrl.search ||
    record.basisVersion !== basisVersion ||
    record.companyId !== activeCompanyId ||
    record.complete !== true ||
    !Array.isArray(record.rows) ||
    record.rows.length > 10_000
  )
    throw new Error("OFFLINE_PARTY_BALANCES_SCOPE");
  return JSON.stringify({
    basisVersion,
    companyId: record.companyId,
    capturedAt: record.capturedAt,
    complete: true,
    rows: pickEachStrict(
      record.rows,
      ["id", "code", "legalName", "active", "balance", "balanceSide", "balanceBasis"],
      "OFFLINE_PARTY_BALANCES_ROW"
    ),
  });
}

function voucherHistoryInScope(parsedUrl: URL, record: Row, scope: Row | undefined, activeCompanyId?: number) {
  return (
    !hasOtherParams(parsedUrl, ["startDate", "endDate"]) &&
    record.basisVersion === "offline-voucher-history-v1" &&
    record.companyId === activeCompanyId &&
    record.complete === true &&
    !!scope &&
    scope.startDate === parsedUrl.searchParams.get("startDate") &&
    scope.endDate === parsedUrl.searchParams.get("endDate")
  );
}

export function sanitizeVoucherHistory({ parsedUrl, parsed, activeCompanyId }: SanitizeInput): string {
  const record = objectRecord(parsed, "OFFLINE_VOUCHER_HISTORY_SHAPE");
  const scope = record.scope as Row | undefined;
  if (
    !scope ||
    !voucherHistoryInScope(parsedUrl, record, scope, activeCompanyId) ||
    !Array.isArray(record.rows) ||
    record.rows.length > 5_000
  )
    throw new Error("OFFLINE_VOUCHER_HISTORY_SCOPE");
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyId: record.companyId,
    capturedAt: record.capturedAt,
    complete: true,
    scope: pick(scope, ["startDate", "endDate"]),
    rows: pickEachStrict(
      record.rows,
      [
        "id",
        "voucherNumber",
        "voucherType",
        "voucherDate",
        "optional",
        "totalAmount",
        "currency",
        "locationName",
        "createdAt",
      ],
      "OFFLINE_VOUCHER_HISTORY_ROW"
    ),
  });
}

export function sanitizeNetPositionSummary({ parsed, activeCompanyId }: SanitizeInput): string {
  const record = objectRecord(parsed, "OFFLINE_NET_POSITION_SHAPE");
  if (record.basisVersion !== "net-position-canonical-v3-3868") throw new Error("OFFLINE_NET_POSITION_STALE_BASIS");
  if (record.companyId !== activeCompanyId) throw new Error("OFFLINE_NET_POSITION_COMPANY_SCOPE");
  return JSON.stringify(
    pick(record, [
      "basisVersion",
      "companyId",
      "currency",
      "asOf",
      "forUsTotal",
      "onUsTotal",
      "netPosition",
      "netPositionLabel",
      "capturedAt",
    ])
  );
}
