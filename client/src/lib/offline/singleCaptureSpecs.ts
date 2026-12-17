import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import { loadOfflinePreparationSelections, type OfflinePreparationSelections } from "./offlinePreparationSelections";
import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";

/** One complete read captured for a selected single-response offline page. */
export type SingleCaptureSpec = {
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
type Selection<K extends keyof Selected> = NonNullable<Selected[K]>;
type SpecBuilder = (selected: Selected, actor: OfflineReadActor) => SingleCaptureSpec[] | null;

function monthRange(year: number, month: number) {
  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const endDate = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { startDate, endDate };
}

function supplierProfitSpec(value: Selection<"supplierProfit">): SingleCaptureSpec {
  const query = new URLSearchParams({
    supplierId: String(value.supplierId),
    startDate: value.startDate,
    endDate: value.endDate,
    grouping: value.grouping,
  });
  if (value.groupId) query.set("groupId", String(value.groupId));
  return {
    key: "supplierProfit",
    page: "/supplier-profit-reconciliation",
    url: OFFLINE_API.supplierProfitPage(query),
    maxRows: 10_000,
    shape: "supplierProfit",
  };
}

function salesComparisonSpec(value: Selection<"salesComparison">): SingleCaptureSpec {
  const query = new URLSearchParams({
    offlineScope: "exact-v1",
    companyFilter: value.companyCodes.join(","),
    startDate: value.startDate,
    endDate: value.endDate,
  });
  return {
    key: "salesComparison",
    page: "/sales-report/comparison",
    url: OFFLINE_API.salesComparisonPage(query),
    maxRows: 10_000,
    shape: "salesComparison",
  };
}

function salesSummarySpec(value: Selection<"salesSummary">): SingleCaptureSpec {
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
  return {
    key: "salesSummary",
    page: "/sales-report",
    url: OFFLINE_API.reports.salesSummaryPage(query),
    maxRows: 10_000,
    shape: "salesSummary",
  };
}

function transferHistorySpec(value: Selection<"transferHistory">): SingleCaptureSpec {
  const query = new URLSearchParams({
    startDate: value.startDate,
    endDate: value.endDate,
  });
  return {
    key: "transferHistory",
    page: "/sales-tools?tab=transfers",
    url: OFFLINE_API.stockTransfersPage(query),
    maxRows: 5_000,
    shape: "transferHistory",
  };
}

function stockInSalesSpec(value: Selection<"stockInSales">): SingleCaptureSpec {
  const query = new URLSearchParams({
    startDate: value.startDate,
    endDate: value.endDate,
    grouping: value.grouping,
    profitFilter: "all",
  });
  if (value.locationIds.length) query.set("locationIds", value.locationIds.join(","));
  if (value.stockGroupIds.length) query.set("stockGroupIds", value.stockGroupIds.join(","));
  if (value.search) query.set("search", value.search);
  return {
    key: "stockInSales",
    page: "/stock-in-sales-report",
    url: OFFLINE_API.stockInSalesPage(query),
    maxRows: 10_000,
    shape: "stockInSales",
  };
}

function itemMarketSpec(value: Selection<"itemMarket">, actor: OfflineReadActor): SingleCaptureSpec {
  const query = new URLSearchParams({
    startDate: value.startDate,
    endDate: value.endDate,
    companyIds: String(actor.companyId),
  });
  if (value.search) query.set("search", value.search);
  if (value.stockGroupNames.length) query.set("stockGroupNames", value.stockGroupNames.join(","));
  return {
    key: "itemMarket",
    page: "/item-market-analysis",
    url: OFFLINE_API.itemMarketPage(query),
    maxRows: 10_000,
    shape: "itemMarket",
  };
}

function stockQueryPageSpec(value: Selection<"stockQueryPage">): SingleCaptureSpec {
  const query = new URLSearchParams({ page: String(value.page), pageSize: String(value.pageSize) });
  if (value.search) query.set("search", value.search);
  return {
    key: "stockQueryPage",
    page: "/stock",
    url: OFFLINE_API.stockQueryPage(query),
    sourceUrl: OFFLINE_API.reports.stockQueryPage(query),
    maxRows: value.pageSize,
    shape: "stockQueryPage",
  };
}

function offloadSearchSpec(value: Selection<"offloadSearch">): SingleCaptureSpec {
  const query = new URLSearchParams({ q: value });
  return {
    key: "offloadSearch",
    page: "/stock",
    url: OFFLINE_API.offloadSearchPage(query),
    sourceUrl: OFFLINE_API.reports.offloadSearch(query),
    maxRows: 5_000,
    shape: "offloadSearch",
  };
}

function locationStockMovementsSpec(value: Selection<"locationStockMovements">): SingleCaptureSpec {
  const normalQuery = new URLSearchParams(monthRange(value.year, value.month));
  const path = `${value.locationId}/stock-items/${value.stockItemId}/vouchers/${value.year}/${value.month}`;
  return {
    key: "locationStockMovements",
    page: `/locations/${path}`,
    url: OFFLINE_API.locationStockMovementsPage(path, normalQuery),
    sourceUrl: OFFLINE_API.reports.locationStockMovements(path),
    maxRows: 20_000,
    shape: "locationStockMovements",
  };
}

function ledgerMonthlySpec({ accountId, year }: Selection<"ledgerMonthly">): SingleCaptureSpec {
  const query = new URLSearchParams({ startDate: `${year}-01-01`, endDate: `${year}-12-31` });
  return {
    key: "ledgerMonthly",
    page: `/ledger-monthly/${accountId}`,
    url: OFFLINE_API.ledgerMonthlyPage(accountId, query),
    sourceUrl: OFFLINE_API.reports.ledgerMonthly(accountId, query),
    maxRows: 12,
    shape: "ledgerMonthly",
  };
}

function ledgerPeriodSpec({ accountId, year, month }: Selection<"ledgerPeriod">): SingleCaptureSpec {
  const query = new URLSearchParams(monthRange(year, month));
  const path = `${accountId}/${year}/${month}`;
  return {
    key: "ledgerPeriod",
    page: `/ledger-vouchers/${path}`,
    url: OFFLINE_API.ledgerPeriodPage(path, query),
    sourceUrl: OFFLINE_API.reports.ledgerPeriod(path, query),
    maxRows: 1,
    shape: "ledgerPeriod",
  };
}

function posDaybookSpec({ locationId, date }: Selection<"posDaybook">): SingleCaptureSpec {
  const normalQuery = new URLSearchParams({ startDate: date, endDate: date, locationId: String(locationId) });
  const sourceQuery = new URLSearchParams({ date, locationId: String(locationId) });
  return {
    key: "posDaybook",
    page: "/pos-daybook",
    url: OFFLINE_API.vouchersPage(normalQuery),
    sourceUrl: OFFLINE_API.reports.posDaybook(sourceQuery),
    maxRows: 20_000,
    shape: "posDaybook",
  };
}

function netProfitSpec(startDate: string, endDate: string): SingleCaptureSpec {
  return {
    key: "netProfit",
    page: "/net-profit-report",
    url: OFFLINE_API.netProfitStatementPage(`startDate=${startDate}&endDate=${endDate}`),
    maxRows: 1,
    shape: "netProfit",
  };
}

/** Capture groups in their preparation order; each group is published atomically. */
const SPEC_BUILDERS: readonly SpecBuilder[] = [
  (s) =>
    s.containers
      ? [{ key: "containers", page: "/containers", url: OFFLINE_API.activeContainers, maxRows: 1_000 }]
      : null,
  (s) =>
    s.accounts ? [{ key: "accounts", page: "/accounts", url: OFFLINE_API.ledgerAccounts, maxRows: 10_000 }] : null,
  (s) =>
    s.parties
      ? [
          { key: "suppliers", page: "/parties", url: OFFLINE_API.suppliers, maxRows: 10_000 },
          { key: "customers", page: "/parties", url: OFFLINE_API.customers, maxRows: 10_000 },
        ]
      : null,
  (s) =>
    s.posCustomers
      ? [{ key: "posCustomers", page: "/pos-customers", url: OFFLINE_API.pos.customers, maxRows: 100_000 }]
      : null,
  (s) =>
    s.priceListLocationId
      ? [
          {
            key: "priceList",
            page: "/pos-price-list",
            url: OFFLINE_API.pos.priceListForLocation(s.priceListLocationId),
            maxRows: 100_000,
          },
        ]
      : null,
  (s) =>
    s.combinedInventory
      ? [
          {
            key: "combinedInventory",
            page: "/inventory",
            url: OFFLINE_API.reports.combinedInventory,
            maxRows: 5_000,
            shape: "combined",
          },
        ]
      : null,
  (s) =>
    s.netPositionToDate
      ? [
          {
            key: "netPosition",
            page: "/net-position-details",
            url: OFFLINE_API.reports.netPositionSummaryPage(`currency=USD&toDate=${s.netPositionToDate}`),
            maxRows: 1,
            shape: "netPosition",
          },
        ]
      : null,
  (s) =>
    s.netProfitStartDate && s.netProfitEndDate ? [netProfitSpec(s.netProfitStartDate, s.netProfitEndDate)] : null,
  (s) => (s.supplierProfit ? [supplierProfitSpec(s.supplierProfit)] : null),
  (s) => (s.salesComparison ? [salesComparisonSpec(s.salesComparison)] : null),
  (s) => (s.salesSummary ? [salesSummarySpec(s.salesSummary)] : null),
  (s) => (s.transferHistory ? [transferHistorySpec(s.transferHistory)] : null),
  (s) => (s.stockInSales ? [stockInSalesSpec(s.stockInSales)] : null),
  (s, actor) => (s.itemMarket ? [itemMarketSpec(s.itemMarket, actor)] : null),
  (s) => (s.stockQueryPage ? [stockQueryPageSpec(s.stockQueryPage)] : null),
  (s) => (s.offloadSearch ? [offloadSearchSpec(s.offloadSearch)] : null),
  (s) => (s.locationStockMovements ? [locationStockMovementsSpec(s.locationStockMovements)] : null),
  (s) => (s.ledgerMonthly ? [ledgerMonthlySpec(s.ledgerMonthly)] : null),
  (s) => (s.ledgerPeriod ? [ledgerPeriodSpec(s.ledgerPeriod)] : null),
  (s) => (s.posDaybook ? [posDaybookSpec(s.posDaybook)] : null),
];

/** The single-response captures the actor selected for offline preparation. */
export function singleCaptureSpecs(actor: OfflineReadActor): SingleCaptureSpec[][] {
  const selected = loadOfflinePreparationSelections(actor)?.singleCapture;
  if (!selected) return [];
  const result: SingleCaptureSpec[][] = [];
  for (const build of SPEC_BUILDERS) {
    const group = build(selected, actor);
    if (group) result.push(group);
  }
  return result;
}
