import type { RealtimeInvalidationTopic } from "./realtimeInvalidation";

/**
 * Rule table for API write families that the hand-written chain in
 * classifyRealtimeWrite does not cover. Every write route must end up in one
 * of three outcomes (tests/realtime-write-route-coverage.test.ts enforces it):
 *
 * - `topics`: other sessions refresh only the queries of those topics;
 * - `silent`: the write changes nothing another session displays, so no
 *   invalidation is broadcast at all (credentials, previews, remote support);
 * - `blanket`: the write can rewrite data across many modules, so it keeps
 *   the refetch-everything fallback on purpose. The reason says why.
 *
 * The first matching rule wins, so specific prefixes come before broad ones.
 * A string matches the path itself and anything below it (segment-aware).
 */
export type RealtimeWriteRule =
  | { match: string | RegExp; topics: RealtimeInvalidationTopic[] }
  | { match: string | RegExp; silent: string }
  | { match: string | RegExp; blanket: string };

const READ_ONLY = "read-only POST: computes a preview, parse, list or export and changes nothing";
const CREDENTIALS = "credentials or the caller's own sessions; no query data another session shows";
const MAINTENANCE = "maintenance or repair job that rewrites data across modules; keeps the safe blanket refresh";

const ACCOUNTING: RealtimeInvalidationTopic[] = ["accounting"];
const ACCOUNTING_REFERENCE: RealtimeInvalidationTopic[] = ["accounting", "reference"];
const STOCK_ACCOUNTING: RealtimeInvalidationTopic[] = ["inventory", "accounting"];
const DASHBOARD_ACCOUNTING: RealtimeInvalidationTopic[] = ["accounting", "pos"];
const PAYROLL: RealtimeInvalidationTopic[] = ["payroll", "accounting"];
const PAYROLL_REFERENCE: RealtimeInvalidationTopic[] = ["payroll", "reference"];
const PROPERTIES: RealtimeInvalidationTopic[] = ["properties", "accounting"];
const RETAIL: RealtimeInvalidationTopic[] = ["retail", "inventory", "accounting", "reference"];
const CONTAINERS: RealtimeInvalidationTopic[] = ["containers", "inventory", "accounting", "reference"];
const BALES: RealtimeInvalidationTopic[] = ["inventory", "factory"];
const BALE_CATALOGUE: RealtimeInvalidationTopic[] = ["inventory", "reference"];
const ACCESS: RealtimeInvalidationTopic[] = ["admin", "reference"];
const DOCUMENTS: RealtimeInvalidationTopic[] = ["documents"];
const COMMUNICATIONS: RealtimeInvalidationTopic[] = ["communications"];

export const REALTIME_WRITE_RULES: readonly RealtimeWriteRule[] = [
  {
    match: "/api/reports/item-market-analysis/proformas/sync",
    silent: "Private drafts and panel position sync directly between the user's devices",
  },
  // Sign-in, credentials and per-user display preferences.
  {
    match: "/api/auth/set-company",
    blanket:
      "switches the company of the caller's browser session; only that user's tabs refresh (isSessionScopedWrite)",
  },
  { match: "/api/auth", silent: CREDENTIALS },
  { match: "/api/me/password", silent: CREDENTIALS },
  { match: "/api/user/change-password", silent: CREDENTIALS },
  { match: "/api/sessions", silent: CREDENTIALS },
  { match: "/api/admin/reset-password", silent: CREDENTIALS },
  { match: "/api/language-preference", silent: "per-user display language; no shared data" },
  { match: "/api/seasonal/christmas-mode/preference", silent: "per-user seasonal display preference" },
  { match: "/api/screen-feed", silent: "remote-support state travels over its own SSE/WebSocket channel" },
  {
    match: /^\/api\/factory\/intelligence-suite\/(?!settings(?:\/|$))/,
    silent: "a user's own analysis layout, scenario, target or observation; no operational data changes",
  },
  { match: "/api/client-metrics", silent: "browser performance telemetry; only logged, never displayed" },

  // Read-only POSTs (previews, parses, listings, exports).
  {
    match:
      /^\/api\/(?:accounting\/cash-bank|cost-centers\/historical|erp\/supplier-returns|insurance\/import|intercompany-container-trading(?:\/[a-z0-9-]+)?|admin\/account-migration(?:\/[a-z-]+)?)\/preview$/,
    silent: READ_ONLY,
  },
  {
    match:
      /^\/api\/intercompany-container-trading\/(?:cutover-mapping-preview|historical-otw-preview|parent-cutover-preview|stock-preview|supplier-transfer-preview|payments\/voucher-preview|shared-charges\/preview|production-cutover-review-export)$/,
    silent: READ_ONLY,
  },
  { match: /^\/api\/(?:credit-sales-import|po-import)\/(?:parse|validate)$/, silent: READ_ONLY },
  // The Factory payroll tab fetches its projection with this POST as a query.
  // Broadcasting it as a write refreshed every Factory screen of the company,
  // including the projection itself, which then posted again in a loop.
  { match: /^\/api\/factory\/payrolls\/preview(?:-excel)?$/, silent: READ_ONLY },
  // A POS draft belongs to one cashier, holds no stock and posts nothing, and
  // the saving tab patches its own draft list. Broadcasting each autosave made
  // every open screen of the company refetch its POS, stock and accounting data.
  { match: "/api/pos/drafts", silent: "per-user POS draft: the writing tab updates its own list" },
  { match: "/api/admin/repair/historical-sales-cost/dry-run", silent: READ_ONLY },
  { match: "/api/retail/supplier-import/catalog-preview", silent: READ_ONLY },
  { match: /^\/api\/supplier-profit-check\/(?:analyze|export-internal)$/, silent: READ_ONLY },
  { match: "/api/reports/item-market-analysis/export-sale-prices", silent: READ_ONLY },
  { match: "/api/ai-validation/run", silent: READ_ONLY },
  { match: /^\/api\/container-tracking\/(?:test-connection|\d+\/debug-eta)$/, silent: READ_ONLY },
  {
    match:
      /^\/api\/report-builder\/(?:catalog|accounts\/search|history\/(?:list|detail)|deliveries\/list|recipients\/(?:list|schedule-list)|schedules\/list|groups\/(?:list|read)|templates\/(?:list|read|versions)|runs\/(?:preview|download|compare-original))$/,
    silent: READ_ONLY,
  },

  // Cross-module jobs that keep the blanket fallback on purpose.
  { match: /^\/api\/approvals\/\d+\/execute$/, blanket: "runs whichever operation was approved, in any module" },
  { match: "/api/admin/users", topics: ACCESS },
  { match: "/api/admin", blanket: MAINTENANCE },
  { match: "/api/dev", blanket: "development seed writes every module" },
  { match: "/api/cleanup", blanket: MAINTENANCE },
  { match: "/api/orphaned-records", blanket: MAINTENANCE },
  { match: "/api/deleted-items", blanket: "restores or purges a record of any type" },
  { match: "/api/offline", blanket: "replays queued offline operations of several kinds" },
  { match: "/api/lookup/reference", blanket: "changes or deletes a bale reference in every module that holds it" },
  {
    match: /^\/api\/reports\/(?:carryforward|transfer)-closing-stock$/,
    blanket: "period-end stock roll-forward rewrites opening balances behind every stock and ledger report",
  },

  // Accounting.
  { match: "/api/accounting/perpetual-inventory", topics: STOCK_ACCOUNTING },
  { match: /^\/api\/accounting\/stock-adjustment-inventory-/, topics: STOCK_ACCOUNTING },
  { match: "/api/accounting/rentals", topics: PROPERTIES },
  { match: "/api/accounting", topics: ACCOUNTING },
  { match: "/api/cost-centers", topics: ACCOUNTING },
  { match: "/api/recurring-journals", topics: ACCOUNTING },
  { match: "/api/fiscal-period", topics: ACCOUNTING },
  { match: "/api/transporter-statement", topics: ACCOUNTING },
  { match: "/api/transporter-entry-due-dates", topics: ACCOUNTING },
  { match: "/api/agent-accounts", topics: ACCOUNTING_REFERENCE },
  { match: "/api/global-ledger", topics: ACCOUNTING_REFERENCE },
  { match: "/api/freight-accounts", topics: ACCOUNTING_REFERENCE },
  { match: "/api/intercompany-links", topics: ACCOUNTING_REFERENCE },
  { match: "/api/dashboard-cash-accounts", topics: DASHBOARD_ACCOUNTING },
  { match: "/api/dashboard-payable-accounts", topics: DASHBOARD_ACCOUNTING },
  { match: "/api/dashboard-account-selections", topics: DASHBOARD_ACCOUNTING },
  { match: "/api/snapshot-pinned-accounts", topics: DASHBOARD_ACCOUNTING },
  { match: "/api/intercompany-pos-config", topics: DASHBOARD_ACCOUNTING },
  { match: "/api/daybook/retail-transfers", topics: ["accounting", "retail"] },
  { match: "/api/simple-company-transfer", topics: STOCK_ACCOUNTING },
  { match: "/api/inter-company-transfers", topics: STOCK_ACCOUNTING },
  { match: "/api/intercompany-requests", topics: STOCK_ACCOUNTING },
  { match: "/api/erp/supplier-returns", topics: STOCK_ACCOUNTING },
  { match: "/api/credit-sales-import", topics: ["pos", "inventory", "accounting", "reference"] },

  // Payroll and HR.
  { match: "/api/payroll", topics: PAYROLL },
  { match: "/api/salary-advances", topics: PAYROLL },
  { match: "/api/insurance", topics: PAYROLL },
  { match: "/api/employee-groups", topics: PAYROLL_REFERENCE },
  { match: "/api/worker-groups", topics: PAYROLL_REFERENCE },

  // Property rentals (two URL families serve the same screens).
  { match: "/api/properties", topics: PROPERTIES },
  { match: "/api/erp/rental", topics: PROPERTIES },

  // Retail.
  { match: "/api/retail", topics: RETAIL },

  // Containers, purchase orders and imports.
  { match: "/api/intercompany-container-trading", topics: CONTAINERS },
  { match: "/api/container-tracking", topics: CONTAINERS },
  { match: "/api/container-loaded-items", topics: CONTAINERS },
  { match: "/api/container-sales", topics: CONTAINERS },
  { match: "/api/supplier-proforma-lines", topics: CONTAINERS },
  { match: "/api/purchase-orders", topics: CONTAINERS },
  { match: "/api/purchase-order-lines", topics: CONTAINERS },
  { match: "/api/po-import", topics: CONTAINERS },
  { match: "/api/offloads", topics: CONTAINERS },
  { match: "/api/tracking-defaults", topics: CONTAINERS },
  { match: "/api/supplier-profit-check", topics: CONTAINERS },
  { match: "/api/git", topics: CONTAINERS },
  { match: "/api/ai-import", topics: CONTAINERS },

  // Bales and production stock.
  { match: "/api/bale-products", topics: BALE_CATALOGUE },
  { match: "/api/bale-product-categories", topics: BALE_CATALOGUE },
  { match: "/api/location-price-groups", topics: ["reference", "pos"] },
  { match: "/api/production-bales", topics: BALES },
  { match: "/api/bale-transfers", topics: BALES },
  { match: "/api/pending-barcodes", topics: BALES },
  { match: "/api/bale-label-prints", topics: BALES },
  { match: "/api/generate-barcode", topics: BALES },
  { match: "/api/waste-dispatches", topics: BALES },
  { match: "/api/mix-batches", topics: BALES },
  { match: "/api/production-raw-stock", topics: BALES },

  // Users, companies, access and settings.
  { match: "/api/users", topics: ACCESS },
  { match: "/api/user-company-roles", topics: ACCESS },
  { match: "/api/permissions-v2", topics: ACCESS },
  { match: "/api/user-feature-overrides", topics: ACCESS },
  { match: "/api/settings", topics: ACCESS },
  { match: "/api/erp-user-page-access", topics: ACCESS },
  { match: "/api/erp-user-hidden-costs", topics: ACCESS },
  { match: "/api/user-locations", topics: ACCESS },
  { match: "/api/user-location-cash-accounts", topics: ACCESS },
  { match: "/api/companies", topics: ACCESS },
  { match: "/api/system", topics: ACCESS },
  { match: "/api/notification-rules", topics: ACCESS },
  { match: "/api/seasonal", topics: ACCESS },
  { match: "/api/approvals", topics: ACCESS },
  { match: "/api/ai-agent", topics: ACCESS },

  // Files, spreadsheets, report templates.
  { match: "/api/files", topics: DOCUMENTS },
  { match: "/api/file-folders", topics: DOCUMENTS },
  { match: "/api/live-spreadsheets", topics: DOCUMENTS },
  { match: "/api/erp-worker-docs", topics: DOCUMENTS },
  { match: "/api/report-builder", topics: DOCUMENTS },

  // Tickets, messaging and scheduled exports.
  { match: "/api/tickets", topics: COMMUNICATIONS },
  { match: "/api/whatsapp", topics: COMMUNICATIONS },
  { match: "/api/export", topics: COMMUNICATIONS },
  { match: "/api/excel-export", topics: COMMUNICATIONS },
  { match: "/api/daily-export", topics: COMMUNICATIONS },
  { match: "/api/user/notes", topics: COMMUNICATIONS },
];

function ruleMatches(path: string, match: string | RegExp): boolean {
  if (typeof match !== "string") return match.test(path);
  return path === match || path.startsWith(`${match}/`);
}

export function findRealtimeWriteRule(path: string): RealtimeWriteRule | undefined {
  return REALTIME_WRITE_RULES.find((rule) => ruleMatches(path, rule.match));
}
