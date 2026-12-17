import { loadOfflinePreparationSelections, type OfflinePreparationSelections } from "./offlinePreparationSelections";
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

type Selected = OfflinePreparationSelections["singleCapture"];
/** One reviewed capture group, or null when it is not selected. */
type Builder = (selected: Selected, actor: OfflineReadActor) => Spec[] | null;

/** First and last calendar day of a month as YYYY-MM-DD. */
function monthRange(year: number, month: number) {
  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const endDate = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { startDate, endDate };
}

const containers: Builder = (selected) =>
  selected.containers
    ? [{ key: "containers", page: "/containers", url: offlineApi.containersActive, maxRows: 1_000 }]
    : null;

const accounts: Builder = (selected) =>
  selected.accounts ? [{ key: "accounts", page: "/accounts", url: offlineApi.ledgerAccounts, maxRows: 10_000 }] : null;

const parties: Builder = (selected) =>
  selected.parties
    ? [
        { key: "suppliers", page: "/parties", url: offlineApi.suppliers, maxRows: 10_000 },
        { key: "customers", page: "/parties", url: offlineApi.customers, maxRows: 10_000 },
      ]
    : null;

const posCustomers: Builder = (selected) =>
  selected.posCustomers
    ? [{ key: "posCustomers", page: "/pos-customers", url: offlineApi.posCustomers, maxRows: 100_000 }]
    : null;

const priceList: Builder = (selected) =>
  selected.priceListLocationId
    ? [
        {
          key: "priceList",
          page: "/pos-price-list",
          url: `${offlineApi.posPriceList}?locationId=${selected.priceListLocationId}`,
          maxRows: 100_000,
        },
      ]
    : null;

const combinedInventory: Builder = (selected) =>
  selected.combinedInventory
    ? [
        {
          key: "combinedInventory",
          page: "/inventory",
          url: offlineApi.offlineCombinedInventory,
          maxRows: 5_000,
          shape: "combined",
        },
      ]
    : null;

const netPosition: Builder = (selected) =>
  selected.netPositionToDate
    ? [
        {
          key: "netPosition",
          page: "/net-position-details",
          url: `${offlineApi.offlineNetPositionSummary}?currency=USD&toDate=${selected.netPositionToDate}`,
          maxRows: 1,
          shape: "netPosition",
        },
      ]
    : null;

const netProfit: Builder = (selected) =>
  selected.netProfitStartDate && selected.netProfitEndDate
    ? [
        {
          key: "netProfit",
          page: "/net-profit-report",
          url: `${offlineApi.netProfitStatement}?startDate=${selected.netProfitStartDate}&endDate=${selected.netProfitEndDate}`,
          maxRows: 1,
          shape: "netProfit",
        },
      ]
    : null;

const supplierProfit: Builder = (selected) => {
  const value = selected.supplierProfit;
  if (!value) return null;
  const query = new URLSearchParams({
    supplierId: String(value.supplierId),
    startDate: value.startDate,
    endDate: value.endDate,
    grouping: value.grouping,
  });
  if (value.groupId) query.set("groupId", String(value.groupId));
  return [
    {
      key: "supplierProfit",
      page: "/supplier-profit-reconciliation",
      url: `${offlineApi.supplierProfitReport}?${query}`,
      maxRows: 10_000,
      shape: "supplierProfit",
    },
  ];
};

const salesComparison: Builder = (selected) => {
  const value = selected.salesComparison;
  if (!value) return null;
  const query = new URLSearchParams({
    offlineScope: "exact-v1",
    companyFilter: value.companyCodes.join(","),
    startDate: value.startDate,
    endDate: value.endDate,
  });
  return [
    {
      key: "salesComparison",
      page: "/sales-report/comparison",
      url: `${offlineApi.salesComparison}?${query}`,
      maxRows: 10_000,
      shape: "salesComparison",
    },
  ];
};

const salesSummary: Builder = (selected) => {
  const value = selected.salesSummary;
  if (!value) return null;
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
  return [
    {
      key: "salesSummary",
      page: "/sales-report",
      url: `${offlineApi.offlineSalesSummary}?${query}`,
      maxRows: 10_000,
      shape: "salesSummary",
    },
  ];
};

const transferHistory: Builder = (selected) => {
  if (!selected.transferHistory) return null;
  const query = new URLSearchParams({
    startDate: selected.transferHistory.startDate,
    endDate: selected.transferHistory.endDate,
  });
  return [
    {
      key: "transferHistory",
      page: "/sales-tools?tab=transfers",
      url: `${offlineApi.stockTransferList}?${query}`,
      maxRows: 5_000,
      shape: "transferHistory",
    },
  ];
};

const stockInSales: Builder = (selected) => {
  const value = selected.stockInSales;
  if (!value) return null;
  const query = new URLSearchParams({
    startDate: value.startDate,
    endDate: value.endDate,
    grouping: value.grouping,
    profitFilter: "all",
  });
  if (value.locationIds.length) query.set("locationIds", value.locationIds.join(","));
  if (value.stockGroupIds.length) query.set("stockGroupIds", value.stockGroupIds.join(","));
  if (value.search) query.set("search", value.search);
  return [
    {
      key: "stockInSales",
      page: "/stock-in-sales-report",
      url: `${offlineApi.stockInSales}?${query}`,
      maxRows: 10_000,
      shape: "stockInSales",
    },
  ];
};

const itemMarket: Builder = (selected, actor) => {
  const value = selected.itemMarket;
  if (!value) return null;
  const query = new URLSearchParams({
    startDate: value.startDate,
    endDate: value.endDate,
    companyIds: String(actor.companyId),
  });
  if (value.search) query.set("search", value.search);
  if (value.stockGroupNames.length) query.set("stockGroupNames", value.stockGroupNames.join(","));
  return [
    {
      key: "itemMarket",
      page: "/item-market-analysis",
      url: `${offlineApi.itemMarketAnalysis}?${query}`,
      maxRows: 10_000,
      shape: "itemMarket",
    },
  ];
};

const stockQueryPage: Builder = (selected) => {
  const value = selected.stockQueryPage;
  if (!value) return null;
  const query = new URLSearchParams({ page: String(value.page), pageSize: String(value.pageSize) });
  if (value.search) query.set("search", value.search);
  return [
    {
      key: "stockQueryPage",
      page: "/stock",
      url: `${offlineApi.stockQueryDirectory}?${query}`,
      sourceUrl: `${offlineApi.offlineStockQueryPage}?${query}`,
      maxRows: value.pageSize,
      shape: "stockQueryPage",
    },
  ];
};

const offloadSearch: Builder = (selected) => {
  if (!selected.offloadSearch) return null;
  const query = new URLSearchParams({ q: selected.offloadSearch });
  return [
    {
      key: "offloadSearch",
      page: "/stock",
      url: `${offlineApi.offloadItemSearch}?${query}`,
      sourceUrl: `${offlineApi.offlineOffloadSearch}?${query}`,
      maxRows: 5_000,
      shape: "offloadSearch",
    },
  ];
};

const locationStockMovements: Builder = (selected) => {
  const value = selected.locationStockMovements;
  if (!value) return null;
  const normalQuery = new URLSearchParams(monthRange(value.year, value.month));
  const path = `${value.locationId}/stock-items/${value.stockItemId}/vouchers/${value.year}/${value.month}`;
  return [
    {
      key: "locationStockMovements",
      page: `/locations/${path}`,
      url: `${offlineApi.locations}/${path}?${normalQuery}`,
      sourceUrl: `${offlineApi.offlineLocationStockMovements}/${path}`,
      maxRows: 20_000,
      shape: "locationStockMovements",
    },
  ];
};

const ledgerMonthly: Builder = (selected) => {
  if (!selected.ledgerMonthly) return null;
  const { accountId, year } = selected.ledgerMonthly;
  const query = new URLSearchParams({ startDate: `${year}-01-01`, endDate: `${year}-12-31` });
  return [
    {
      key: "ledgerMonthly",
      page: `/ledger-monthly/${accountId}`,
      url: `${offlineApi.ledgerMonthlySummary}/${accountId}?${query}`,
      sourceUrl: `${offlineApi.offlineLedgerMonthlySummary}/${accountId}?${query}`,
      maxRows: 12,
      shape: "ledgerMonthly",
    },
  ];
};

const ledgerPeriod: Builder = (selected) => {
  if (!selected.ledgerPeriod) return null;
  const { accountId, year, month } = selected.ledgerPeriod;
  const query = new URLSearchParams(monthRange(year, month));
  const path = `${accountId}/${year}/${month}`;
  return [
    {
      key: "ledgerPeriod",
      page: `/ledger-vouchers/${path}`,
      url: `${offlineApi.ledgerVouchers}/${path}?${query}`,
      sourceUrl: `${offlineApi.offlineLedgerPeriodSummary}/${path}?${query}`,
      maxRows: 1,
      shape: "ledgerPeriod",
    },
  ];
};

const posDaybook: Builder = (selected) => {
  if (!selected.posDaybook) return null;
  const { locationId, date } = selected.posDaybook;
  const normalQuery = new URLSearchParams({ startDate: date, endDate: date, locationId: String(locationId) });
  const sourceQuery = new URLSearchParams({ date, locationId: String(locationId) });
  return [
    {
      key: "posDaybook",
      page: "/pos-daybook",
      url: `${offlineApi.vouchers}?${normalQuery}`,
      sourceUrl: `${offlineApi.offlinePosDaybook}?${sourceQuery}`,
      maxRows: 20_000,
      shape: "posDaybook",
    },
  ];
};

/** The capture groups in the order they are prepared. */
const BUILDERS: readonly Builder[] = [
  containers,
  accounts,
  parties,
  posCustomers,
  priceList,
  combinedInventory,
  netPosition,
  netProfit,
  supplierProfit,
  salesComparison,
  salesSummary,
  transferHistory,
  stockInSales,
  itemMarket,
  stockQueryPage,
  offloadSearch,
  locationStockMovements,
  ledgerMonthly,
  ledgerPeriod,
  posDaybook,
];

export function specs(actor: OfflineReadActor): Spec[][] {
  const selected = loadOfflinePreparationSelections(actor)?.singleCapture;
  if (!selected) return [];
  const result: Spec[][] = [];
  for (const build of BUILDERS) {
    const group = build(selected, actor);
    if (group) result.push(group);
  }
  return result;
}
