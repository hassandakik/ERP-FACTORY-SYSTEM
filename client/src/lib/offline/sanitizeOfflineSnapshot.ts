import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import { isPlainObject, pickEach, type Row, type SnapshotSanitizer } from "./offlineSnapshotSanitizeShared";
import { financeSnapshotSanitizers } from "./sanitizeOfflineFinanceSnapshot";
import { reportSnapshotPatternSanitizers, reportSnapshotSanitizers } from "./sanitizeOfflineReportSnapshot";
import { stockSnapshotPatternSanitizers, stockSnapshotSanitizers } from "./sanitizeOfflineStockSnapshot";

/** Reviewed report responses, keyed by exact API path. */
const EXACT_SANITIZERS = new Map<string, SnapshotSanitizer>([
  ...financeSnapshotSanitizers,
  ...stockSnapshotSanitizers,
  ...reportSnapshotSanitizers,
]);
const PATTERN_SANITIZERS = [...stockSnapshotPatternSanitizers, ...reportSnapshotPatternSanitizers];

const PARTY_FIELDS = ["id", "code", "legalName", "active"];
/** Generic list endpoints keep only the columns their offline pages display. */
const LIST_FIELDS = new Map<string, readonly string[]>([
  [
    OFFLINE_API.inventory,
    [
      "inventoryId",
      "locationId",
      "locationName",
      "stockItemId",
      "stockItemCode",
      "stockItemName",
      "stockItemUom",
      "quantity",
      "stockGroupId",
      "stockGroupName",
      "categoryName",
    ],
  ],
  [OFFLINE_API.locations, ["id", "code", "name", "city", "state", "country"]],
  [OFFLINE_API.ledgerAccounts, ["id", "code", "name", "active"]],
  [OFFLINE_API.suppliers, PARTY_FIELDS],
  [OFFLINE_API.customers, PARTY_FIELDS],
  [OFFLINE_API.activeContainers, ["id", "containerNumber", "status", "importDate", "eta", "itemName"]],
]);

/** Minimize sensitive business data before it is encrypted and persisted. */
export function sanitizeOfflineSnapshotBody(url: string, body: string, activeCompanyId?: number): string {
  const parsedUrl = new URL(url, "https://offline.invalid");
  const path = parsedUrl.pathname;
  const parsed: unknown = JSON.parse(body);
  const sanitize = EXACT_SANITIZERS.get(path) ?? PATTERN_SANITIZERS.find(([pattern]) => pattern.test(path))?.[1];
  if (sanitize) return sanitize({ parsedUrl, path, parsed, activeCompanyId });
  return sanitizeOfflineListSnapshot(path, parsed, body);
}

/** The rows of a list response: the array itself, or its `data` array. */
function listRows(parsed: unknown): unknown[] | null {
  if (Array.isArray(parsed)) return parsed;
  const data = isPlainObject(parsed) ? parsed.data : undefined;
  return Array.isArray(data) ? data : null;
}

/** Only the paged inventory list keeps its own valid paging numbers. */
const pagingValue = (paged: boolean, value: unknown, fallback: number) =>
  paged && Number.isSafeInteger(value) ? value : fallback;

function sanitizeOfflineListSnapshot(path: string, parsed: unknown, body: string): string {
  const source = listRows(parsed);
  const keys = LIST_FIELDS.get(path);
  if (!source || !keys) return body;
  const data = pickEach(source, keys);
  if (Array.isArray(parsed)) return JSON.stringify(data);
  const record = parsed as Row;
  const paged = path === OFFLINE_API.inventory;
  return JSON.stringify({
    ...record,
    data,
    total: pagingValue(paged, record.total, data.length),
    page: pagingValue(paged, record.page, 1),
    pageSize: pagingValue(paged, record.pageSize, data.length),
    totalPages: pagingValue(paged, record.totalPages, 1),
  });
}
