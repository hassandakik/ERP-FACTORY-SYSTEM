/**
 * Fixtures and mount helpers for the Retail dashboard tests
 * (retail-dashboard-*.test.tsx): the reporting payload, the audit, and the
 * financial / ledger panel answers.
 */
import RetailDashboard from "@/pages/retail/RetailDashboard";
import { RetailFinancialPanel } from "@/pages/retail/RetailFinancialPanel";
import type { RetailAudit, RetailDashboardData } from "@/pages/retail/RetailDashboardRankingTable";
import type { FakeApi } from "../fakeApi";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const DASHBOARD_URL = "/api/retail/reporting/dashboard";
export const STORE = { id: 4, code: "STR", name: "Downtown Store", active: true };

export const DASHBOARD: RetailDashboardData = {
  period: { from: "2026-11-03", to: "2026-12-03", locationId: null },
  summary: {
    inventory_quantity: 1234,
    inventory_value: 25810.4,
    product_count: 48,
    variant_count: 310,
    low_stock_count: 3,
    out_of_stock_count: 2,
    revenue: 12345.6,
    cogs: 7000.1,
    gross_profit: 5345.5,
    units_sold: 512,
    sale_lines: 640,
  },
  bestSellingProducts: [
    { product_id: 1, product_name: "Linen Shirt", quantity: 12, revenue: 420, profit: 180.5 },
    { product_id: 2, name: "Denim Skirt", quantity: 4.5, revenue: 99.99, profit: -3.2 },
  ],
  bestSellingBrands: [{ brand_name: "Zara", quantity: 16, revenue: 519.99, profit: 177.3 }],
  bestSellingSizes: [{ size: "M", quantity: 10, revenue: 300 }],
  salesByLocation: [],
  lowStock: [
    {
      variant_id: 50,
      location_id: 4,
      product_name: "Linen Shirt",
      product_code: "LS-1",
      color: "Blue",
      size: "M",
      location_name: "Downtown Store",
      quantity: 1,
      threshold: 3,
    },
  ],
  outOfStock: [{ variant_id: 51, name: "Denim Skirt", barcode: "ZR-0002", quantity: 0 }],
  slowMoving: [
    {
      variant_id: 52,
      name: "Silk Scarf",
      code: "SS-1",
      color: "Red",
      size: "One Size",
      quantity: 7,
      last_sale_at: null,
    },
    {
      variant_id: 53,
      name: "Wool Coat",
      code: "WC-1",
      color: "Grey",
      size: "L",
      quantity: 2,
      last_sale_at: "2026-08-15T12:00:00Z",
    },
  ],
  profitByProduct: [],
  profitByBrand: [],
};

export const CLEAN_AUDIT: RetailAudit = { ready: true, errors: 0, warnings: 1, issues: [] };

/** Answers for the variant-report and financial panels mounted at the foot of the dashboard. */
export function registerPanels(api: FakeApi) {
  api.get("/api/locations", [STORE]);
  api.get("/api/retail/brands", [{ id: 3, name: "Zara" }]);
  api.get("/api/retail/catalog-facets", { colors: ["Blue"], sizes: ["M"] });
  api.get("/api/retail/reporting/stock", []);
  api.get("/api/retail/reporting/variant-sales", []);
  api.get("/api/retail/financial/accounts", { ledgers: [], banks: [] });
  api.get("/api/retail/financial/settings", respond(404, { message: "No settings" }));
  api.get("/api/retail/financial/reconciliation", {
    rows: [],
    summary: { sales: 0, paymentMismatches: 0, missingAccounting: 0 },
  });
  api.get("/api/retail/financial/cash-reasons", { reasons: [] });
  api.get("/api/retail/financial/inventory-reconciliation", {
    applicable: true,
    opening: null,
    ledger: "0.00",
    subLedger: "0.00",
    difference: "0.00",
  });
}

export function openDashboard(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<RetailDashboard />, {
    route: "/retail/reports",
    ...options,
    company: { companyType: "retail", ...options.company },
    api: (api: FakeApi) => {
      registerPanels(api);
      api.get(DASHBOARD_URL, DASHBOARD);
      api.get("/api/retail/reporting/audit", CLEAN_AUDIT);
      options.api?.(api);
    },
  });
}

export const LEDGERS = [
  { id: 100, code: "5700", name: "Cash Drawer" },
  { id: 101, code: "5800", name: "Card Clearing" },
  { id: 102, code: "7010", name: "Retail Sales" },
];
export const BANKS = [{ id: 7, code: "B-7", name: "Equity Bank" }];

export const SETTINGS = {
  id: 1,
  companyId: 1,
  locationId: null,
  cashLedgerAccountId: 100,
  cardLedgerAccountId: 101,
  bankLedgerAccountId: 101,
  bankAccountId: null,
  mobileLedgerAccountId: 101,
  otherLedgerAccountId: 101,
  salesRevenueLedgerAccountId: 102,
  inventoryAssetLedgerAccountId: 102,
  cogsLedgerAccountId: 102,
  discountsLedgerAccountId: 102,
  taxPayableLedgerAccountId: 102,
  storeCreditLedgerAccountId: 102,
};

export const RECONCILIATION = {
  rows: [
    {
      sale_id: 501,
      status: "completed",
      totalAmount: 120,
      payments: 100,
      refunds: 0,
      accounting_voucher_id: 9,
      paymentMismatch: true,
      accountingMissing: false,
      created_at: "2026-12-01T10:00:00Z",
    },
    {
      sale_id: 502,
      status: "completed",
      totalAmount: 45.5,
      payments: 45.5,
      refunds: 5.25,
      accounting_voucher_id: null,
      paymentMismatch: false,
      accountingMissing: true,
      created_at: "2026-12-01T11:00:00Z",
    },
    {
      sale_id: 503,
      status: "completed",
      totalAmount: 10,
      payments: 10,
      refunds: 0,
      accounting_voucher_id: 10,
      paymentMismatch: false,
      accountingMissing: false,
      created_at: "2026-12-01T12:00:00Z",
    },
  ],
  summary: { sales: 3, paymentMismatches: 1, missingAccounting: 1 },
};

export const CASH_REASONS = {
  reasons: [
    {
      reasonCode: "float",
      label: "Opening float",
      direction: "cash_in",
      ledgerAccountId: 100,
      bankAccountId: null,
      source: "mapping",
    },
    {
      reasonCode: "banking",
      label: null,
      direction: "cash_out",
      ledgerAccountId: null,
      bankAccountId: 7,
      source: "mapping",
    },
    {
      reasonCode: "petty",
      label: "Petty cash",
      direction: "either",
      ledgerAccountId: null,
      bankAccountId: null,
      source: "none",
    },
  ],
};

export const INVENTORY_RECONCILIATION = {
  applicable: true,
  opening: null,
  ledger: "1500.00",
  subLedger: "1620.00",
  difference: "-120.00",
};

export function openFinancial(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<RetailFinancialPanel companyKey={1} />, {
    ...options,
    company: { companyType: "retail", ...options.company },
    api: (api: FakeApi) => {
      api.get("/api/locations", [{ id: 0, name: "All" }, STORE]);
      api.get("/api/retail/financial/accounts", { ledgers: LEDGERS, banks: BANKS });
      api.get("/api/retail/financial/settings", ({ query }) => ({
        ...SETTINGS,
        locationId: query.get("locationId") ? 4 : null,
      }));
      api.get("/api/retail/financial/reconciliation", RECONCILIATION);
      api.get("/api/retail/financial/cash-reasons", CASH_REASONS);
      api.get("/api/retail/financial/inventory-reconciliation", INVENTORY_RECONCILIATION);
      options.api?.(api);
    },
  });
}
