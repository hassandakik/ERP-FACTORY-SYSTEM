import {
  sanitizeAccountBalances,
  sanitizeNetPositionSummary,
  sanitizePartyBalances,
  sanitizeVoucherHistory,
} from "./sanitizeOfflineBalanceSnapshots";
import {
  sanitizeItemMarketAnalysis,
  sanitizeNetProfitStatement,
  sanitizeSalesComparison,
  sanitizeSupplierProfit,
} from "./sanitizeOfflineProfitSnapshots";
import {
  sanitizeLedgerMonthly,
  sanitizeLedgerPeriod,
  sanitizeLocationMovements,
  sanitizeSalesDetail,
  sanitizeSalesSummary,
  sanitizeStockInSales,
} from "./sanitizeOfflineTradeSnapshots";
import { pickEach, type OfflineSnapshotSanitizer, type Row } from "./sanitizeOfflineSnapshotShared";
import {
  sanitizeCombinedInventory,
  sanitizeOffloadItemSearch,
  sanitizeOpeningStockDetail,
  sanitizeOpeningStockSummary,
  sanitizePosCustomers,
  sanitizePosDaybook,
  sanitizePosPriceList,
  sanitizeStockTransferList,
} from "./sanitizeOfflineGoodsSnapshots";
import { offlineApi } from "@/lib/api/offlineEndpoints";

/** Each saved endpoint (an exact path or a path pattern) and the sanitizer that minimizes its response. */
const SANITIZERS: ReadonlyArray<readonly [string | RegExp, OfflineSnapshotSanitizer]> = [
  [offlineApi.offlineAccountBalances, sanitizeAccountBalances],
  [offlineApi.offlineCustomerBalances, sanitizePartyBalances],
  [offlineApi.offlineSupplierBalances, sanitizePartyBalances],
  [offlineApi.offlineVoucherHistory, sanitizeVoucherHistory],
  [offlineApi.salesComparison, sanitizeSalesComparison],
  [offlineApi.offlineNetPositionSummary, sanitizeNetPositionSummary],
  [offlineApi.netProfitStatement, sanitizeNetProfitStatement],
  [offlineApi.supplierProfitReport, sanitizeSupplierProfit],
  [offlineApi.offlineCombinedInventory, sanitizeCombinedInventory],
  [offlineApi.stockTransferList, sanitizeStockTransferList],
  [offlineApi.itemMarketAnalysis, sanitizeItemMarketAnalysis],
  [offlineApi.offloadItemSearch, sanitizeOffloadItemSearch],
  [offlineApi.posCustomers, sanitizePosCustomers],
  [offlineApi.posPriceList, sanitizePosPriceList],
  [offlineApi.vouchers, sanitizePosDaybook],
  [offlineApi.openingStockSummary, sanitizeOpeningStockSummary],
  [/^\/api\/reports\/opening-stock-summary\/\d+\/items$/, sanitizeOpeningStockDetail],
  [offlineApi.salesSummary, sanitizeSalesSummary],
  [offlineApi.offlineSalesSummary, sanitizeSalesSummary],
  [offlineApi.stockInSales, sanitizeStockInSales],
  [offlineApi.stockInSalesDetail, sanitizeSalesDetail],
  [/^\/api\/reports\/ledger-vouchers\/\d+\/\d{4}\/(?:[1-9]|1[0-2])$/, sanitizeLedgerPeriod],
  [/^\/api\/reports\/ledger-monthly-summary\/\d+$/, sanitizeLedgerMonthly],
  [/^\/api\/locations\/\d+\/stock-items\/\d+\/vouchers\/\d{4}\/(?:[1-9]|1[0-2])$/, sanitizeLocationMovements],
];

/** Fields kept from the prepared master-data directories. */
const DIRECTORY_KEYS = new Map<string, string[]>([
  [
    offlineApi.inventory,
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
  [offlineApi.locations, ["id", "code", "name", "city", "state", "country"]],
  [offlineApi.ledgerAccounts, ["id", "code", "name", "active"]],
  [offlineApi.suppliers, ["id", "code", "legalName", "active"]],
  [offlineApi.customers, ["id", "code", "legalName", "active"]],
  [offlineApi.containersActive, ["id", "containerNumber", "status", "importDate", "eta", "itemName"]],
]);

const inventoryValue = (path: string, value: unknown, fallback: number) =>
  path === offlineApi.inventory && Number.isSafeInteger(value) ? value : fallback;

/** Directory lists keep only their listed fields; any other response is saved unchanged. */
function sanitizeDirectory(path: string, parsed: unknown, body: string): string {
  const source = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" ? (parsed as Row).data : null;
  if (!Array.isArray(source)) return body;
  const keys = DIRECTORY_KEYS.get(path);
  if (!keys) return body;
  const data = pickEach(source, keys);
  if (Array.isArray(parsed)) return JSON.stringify(data);
  const record = parsed as Row;
  return JSON.stringify({
    ...record,
    data,
    total: inventoryValue(path, record.total, data.length),
    page: inventoryValue(path, record.page, 1),
    pageSize: inventoryValue(path, record.pageSize, data.length),
    totalPages: inventoryValue(path, record.totalPages, 1),
  });
}

/** Minimize sensitive business data before it is encrypted and persisted. */
export function sanitizeOfflineSnapshotBody(url: string, body: string, activeCompanyId?: number): string {
  const parsedUrl = new URL(url, "https://offline.invalid");
  const path = parsedUrl.pathname;
  const parsed: unknown = JSON.parse(body);
  const entry = SANITIZERS.find(([match]) => (typeof match === "string" ? match === path : match.test(path)));
  return entry ? entry[1]({ parsedUrl, path, parsed, activeCompanyId }) : sanitizeDirectory(path, parsed, body);
}
