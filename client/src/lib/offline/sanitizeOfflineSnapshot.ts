import { pick, type Row } from "./offlineSnapshotFields";
import { financialSnapshot } from "./financialSnapshot";
import { inventorySnapshot } from "./inventorySnapshot";
import { salesAndLedgerSnapshot } from "./salesAndLedgerSnapshot";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
/** Minimize sensitive business data before it is encrypted and persisted. */
export function sanitizeOfflineSnapshotBody(url: string, body: string, activeCompanyId?: number): string {
  const parsedUrl = new URL(url, "https://offline.invalid");
  const path = parsedUrl.pathname;
  const parsed: unknown = JSON.parse(body);
  const sanitized =
    financialSnapshot(parsedUrl, parsed, activeCompanyId) ??
    inventorySnapshot(parsedUrl, parsed, activeCompanyId) ??
    salesAndLedgerSnapshot(parsedUrl, parsed);
  if (sanitized !== undefined) return sanitized;
  const source = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as Row).data)
      ? (parsed as Row).data
      : null;
  if (!Array.isArray(source)) return body;
  const keys =
    path === OFFLINE_API.inventory
      ? [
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
        ]
      : path === OFFLINE_API.locations
        ? ["id", "code", "name", "city", "state", "country"]
        : path === OFFLINE_API.ledgerAccounts
          ? ["id", "code", "name", "active"]
          : path === OFFLINE_API.suppliers || path === OFFLINE_API.customers
            ? ["id", "code", "legalName", "active"]
            : path === OFFLINE_API.activeContainers
              ? ["id", "containerNumber", "status", "importDate", "eta", "itemName"]
              : null;
  if (!keys) return body;
  const data = source.map((value) => (value && typeof value === "object" ? pick(value as Row, keys) : value));
  if (Array.isArray(parsed)) return JSON.stringify(data);
  const record = parsed as Row;
  return JSON.stringify({
    ...record,
    data,
    total: path === OFFLINE_API.inventory && Number.isSafeInteger(record.total) ? record.total : data.length,
    page: path === OFFLINE_API.inventory && Number.isSafeInteger(record.page) ? record.page : 1,
    pageSize: path === OFFLINE_API.inventory && Number.isSafeInteger(record.pageSize) ? record.pageSize : data.length,
    totalPages: path === OFFLINE_API.inventory && Number.isSafeInteger(record.totalPages) ? record.totalPages : 1,
  });
}
