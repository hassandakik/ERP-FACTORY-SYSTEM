import { loadOfflinePreparationSelections } from "./offlinePreparationSelections";
import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import { offlineApi } from "@/lib/api/offlineEndpoints";

export type Spec = {
  key: string;
  page: string;
  url: string;
  sourceUrl?: string;
  maxRows: number;
  shape?:
    | "array"
    | "combined"
    | "netPosition"
    | "netProfit"
    | "supplierProfit"
    | "salesComparison"
    | "salesSummary"
    | "transferHistory"
    | "stockInSales"
    | "itemMarket"
    | "stockQueryPage"
    | "offloadSearch"
    | "locationStockMovements"
    | "ledgerMonthly"
    | "ledgerPeriod"
    | "posDaybook";
};

export function specs(actor: OfflineReadActor): Spec[][] {
  const selected = loadOfflinePreparationSelections(actor)?.singleCapture;
  if (!selected) return [];
  const result: Spec[][] = [];
  if (selected.containers)
    result.push([{ key: "containers", page: "/containers", url: offlineApi.containersActive, maxRows: 1_000 }]);
  if (selected.accounts)
    result.push([{ key: "accounts", page: "/accounts", url: offlineApi.ledgerAccounts, maxRows: 10_000 }]);
  if (selected.parties)
    result.push([
      { key: "suppliers", page: "/parties", url: offlineApi.suppliers, maxRows: 10_000 },
      { key: "customers", page: "/parties", url: offlineApi.customers, maxRows: 10_000 },
    ]);
  if (selected.posCustomers)
    result.push([{ key: "posCustomers", page: "/pos-customers", url: offlineApi.posCustomers, maxRows: 100_000 }]);
  if (selected.priceListLocationId)
    result.push([
      {
        key: "priceList",
        page: "/pos-price-list",
        url: `${offlineApi.posPriceList}?locationId=${selected.priceListLocationId}`,
        maxRows: 100_000,
      },
    ]);
  if (selected.combinedInventory)
    result.push([
      {
        key: "combinedInventory",
        page: "/inventory",
        url: offlineApi.offlineCombinedInventory,
        maxRows: 5_000,
        shape: "combined",
      },
    ]);
  if (selected.netPositionToDate)
    result.push([
      {
        key: "netPosition",
        page: "/net-position-details",
        url: `${offlineApi.offlineNetPositionSummary}?currency=USD&toDate=${selected.netPositionToDate}`,
        maxRows: 1,
        shape: "netPosition",
      },
    ]);
  if (selected.netProfitStartDate && selected.netProfitEndDate)
    result.push([
      {
        key: "netProfit",
        page: "/net-profit-report",
        url: `${offlineApi.netProfitStatement}?startDate=${selected.netProfitStartDate}&endDate=${selected.netProfitEndDate}`,
        maxRows: 1,
        shape: "netProfit",
      },
    ]);
  if (selected.supplierProfit) {
    const value = selected.supplierProfit;
    const query = new URLSearchParams({
      supplierId: String(value.supplierId),
      startDate: value.startDate,
      endDate: value.endDate,
      grouping: value.grouping,
    });
    if (value.groupId) query.set("groupId", String(value.groupId));
    result.push([
      {
        key: "supplierProfit",
        page: "/supplier-profit-reconciliation",
        url: `${offlineApi.supplierProfitReport}?${query}`,
        maxRows: 10_000,
        shape: "supplierProfit",
      },
    ]);
  }
  if (selected.salesComparison) {
    const value = selected.salesComparison;
    const query = new URLSearchParams({
      offlineScope: "exact-v1",
      companyFilter: value.companyCodes.join(","),
      startDate: value.startDate,
      endDate: value.endDate,
    });
    result.push([
      {
        key: "salesComparison",
        page: "/sales-report/comparison",
        url: `${offlineApi.salesComparison}?${query}`,
        maxRows: 10_000,
        shape: "salesComparison",
      },
    ]);
  }
  if (selected.salesSummary) {
    const value = selected.salesSummary;
    const query = new URLSearchParams({
      startDate: value.startDate,
      endDate: value.endDate,
      grouping: value.grouping,
      mergeView: String(value.mergeView),
      profitFilter: value.profitFilter,
    });
    if (value.search) query.set("search", value.search);
    if (value.locationIds.length) query.set("locationIds", value.locationIds.join(","));
    if (value.stockGroupIds.length) query.set("stockGroupIds", value.stockGroupIds.join(","));
    result.push([
      {
        key: "salesSummary",
        page: "/sales-report",
        url: `${offlineApi.offlineSalesSummary}?${query}`,
        maxRows: 10_000,
        shape: "salesSummary",
      },
    ]);
  }
  if (selected.transferHistory) {
    const query = new URLSearchParams({
      startDate: selected.transferHistory.startDate,
      endDate: selected.transferHistory.endDate,
    });
    result.push([
      {
        key: "transferHistory",
        page: "/sales-tools?tab=transfers",
        url: `${offlineApi.stockTransferList}?${query}`,
        maxRows: 5_000,
        shape: "transferHistory",
      },
    ]);
  }
  if (selected.stockInSales) {
    const value = selected.stockInSales;
    const query = new URLSearchParams({
      startDate: value.startDate,
      endDate: value.endDate,
      grouping: value.grouping,
      profitFilter: "all",
    });
    if (value.locationIds.length) query.set("locationIds", value.locationIds.join(","));
    if (value.stockGroupIds.length) query.set("stockGroupIds", value.stockGroupIds.join(","));
    if (value.search) query.set("search", value.search);
    result.push([
      {
        key: "stockInSales",
        page: "/stock-in-sales-report",
        url: `${offlineApi.stockInSales}?${query}`,
        maxRows: 10_000,
        shape: "stockInSales",
      },
    ]);
  }
  if (selected.itemMarket) {
    const value = selected.itemMarket;
    const query = new URLSearchParams({
      startDate: value.startDate,
      endDate: value.endDate,
      companyIds: String(actor.companyId),
    });
    if (value.search) query.set("search", value.search);
    if (value.stockGroupNames.length) query.set("stockGroupNames", value.stockGroupNames.join(","));
    result.push([
      {
        key: "itemMarket",
        page: "/item-market-analysis",
        url: `${offlineApi.itemMarketAnalysis}?${query}`,
        maxRows: 10_000,
        shape: "itemMarket",
      },
    ]);
  }
  if (selected.stockQueryPage) {
    const value = selected.stockQueryPage;
    const query = new URLSearchParams({ page: String(value.page), pageSize: String(value.pageSize) });
    if (value.search) query.set("search", value.search);
    result.push([
      {
        key: "stockQueryPage",
        page: "/stock",
        url: `${offlineApi.stockQueryDirectory}?${query}`,
        sourceUrl: `${offlineApi.offlineStockQueryPage}?${query}`,
        maxRows: value.pageSize,
        shape: "stockQueryPage",
      },
    ]);
  }
  if (selected.offloadSearch) {
    const query = new URLSearchParams({ q: selected.offloadSearch });
    result.push([
      {
        key: "offloadSearch",
        page: "/stock",
        url: `${offlineApi.offloadItemSearch}?${query}`,
        sourceUrl: `${offlineApi.offlineOffloadSearch}?${query}`,
        maxRows: 5_000,
        shape: "offloadSearch",
      },
    ]);
  }
  if (selected.locationStockMovements) {
    const value = selected.locationStockMovements;
    const startDate = `${value.year}-${String(value.month).padStart(2, "0")}-01`;
    const endDate = new Date(Date.UTC(value.year, value.month, 0)).toISOString().slice(0, 10);
    const normalQuery = new URLSearchParams({ startDate, endDate });
    const path = `${value.locationId}/stock-items/${value.stockItemId}/vouchers/${value.year}/${value.month}`;
    result.push([
      {
        key: "locationStockMovements",
        page: `/locations/${path}`,
        url: `${offlineApi.locations}/${path}?${normalQuery}`,
        sourceUrl: `${offlineApi.offlineLocationStockMovements}/${path}`,
        maxRows: 20_000,
        shape: "locationStockMovements",
      },
    ]);
  }
  if (selected.ledgerMonthly) {
    const { accountId, year } = selected.ledgerMonthly;
    const query = new URLSearchParams({ startDate: `${year}-01-01`, endDate: `${year}-12-31` });
    result.push([
      {
        key: "ledgerMonthly",
        page: `/ledger-monthly/${accountId}`,
        url: `${offlineApi.ledgerMonthlySummary}/${accountId}?${query}`,
        sourceUrl: `${offlineApi.offlineLedgerMonthlySummary}/${accountId}?${query}`,
        maxRows: 12,
        shape: "ledgerMonthly",
      },
    ]);
  }
  if (selected.ledgerPeriod) {
    const { accountId, year, month } = selected.ledgerPeriod;
    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDate = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    const query = new URLSearchParams({ startDate, endDate });
    const path = `${accountId}/${year}/${month}`;
    result.push([
      {
        key: "ledgerPeriod",
        page: `/ledger-vouchers/${path}`,
        url: `${offlineApi.ledgerVouchers}/${path}?${query}`,
        sourceUrl: `${offlineApi.offlineLedgerPeriodSummary}/${path}?${query}`,
        maxRows: 1,
        shape: "ledgerPeriod",
      },
    ]);
  }
  if (selected.posDaybook) {
    const { locationId, date } = selected.posDaybook;
    const normalQuery = new URLSearchParams({ startDate: date, endDate: date, locationId: String(locationId) });
    const sourceQuery = new URLSearchParams({ date, locationId: String(locationId) });
    result.push([
      {
        key: "posDaybook",
        page: "/pos-daybook",
        url: `${offlineApi.vouchers}?${normalQuery}`,
        sourceUrl: `${offlineApi.offlinePosDaybook}?${sourceQuery}`,
        maxRows: 20_000,
        shape: "posDaybook",
      },
    ]);
  }
  return result;
}
