import { isSnapshotRow, matchesSnapshotBasis, OfflineSnapshotError, pick, type Row } from "./offlineSnapshotFields";
import { offlineApi } from "@/lib/api/offlineEndpoints";
export function inventorySnapshot(parsedUrl: URL, parsed: unknown, activeCompanyId?: number): string | undefined {
  const path = parsedUrl.pathname;
  if (path === offlineApi.offlineCombinedInventory)
    return combinedInventorySnapshot(parsed, parsedUrl, activeCompanyId);
  if (path === offlineApi.stockTransferList) return stockTransfersSnapshot(parsed, parsedUrl);
  if (path === offlineApi.itemMarketAnalysis) return itemMarketSnapshot(parsed, parsedUrl, activeCompanyId);
  if (path === offlineApi.offloadItemSearch) return offloadSearchSnapshot(parsed);
  if (path === offlineApi.posCustomers) return posCustomersSnapshot(parsed);
  if (path === offlineApi.posPriceList) return priceListSnapshot(parsed);
  if (path === offlineApi.vouchers) return posDaybookSnapshot(parsed);
  if (path === offlineApi.openingStockSummary) return openingStockSnapshot(parsed, activeCompanyId);
  if (/^\/api\/reports\/opening-stock-summary\/\d+\/items$/.test(path))
    return openingStockItemsSnapshot(parsed, activeCompanyId);
  return undefined;
}

function combinedInventorySnapshot(parsed: unknown, parsedUrl: URL, activeCompanyId: number | undefined): string {
  if (parsedUrl.search || !isSnapshotRow(parsed)) throw new OfflineSnapshotError("OFFLINE_COMBINED_INVENTORY_SCOPE");
  const record = parsed as Row;
  if (
    !matchesSnapshotBasis(record, "combined-inventory-atomic-v1", activeCompanyId) ||
    !Array.isArray(record.locationIds) ||
    !Array.isArray(record.rows) ||
    record.rows.length > 5_000
  )
    throw new OfflineSnapshotError("OFFLINE_COMBINED_INVENTORY_SHAPE");
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyId: record.companyId,
    locationIds: record.locationIds,
    capturedAt: record.capturedAt,
    complete: true,
    rows: record.rows.map((value) =>
      value && typeof value === "object"
        ? pick(value as Row, [
            "stockItemId",
            "stockItemCode",
            "stockItemName",
            "stockGroupId",
            "stockGroupName",
            "inHandQty",
            "otwQty",
            "totalQty",
          ])
        : value
    ),
  });
}

function stockTransfersSnapshot(parsed: unknown, parsedUrl: URL): string {
  if (
    [...parsedUrl.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key)) ||
    !Array.isArray(parsed)
  )
    throw new OfflineSnapshotError("OFFLINE_STOCK_TRANSFER_HISTORY_SCOPE");
  return JSON.stringify(
    parsed.map((value) =>
      value && typeof value === "object"
        ? pick(value as Row, [
            "voucherNumber",
            "voucherDate",
            "inventoryApplied",
            "sourceLocationName",
            "destinationLocationName",
            "itemCount",
            "stockItemNames",
            "createdAt",
          ])
        : value
    )
  );
}

function itemMarketSnapshot(parsed: unknown, parsedUrl: URL, activeCompanyId: number | undefined): string {
  verifyItemMarketCompany(parsedUrl, activeCompanyId);
  const allowed = new Set(["startDate", "endDate", "search", "stockGroupNames", "companyIds"]);
  if ([...parsedUrl.searchParams.keys()].some((key) => !allowed.has(key)) || !isSnapshotRow(parsed))
    throw new OfflineSnapshotError("OFFLINE_ITEM_MARKET_SHAPE");
  const record = parsed as Row;
  if (
    !Array.isArray(record.rows) ||
    !Array.isArray(record.companySummaries) ||
    !record.summary ||
    typeof record.summary !== "object"
  )
    throw new OfflineSnapshotError("OFFLINE_ITEM_MARKET_ROWS");
  const scoped = (value: unknown) => value && typeof value === "object" && (value as Row).companyId === activeCompanyId;
  if (!record.rows.every(scoped) || !record.companySummaries.every(scoped))
    throw new OfflineSnapshotError("OFFLINE_ITEM_MARKET_RESPONSE_SCOPE");
  const metrics = ["itemCount", "importedQty", "soldQty", "revenue", "profit", "marginPct"];
  return JSON.stringify({
    rows: record.rows.map((value) =>
      pick(value as Row, [
        "companyId",
        "companyCode",
        "companyName",
        "code",
        "name",
        "stockGroupName",
        "importCount",
        "importedQty",
        "soldQty",
        "revenue",
        "profit",
        "avgSellingPrice",
        "profitPerUnit",
        "marginPct",
        "marketStatus",
      ])
    ),
    companySummaries: record.companySummaries.map((value) =>
      pick(value as Row, ["companyId", "companyCode", "companyName", ...metrics])
    ),
    summary: pick(record.summary as Row, metrics),
  });
}

function offloadSearchSnapshot(parsed: unknown): string {
  if (!Array.isArray(parsed)) throw new OfflineSnapshotError("OFFLINE_OFFLOAD_SEARCH_SHAPE");
  return JSON.stringify(
    parsed.map((value) =>
      value && typeof value === "object"
        ? pick(value as Row, ["itemName", "quantity", "rate", "lineTotal", "containerNumber", "offloadDate"])
        : value
    )
  );
}

function posCustomersSnapshot(parsed: unknown): string {
  if (!Array.isArray(parsed)) throw new OfflineSnapshotError("OFFLINE_POS_CUSTOMERS_SHAPE");
  return JSON.stringify(
    parsed.map((value) =>
      value && typeof value === "object" ? pick(value as Row, ["id", "legalName", "balance", "balanceSide"]) : value
    )
  );
}

function priceListSnapshot(parsed: unknown): string {
  if (!Array.isArray(parsed)) throw new OfflineSnapshotError("OFFLINE_POS_PRICE_LIST_SHAPE");
  return JSON.stringify(
    parsed.map((value) =>
      value && typeof value === "object"
        ? pick(value as Row, ["stockItemId", "code", "name", "stockGroupName", "sellingPrice", "quantity"])
        : value
    )
  );
}

function posDaybookSnapshot(parsed: unknown): string {
  if (!Array.isArray(parsed)) throw new OfflineSnapshotError("OFFLINE_POS_DAYBOOK_SHAPE");
  return JSON.stringify(
    parsed.map((value) =>
      value && typeof value === "object"
        ? pick(value as Row, [
            "voucherType",
            "voucherDate",
            "optional",
            "totalAmount",
            "currency",
            "nativeZmwTotal",
            "locationId",
            "locationName",
            "createdAt",
          ])
        : value
    )
  );
}

function openingStockSnapshot(parsed: unknown, activeCompanyId: number | undefined): string {
  if (!isSnapshotRow(parsed)) throw new OfflineSnapshotError("OFFLINE_OPENING_STOCK_SUMMARY_SHAPE");
  const record = parsed as Row;
  if (!Array.isArray(record.stockGroups)) throw new OfflineSnapshotError("OFFLINE_OPENING_STOCK_GROUPS");
  const offlineScope = openingStockScope(record, activeCompanyId);
  return JSON.stringify({
    stockGroups: record.stockGroups.map((value) =>
      value && typeof value === "object"
        ? {
            ...pick(value as Row, ["id", "code", "name", "itemCount"]),
            opening:
              (value as Row).opening && typeof (value as Row).opening === "object"
                ? pick((value as Row).opening as Row, ["quantity"])
                : null,
            closing:
              (value as Row).closing && typeof (value as Row).closing === "object"
                ? pick((value as Row).closing as Row, ["quantity"])
                : null,
          }
        : value
    ),
    filters: record.filters && typeof record.filters === "object" ? pick(record.filters as Row, ["locationId"]) : null,
    ...(offlineScope
      ? {
          offlineScope: pick(offlineScope, [
            "basisVersion",
            "companyId",
            "locationIds",
            "capturedAt",
            "revision",
            "complete",
          ]),
        }
      : {}),
  });
}

function openingStockItemsSnapshot(parsed: unknown, activeCompanyId: number | undefined): string {
  if (!isSnapshotRow(parsed)) throw new OfflineSnapshotError("OFFLINE_OPENING_STOCK_DETAIL_SHAPE");
  const record = parsed as Row;
  if (!Array.isArray(record.items)) throw new OfflineSnapshotError("OFFLINE_OPENING_STOCK_ITEMS");
  const offlineScope = openingStockScope(record, activeCompanyId);
  return JSON.stringify({
    stockGroup:
      record.stockGroup && typeof record.stockGroup === "object"
        ? pick(record.stockGroup as Row, ["id", "code", "name"])
        : null,
    items: record.items.map((value) =>
      value && typeof value === "object"
        ? {
            ...pick(value as Row, ["id", "code", "name", "uom"]),
            opening:
              (value as Row).opening && typeof (value as Row).opening === "object"
                ? pick((value as Row).opening as Row, ["quantity"])
                : null,
            closing:
              (value as Row).closing && typeof (value as Row).closing === "object"
                ? pick((value as Row).closing as Row, ["quantity"])
                : null,
          }
        : value
    ),
    ...(offlineScope
      ? {
          offlineScope: pick(offlineScope, [
            "basisVersion",
            "companyId",
            "locationIds",
            "capturedAt",
            "revision",
            "complete",
          ]),
        }
      : {}),
  });
}

function openingStockScope(record: Row, activeCompanyId: number | undefined) {
  const offlineScope = record.offlineScope as Row | null;
  if (
    offlineScope &&
    (offlineScope.basisVersion !== "opening-stock-atomic-v1" ||
      offlineScope.companyId !== activeCompanyId ||
      offlineScope.complete !== true ||
      typeof offlineScope.revision !== "string" ||
      !offlineScope.revision ||
      !Array.isArray(offlineScope.locationIds))
  )
    throw new OfflineSnapshotError("OFFLINE_OPENING_STOCK_SCOPE");
  return offlineScope;
}

function verifyItemMarketCompany(parsedUrl: URL, activeCompanyId: number | undefined) {
  const companyValues = parsedUrl.searchParams.getAll("companyIds");
  if (
    !Number.isSafeInteger(activeCompanyId) ||
    companyValues.length !== 1 ||
    companyValues[0] !== String(activeCompanyId)
  )
    throw new OfflineSnapshotError("OFFLINE_ITEM_MARKET_COMPANY_SCOPE");
}
