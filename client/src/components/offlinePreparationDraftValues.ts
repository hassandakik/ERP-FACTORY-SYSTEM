import { getErrorDetails } from "@shared/errorUtils";
import { getAppDate } from "@/lib/queryClientGetAppDate";

/** Thrown by parseIds; offlinePreparationFailureDetail maps it to a translated message. */
export const OFFLINE_PREPARATION_IDS_INVALID = "OFFLINE_PREPARATION_IDS_INVALID";

/** The detail a failed offline preparation shows, with the ID refusal replaced by its translation. */
export function offlinePreparationFailureDetail(error: unknown, invalidIdsMessage: string): string {
  const message = getErrorDetails(error).optionalMessage;
  return message === OFFLINE_PREPARATION_IDS_INVALID ? invalidIdsMessage : message || "Unknown error";
}

export function parseIds(input: string) {
  if (!input.trim()) return [];
  const ids = input.split(",").map((value) => Number(value.trim()));
  if (ids.some((value) => !Number.isSafeInteger(value) || value <= 0) || new Set(ids).size !== ids.length)
    throw new Error(OFFLINE_PREPARATION_IDS_INVALID);
  return ids;
}

export function initialSupplierProfit() {
  return {
    enabled: false,
    supplierId: "",
    groupId: "",
    startDate: getAppDate(),
    endDate: getAppDate(),
    grouping: "daily" as "daily" | "monthly" | "yearly",
  };
}

export function initialSalesComparison() {
  return {
    enabled: false,
    companyCodes: "",
    startDate: getAppDate(),
    endDate: getAppDate(),
  };
}

export function initialSalesSummary() {
  return {
    enabled: false,
    startDate: getAppDate(),
    endDate: getAppDate(),
    grouping: "daily" as "daily" | "monthly" | "yearly",
    mergeView: false,
    profitFilter: "all" as "all" | "positive" | "negative",
    search: "",
    locationIds: "",
    stockGroupIds: "",
  };
}

export function serializeSalesPreparation({
  supplierProfit,
  salesComparison,
  salesSummary,
}: {
  supplierProfit: ReturnType<typeof initialSupplierProfit>;
  salesComparison: ReturnType<typeof initialSalesComparison>;
  salesSummary: ReturnType<typeof initialSalesSummary>;
}) {
  return {
    supplierProfit: supplierProfit.enabled
      ? {
          supplierId: Number(supplierProfit.supplierId),
          groupId: supplierProfit.groupId ? Number(supplierProfit.groupId) : null,
          startDate: supplierProfit.startDate,
          endDate: supplierProfit.endDate,
          grouping: supplierProfit.grouping,
        }
      : null,
    salesComparison: salesComparison.enabled
      ? {
          companyCodes: salesComparison.companyCodes
            .split(",")
            .map((code) => code.trim())
            .filter(Boolean),
          startDate: salesComparison.startDate,
          endDate: salesComparison.endDate,
        }
      : null,
    salesSummary: salesSummary.enabled
      ? {
          startDate: salesSummary.startDate,
          endDate: salesSummary.endDate,
          grouping: salesSummary.grouping,
          mergeView: salesSummary.mergeView,
          profitFilter: salesSummary.profitFilter,
          search: salesSummary.search,
          locationIds: parseIds(salesSummary.locationIds),
          stockGroupIds: parseIds(salesSummary.stockGroupIds),
        }
      : null,
  };
}

export function initialOpeningStock() {
  return { enabled: false, locationIds: "" };
}

export function initialTransferHistory() {
  return {
    enabled: false,
    startDate: getAppDate(),
    endDate: getAppDate(),
  };
}

export function initialStockInSales() {
  return {
    enabled: false,
    startDate: getAppDate(),
    endDate: getAppDate(),
    grouping: "daily" as "daily" | "monthly" | "yearly",
    locationIds: "",
    stockGroupIds: "",
    search: "",
  };
}

export function initialItemMarket() {
  return {
    enabled: false,
    startDate: getAppDate(),
    endDate: getAppDate(),
    stockGroupNames: "",
    search: "",
  };
}

export function serializeInventoryReportPreparation({
  openingStock,
  transferHistory,
  stockInSales,
  itemMarket,
}: {
  openingStock: ReturnType<typeof initialOpeningStock>;
  transferHistory: ReturnType<typeof initialTransferHistory>;
  stockInSales: ReturnType<typeof initialStockInSales>;
  itemMarket: ReturnType<typeof initialItemMarket>;
}) {
  return {
    openingStockLocationIds: openingStock.enabled ? parseIds(openingStock.locationIds) : null,
    transferHistory: transferHistory.enabled
      ? { startDate: transferHistory.startDate, endDate: transferHistory.endDate }
      : null,
    stockInSales: stockInSales.enabled
      ? {
          startDate: stockInSales.startDate,
          endDate: stockInSales.endDate,
          grouping: stockInSales.grouping,
          locationIds: parseIds(stockInSales.locationIds),
          stockGroupIds: parseIds(stockInSales.stockGroupIds),
          search: stockInSales.search,
        }
      : null,
    itemMarket: itemMarket.enabled
      ? {
          startDate: itemMarket.startDate,
          endDate: itemMarket.endDate,
          stockGroupNames: itemMarket.stockGroupNames
            .split(",")
            .map((name) => name.trim())
            .filter(Boolean),
          search: itemMarket.search,
        }
      : null,
  };
}

export function initialStockQueryPage() {
  return { enabled: false, page: "1", search: "" };
}

export function initialOffloadSearch() {
  return { enabled: false, query: "" };
}

export function initialLocationMovements() {
  return {
    enabled: false,
    locationId: "",
    stockItemId: "",
    year: String(new Date().getFullYear()),
    month: String(new Date().getMonth() + 1),
  };
}

export function initialLedgerMonthly() {
  return {
    enabled: false,
    accountId: "",
    year: String(new Date().getFullYear()),
  };
}

export function initialLedgerPeriod() {
  return {
    enabled: false,
    accountId: "",
    year: String(new Date().getFullYear()),
    month: String(new Date().getMonth() + 1),
  };
}

export function initialPosDaybook() {
  return { enabled: false, locationId: "", date: getAppDate() };
}

export function serializeDetailPreparation({
  stockQueryPage,
  offloadSearch,
  locationMovements,
  ledgerMonthly,
  ledgerPeriod,
  posDaybook,
}: {
  stockQueryPage: ReturnType<typeof initialStockQueryPage>;
  offloadSearch: ReturnType<typeof initialOffloadSearch>;
  locationMovements: ReturnType<typeof initialLocationMovements>;
  ledgerMonthly: ReturnType<typeof initialLedgerMonthly>;
  ledgerPeriod: ReturnType<typeof initialLedgerPeriod>;
  posDaybook: ReturnType<typeof initialPosDaybook>;
}) {
  return {
    stockQueryPage: stockQueryPage.enabled
      ? { page: Number(stockQueryPage.page), pageSize: 100 as const, search: stockQueryPage.search }
      : null,
    offloadSearch: offloadSearch.enabled ? offloadSearch.query.trim() : null,
    locationStockMovements: locationMovements.enabled
      ? {
          locationId: Number(locationMovements.locationId),
          stockItemId: Number(locationMovements.stockItemId),
          year: Number(locationMovements.year),
          month: Number(locationMovements.month),
        }
      : null,
    ledgerMonthly: ledgerMonthly.enabled
      ? { accountId: Number(ledgerMonthly.accountId), year: Number(ledgerMonthly.year) }
      : null,
    ledgerPeriod: ledgerPeriod.enabled
      ? {
          accountId: Number(ledgerPeriod.accountId),
          year: Number(ledgerPeriod.year),
          month: Number(ledgerPeriod.month),
        }
      : null,
    posDaybook: posDaybook.enabled ? { locationId: Number(posDaybook.locationId), date: posDaybook.date } : null,
  };
}
