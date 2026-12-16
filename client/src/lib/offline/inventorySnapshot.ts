import { pick, type Row } from "./offlineSnapshotFields";
export function inventorySnapshot(parsedUrl: URL, parsed: unknown, activeCompanyId?: number): string | undefined {
  const path = parsedUrl.pathname;
  if (path === "/api/offline-reports/combined-inventory") {
    if (parsedUrl.search || !parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error("OFFLINE_COMBINED_INVENTORY_SCOPE");
    const record = parsed as Row;
    if (
      record.basisVersion !== "combined-inventory-atomic-v1" ||
      record.companyId !== activeCompanyId ||
      record.complete !== true ||
      !Array.isArray(record.locationIds) ||
      !Array.isArray(record.rows) ||
      record.rows.length > 5_000
    )
      throw new Error("OFFLINE_COMBINED_INVENTORY_SHAPE");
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
  if (path === "/api/stock-transfers/list") {
    if (
      [...parsedUrl.searchParams.keys()].some((key) => !["startDate", "endDate"].includes(key)) ||
      !Array.isArray(parsed)
    )
      throw new Error("OFFLINE_STOCK_TRANSFER_HISTORY_SCOPE");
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
  if (path === "/api/reports/item-market-analysis") {
    const companyValues = parsedUrl.searchParams.getAll("companyIds");
    if (
      !Number.isSafeInteger(activeCompanyId) ||
      companyValues.length !== 1 ||
      companyValues[0] !== String(activeCompanyId)
    )
      throw new Error("OFFLINE_ITEM_MARKET_COMPANY_SCOPE");
    const allowed = new Set(["startDate", "endDate", "search", "stockGroupNames", "companyIds"]);
    if (
      [...parsedUrl.searchParams.keys()].some((key) => !allowed.has(key)) ||
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    )
      throw new Error("OFFLINE_ITEM_MARKET_SHAPE");
    const record = parsed as Row;
    if (
      !Array.isArray(record.rows) ||
      !Array.isArray(record.companySummaries) ||
      !record.summary ||
      typeof record.summary !== "object"
    )
      throw new Error("OFFLINE_ITEM_MARKET_ROWS");
    const scoped = (value: unknown) =>
      value && typeof value === "object" && (value as Row).companyId === activeCompanyId;
    if (!record.rows.every(scoped) || !record.companySummaries.every(scoped))
      throw new Error("OFFLINE_ITEM_MARKET_RESPONSE_SCOPE");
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
  if (path === "/api/offload-item-search") {
    if (!Array.isArray(parsed)) throw new Error("OFFLINE_OFFLOAD_SEARCH_SHAPE");
    return JSON.stringify(
      parsed.map((value) =>
        value && typeof value === "object"
          ? pick(value as Row, ["itemName", "quantity", "rate", "lineTotal", "containerNumber", "offloadDate"])
          : value
      )
    );
  }
  if (path === "/api/pos/customers") {
    if (!Array.isArray(parsed)) throw new Error("OFFLINE_POS_CUSTOMERS_SHAPE");
    return JSON.stringify(
      parsed.map((value) =>
        value && typeof value === "object" ? pick(value as Row, ["id", "legalName", "balance", "balanceSide"]) : value
      )
    );
  }
  if (path === "/api/pos/price-list") {
    if (!Array.isArray(parsed)) throw new Error("OFFLINE_POS_PRICE_LIST_SHAPE");
    return JSON.stringify(
      parsed.map((value) =>
        value && typeof value === "object"
          ? pick(value as Row, ["stockItemId", "code", "name", "stockGroupName", "sellingPrice", "quantity"])
          : value
      )
    );
  }
  if (path === "/api/vouchers") {
    if (!Array.isArray(parsed)) throw new Error("OFFLINE_POS_DAYBOOK_SHAPE");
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
  if (path === "/api/reports/opening-stock-summary") {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error("OFFLINE_OPENING_STOCK_SUMMARY_SHAPE");
    const record = parsed as Row;
    if (!Array.isArray(record.stockGroups)) throw new Error("OFFLINE_OPENING_STOCK_GROUPS");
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
      throw new Error("OFFLINE_OPENING_STOCK_SCOPE");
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
      filters:
        record.filters && typeof record.filters === "object" ? pick(record.filters as Row, ["locationId"]) : null,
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
  if (/^\/api\/reports\/opening-stock-summary\/\d+\/items$/.test(path)) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error("OFFLINE_OPENING_STOCK_DETAIL_SHAPE");
    const record = parsed as Row;
    if (!Array.isArray(record.items)) throw new Error("OFFLINE_OPENING_STOCK_ITEMS");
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
      throw new Error("OFFLINE_OPENING_STOCK_SCOPE");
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
  return undefined;
}
