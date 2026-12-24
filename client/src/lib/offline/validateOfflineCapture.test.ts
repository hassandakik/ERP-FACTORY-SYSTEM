import { describe, expect, it } from "vitest";
import type { Spec } from "./offlineCaptureSpecs";
import { assertCompleteCapture } from "./validateOfflineCapture";

const COMPANY = 7;
const capturedAt = "2026-12-01T08:00:00.000Z";
const dates = { startDate: "2026-12-01", endDate: "2026-12-31" };
const range = "startDate=2026-12-01&endDate=2026-12-31";
const identity = (basisVersion: string) => ({ basisVersion, companyId: COMPANY, complete: true, capturedAt });
const metrics = {
  openingStockQty: 1,
  stockInQty: 2,
  stockOutQty: 1,
  closingStockQty: 2,
  closingStockValue: 20,
  totalSales: 15,
  costProfit: 5,
};
const period = { periodKey: "d", periodStart: "2026-12-02", periodEnd: "2026-12-02", ...metrics };
const transfer = {
  voucherNumber: "T-1",
  voucherDate: "2026-12-05",
  inventoryApplied: null,
  sourceLocationName: "A",
  destinationLocationName: "B",
  itemCount: 1,
  stockItemNames: ["Cotton"],
  createdAt: capturedAt,
};
const movement = { locationId: 4, stockItemId: 9, year: 2026, month: 12 };

type Shape = NonNullable<Spec["shape"]>;
interface Case {
  shape: Shape;
  url?: string;
  sourceUrl?: string;
  good: object;
  /** Each of these merged over the good answer must be refused. */
  bad: object[];
  code: string;
}

const cases: Case[] = [
  {
    shape: "combined",
    good: { ...identity("combined-inventory-atomic-v1"), locationIds: [1, 2], rows: [{}] },
    bad: [{ locationIds: [0] }, { rows: null }, { capturedAt: "never" }, { complete: false }],
    code: "COMBINED_INVENTORY",
  },
  {
    shape: "netPosition",
    url: "/api/net-position?toDate=2026-12-31",
    good: {
      ...identity("net-position-canonical-v3-3868"),
      currency: "USD",
      asOf: "2026-12-31",
      forUsTotal: 3,
      onUsTotal: 1,
      netPosition: 2,
    },
    bad: [{ asOf: "2026-12-30" }, { netPosition: "2" }, { currency: "EUR" }, { companyId: 8 }],
    code: "NET_POSITION",
  },
  {
    shape: "netProfit",
    url: `/api/net-profit?${range}`,
    good: {
      ...identity("net-profit-statement-canonical-v1"),
      ...dates,
      currency: "USD",
      leftPane: { rows: [] },
      rightPane: { rows: [] },
    },
    bad: [{ leftPane: [] }, { rightPane: null }, { startDate: "2026-11-01" }],
    code: "NET_PROFIT",
  },
  {
    shape: "supplierProfit",
    good: { ...identity("supplier-profit-reconciliation-v1"), items: [{}] },
    bad: [{ detailsTruncated: true }, { itemsTruncated: true }, { items: [{}, {}, {}, {}] }],
    code: "SUPPLIER_PROFIT",
  },
  {
    shape: "salesComparison",
    url: `/api/sales-comparison?companyFilter=A,B&${range}`,
    good: {
      basisVersion: "sales-comparison-exact-v1",
      complete: true,
      companyCodes: ["A", "B"],
      companyIds: [1, 2],
      companies: [{}, {}],
      rows: [],
      ...dates,
    },
    bad: [{ companyCodes: ["A"] }, { companyIds: [1] }, { companies: "two" }, { complete: false }],
    code: "SALES_COMPARISON",
  },
  {
    shape: "salesSummary",
    url: `/api/sales-summary?${range}&grouping=daily&mergeView=true&profitFilter=all&search=tee&locationIds=2,3`,
    good: {
      ...identity("sales-summary-exact-v1"),
      groups: [],
      totals: {},
      scope: {
        ...dates,
        grouping: "daily",
        mergeView: true,
        profitFilter: "all",
        search: "tee",
        locationIds: [2, 3],
        stockGroupIds: [],
      },
    },
    bad: [{ totals: null }, { scope: null }, { scope: { ...dates, grouping: "monthly" } }],
    code: "SALES_SUMMARY",
  },
  {
    shape: "transferHistory",
    url: `/api/transfers?${range}`,
    good: [transfer],
    bad: [
      [{ ...transfer, voucherDate: "2027-01-01" }],
      [{ ...transfer, inventoryApplied: "yes" }],
      [{ ...transfer, itemCount: -1 }],
      [{ ...transfer, stockItemNames: [5] }],
      [null],
      [transfer, transfer, transfer, transfer],
    ],
    code: "TRANSFERHISTORY",
  },
  {
    shape: "stockInSales",
    url: `/api/stock-in-sales?${range}`,
    good: { rows: [period], rowCount: 1, summary: metrics },
    bad: [
      { rowCount: 2 },
      { summary: { ...metrics, totalSales: "15" } },
      { rows: [{ ...period, periodEnd: "2027-01-02" }] },
      { rows: [null] },
    ],
    code: "STOCK_IN_SALES",
  },
  {
    shape: "itemMarket",
    good: { rows: [{ companyId: 7 }], companySummaries: [{ companyId: 7 }], summary: {} },
    bad: [{ rows: [{ companyId: 8 }] }, { companySummaries: [] }, { summary: null }],
    code: "ITEM_MARKET",
  },
  {
    shape: "stockQueryPage",
    url: "/api/stock-query?page=2&pageSize=2&search=cot",
    good: {
      ...identity("offline-stock-query-page-v1"),
      completePage: true,
      scope: { page: 2, pageSize: 2, search: "cot" },
      page: 2,
      pageSize: 2,
      data: [{}],
      total: 3,
      totalPages: 2,
    },
    bad: [{ page: 1 }, { scope: undefined }, { total: 0 }, { totalPages: 5 }, { completePage: false }],
    code: "STOCK_QUERY_PAGE",
  },
  {
    shape: "offloadSearch",
    url: "/api/offload?q=blue",
    good: { ...identity("offline-offload-search-v1"), query: "blue", rows: [] },
    bad: [{ query: "red" }, { rows: {} }],
    code: "OFFLOAD_SEARCH",
  },
  {
    shape: "locationStockMovements",
    sourceUrl: "/api/offline-reports/location-stock-movements/4/stock-items/9/vouchers/2026/12",
    good: {
      ...identity("offline-location-stock-movements-v1"),
      scope: movement,
      data: { stockItem: { id: 9 }, location: { id: 4 }, year: 2026, month: 12, transactions: [] },
    },
    bad: [{ scope: { ...movement, month: 11 } }, { scope: undefined }, { data: undefined }],
    code: "LOCATION_STOCK_MOVEMENTS",
  },
  {
    shape: "ledgerMonthly",
    url: `/api/ledger-monthly/55?${range}`,
    good: {
      ...identity("offline-ledger-monthly-v1"),
      scope: { accountId: 55, ...dates },
      data: { months: Array.from({ length: 12 }, () => ({})) },
    },
    bad: [{ data: { months: [] } }, { scope: { accountId: 56, ...dates } }, { scope: null }],
    code: "LEDGER_MONTHLY",
  },
  {
    shape: "ledgerPeriod",
    url: `/api/ledger-period/55?${range}`,
    good: { ...identity("offline-ledger-period-v1"), scope: dates, data: { companyId: 7 } },
    bad: [{ data: { companyId: 7, vouchers: [] } }, { data: { companyId: 8 } }, { scope: null }],
    code: "LEDGER_PERIOD",
  },
  {
    shape: "posDaybook",
    sourceUrl: "/api/pos-daybook?date=2026-12-05&locationId=4",
    good: {
      ...identity("offline-pos-daybook-v1"),
      scope: { date: "2026-12-05", locationId: 4 },
      rows: [{ locationId: 4, voucherDate: "2026-12-05" }],
    },
    bad: [
      { rows: [{ locationId: 5, voucherDate: "2026-12-05" }] },
      { rows: [null] },
      { scope: { date: "2026-12-06", locationId: 4 } },
    ],
    code: "POS_DAYBOOK",
  },
];

const spec = (over: Partial<Spec>): Spec => ({
  key: "accounts",
  page: "/accounts",
  url: "/api/x",
  maxRows: 3,
  ...over,
});

describe("a report saved for offline use must be exactly the one that was asked for", () => {
  it.each(cases)("$shape", ({ shape, url, sourceUrl, good, bad, code }) => {
    const wanted = spec({ shape, sourceUrl, ...(url ? { url } : {}) });
    const check = (value: unknown) => () => assertCompleteCapture(value, wanted, new Response(), COMPANY);
    expect(check(good)).not.toThrow();
    for (const change of bad)
      expect(check(Array.isArray(change) ? change : { ...good, ...change })).toThrow(`OFFLINE_${code}_CAPTURE_INVALID`);
  });

  it("refuses a list that is too long, not a list, or only one page of several", () => {
    const check =
      (value: unknown, headers: Record<string, string> = {}) =>
      () =>
        assertCompleteCapture(value, spec({}), new Response(null, { headers }), COMPANY);
    expect(check([1, 2])).not.toThrow();
    expect(check([1, 2], { "X-Total-Count": "2", "X-Total-Pages": "1" })).not.toThrow();
    expect(check([1, 2, 3, 4])).toThrow("OFFLINE_ACCOUNTS_CAPTURE_INVALID");
    expect(check({})).toThrow("OFFLINE_ACCOUNTS_CAPTURE_INVALID");
    expect(check([1, 2], { "X-Total-Pages": "2" })).toThrow("OFFLINE_ACCOUNTS_CAPTURE_INCOMPLETE");
    expect(check([1, 2], { "X-Total-Count": "9" })).toThrow("OFFLINE_ACCOUNTS_CAPTURE_INCOMPLETE");
  });
});
