import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const COOKIE_NAME = "__Host-offline_phone_preview";
const PREVIEW_VERSION = "offline-30-screen-preview-v1";
const BUSINESS_DATE = "2026-12-14";
const COMPANIES = [
  { companyId: 7, companyCode: "ZM", companyName: "Synthetic Zambia", companyActive: true, companyType: "erp", role: "Developer" },
  { companyId: 8, companyCode: "BETA", companyName: "Synthetic Beta", companyActive: true, companyType: "erp", role: "Developer" },
];
const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function encode(value) { return Buffer.from(value).toString("base64url"); }
function decode(value) { return Buffer.from(value, "base64url"); }

export async function hashAccessPassword(password, salt = randomBytes(16)) {
  if (typeof password !== "string" || password.length < 16) throw new Error("OFFLINE_PHONE_PREVIEW_PASSWORD_TOO_SHORT");
  const derived = await scrypt(password, salt, 32);
  return `scrypt$${encode(salt)}$${encode(derived)}`;
}

export function validatePhonePreviewEnvironment(environment) {
  const invalid = (reason) => { throw new Error(`OFFLINE_PHONE_PREVIEW_CONFIG_INVALID:${reason}`); };
  for (const key of ["DATABASE_URL", "PGHOST", "PGDATABASE", "PGUSER", "PGPASSWORD"]) {
    if (environment[key]) invalid("database_configuration_present");
  }
  if (environment.OFFLINE_PILOT_ISOLATED !== "1") invalid("isolated_mode_required");
  if (environment.VITE_OFFLINE_PAGE_READS_ENABLED !== "1" || environment.OFFLINE_BROWSER_PAGE_READS_ENABLED !== "1") invalid("read_only_offline_flags_required");
  if (environment.VITE_OFFLINE_MODE_ENABLED === "1" || environment.OFFLINE_BROWSER_POS_CASH_ENABLED === "1" || environment.VITE_OFFLINE_POS_CASH_ENABLED !== "0" || environment.OFFLINE_BROWSER_SYNC_ENABLED !== "0" || environment.ENABLE_SCHEDULERS !== "false") invalid("write_capable_mode_enabled");
  const accessHash = String(environment.OFFLINE_PILOT_ACCESS_HASH || "");
  const cookieSecret = String(environment.OFFLINE_PILOT_COOKIE_SECRET || "");
  if (!/^scrypt\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/.test(accessHash) || cookieSecret.length < 32) invalid("gate_secret_invalid");
  const port = Number(environment.PORT || 5000);
  const sessionTtlMs = Number(environment.OFFLINE_PILOT_SESSION_TTL_MS || 900_000);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) invalid("port_invalid");
  if (!Number.isSafeInteger(sessionTtlMs) || sessionTtlMs < 60_000 || sessionTtlMs > 1_800_000) invalid("session_ttl_invalid");
  return { accessHash, cookieSecret, port, sessionTtlMs };
}

async function passwordMatches(candidate, encodedHash) {
  const [scheme, saltText, digestText] = String(encodedHash).split("$");
  if (scheme !== "scrypt" || !saltText || !digestText) return false;
  try {
    const expected = decode(digestText);
    const actual = await scrypt(String(candidate), decode(saltText), expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function signCookie(value, secret) { return createHmac("sha256", secret).update(value).digest("base64url"); }

async function readBody(request, maximum = 4096) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > maximum) throw new Error("BODY_TOO_LARGE");
  }
  return body;
}

function sendJson(response, status, value, headers = {}) {
  response.writeHead(status, { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8", ...headers });
  response.end(JSON.stringify(value));
}

function accessPage(response, status = 200) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    "Content-Type": "text/html; charset=utf-8",
  });
  response.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline phone preview</title><style>body{font:16px system-ui;max-width:28rem;margin:4rem auto;padding:1rem}input,button{font:inherit;width:100%;padding:.8rem;margin-top:.8rem}</style><h1>Private synthetic preview</h1><p>This isolated preview contains synthetic data only.</p><form method="post" action="/pilot-access"><label>Preview password<input name="password" type="password" autocomplete="current-password" required></label><button type="submit">Open preview</button></form>`);
}

function inventoryCapture(companyId, generation, pageSize) {
  const prefix = companyId === 7 ? "ALPHA" : "BETA";
  const locationId = companyId * 10 + 1;
  const revision = `phone-preview-company-${companyId}-generation-${generation}`;
  const rows = Array.from({ length: pageSize + 1 }, (_, index) => ({
    inventoryId: companyId * 100000 + generation * 1000 + index + 1,
    locationId,
    locationName: `${prefix} Warehouse`,
    stockItemId: companyId * 10000 + index + 1,
    stockItemCode: index === pageSize ? `${prefix}-G${generation}-PAGE-2` : `${prefix}-G${generation}-${index + 1}`,
    stockItemName: index === pageSize ? `${prefix} generation ${generation} later page` : `${prefix} generation ${generation} item ${index + 1}`,
    stockItemUom: "EA",
    quantity: String(companyId * 100 + generation * 10 + index + 1),
    stockGroupId: companyId * 100 + 1,
    stockGroupName: `${prefix} group generation ${generation}`,
    categoryName: null,
  }));
  return {
    basisVersion: "offline-inventory-pages-v1", companyId, capturedAt: new Date().toISOString(), revision, complete: true,
    filters: { locationId: null, stockGroupId: null, search: null, pageSize }, total: rows.length,
    pages: [
      { page: 1, pageSize, total: rows.length, totalPages: 2, revision, data: rows.slice(0, pageSize) },
      { page: 2, pageSize, total: rows.length, totalPages: 2, revision, data: rows.slice(pageSize) },
    ],
  };
}

function companyFixture(companyId) {
  const prefix = companyId === 7 ? "ALPHA" : "BETA";
  const code = companyId === 7 ? "ZM" : "BETA";
  const locationId = companyId * 10 + 1;
  const stockItemId = companyId * 1000 + 41;
  const accountId = companyId * 1000 + 12;
  const supplierId = companyId * 1000 + 82;
  const groupId = companyId * 100 + 91;
  return { prefix, code, locationId, stockItemId, accountId, supplierId, groupId };
}

function syntheticRead(url, companyId, session) {
  const { prefix, code, locationId, stockItemId, accountId, supplierId, groupId } = companyFixture(companyId);
  const capturedAt = `${BUSINESS_DATE}T09:00:00.000Z`;
  const monthStart = `${BUSINESS_DATE.slice(0, 7)}-01`;
  const scopeHeaders = {
    "X-ERP-Offline-Core-Scope": `${companyId}:synthetic-phone-user`,
    "X-ERP-Offline-Read-Scope": `${companyId}:synthetic-phone-user`,
  };
  const exact = (status, body, headers = {}) => ({ status, body, headers: { ...scopeHeaders, ...headers } });

  if (url.pathname === "/api/company-settings") return exact(200, { businessDate: BUSINESS_DATE, baseCurrency: "USD", timezone: "Africa/Lusaka" });
  if (url.pathname === "/api/my-erp-pages") return exact(200, { pageKeys: [], fullAccess: true, hiddenErpCostFields: [] });
  if (url.pathname === "/api/exchange-rates") return exact(200, []);
  if (url.pathname === "/api/locations") return exact(200, [{ id: locationId, companyId, code: `${prefix}-WH`, name: `${prefix} Warehouse`, active: true }]);
  if (url.pathname === "/api/ledger-accounts") return exact(200, [{ id: accountId, companyId, code: `${prefix}-CASH`, name: `${prefix} Cash`, active: true }]);
  if (url.pathname === "/api/suppliers") return exact(200, [{ id: supplierId, companyId, code: `${prefix}-SUP`, legalName: `${prefix} Supplier`, active: true }]);
  if (url.pathname === "/api/customers") return exact(200, [{ id: companyId * 1000 + 83, companyId, code: `${prefix}-CUS`, legalName: `${prefix} Customer`, active: true }]);
  if (url.pathname === "/api/stock-items/light") return exact(200, [{ id: stockItemId, companyId, code: `${prefix}-ITEM`, name: `${prefix} Synthetic Item`, uom: "EA", active: true }]);
  if (url.pathname === "/api/stock-groups") return exact(200, [{ id: groupId, companyId, code: `${prefix}-GROUP`, name: `${prefix} Group`, active: true }]);
  if (url.pathname === "/api/inventory" && !url.searchParams.has("page")) return exact(200, { total: 1, data: [{ inventoryId: companyId * 10000 + 1, companyId, locationId, locationName: `${prefix} Warehouse`, stockItemId, stockItemCode: `${prefix}-ITEM`, stockItemName: `${prefix} Synthetic Item`, stockItemUom: "EA", quantity: String(companyId * 10), stockGroupId: groupId, stockGroupName: `${prefix} Group`, categoryName: null }] });
  if (url.pathname === "/api/containers" || url.pathname === "/api/containers/active") return exact(200, [{ id: companyId * 1000 + 51, companyId, containerNumber: `${prefix}-CONTAINER`, status: "IN_TRANSIT", importDate: BUSINESS_DATE, eta: BUSINESS_DATE, itemName: `${prefix} Synthetic Item` }]);
  if (url.pathname === "/api/stats/net-profit") return exact(200, { netProfit: companyId * 100, currency: "USD" });
  if (url.pathname === "/api/daybook" && url.searchParams.get("profile") !== "offline-pages") return exact(200, []);

  if (url.pathname === "/api/offline-reports/account-balances") return exact(200, { basisVersion: "offline-account-balances-book-v1", companyId, capturedAt, complete: true, asOfDate: BUSINESS_DATE, allPosted: true, rows: [{ accountId, type: "ledger", code: `${prefix}-CASH`, name: `${prefix} Cash`, balance: String(companyId * 11), balanceSide: "Dr" }] });
  if (url.pathname === "/api/offline-reports/supplier-balances") return exact(200, { basisVersion: "offline-supplier-balances-v1", companyId, capturedAt, complete: true, rows: [{ id: supplierId, code: `${prefix}-SUP`, legalName: `${prefix} Supplier`, active: true, balance: companyId * 12, balanceSide: "Cr", balanceBasis: "ledger" }] });
  if (url.pathname === "/api/offline-reports/customer-balances") return exact(200, { basisVersion: "offline-customer-balances-v1", companyId, capturedAt, complete: true, rows: [{ id: companyId * 1000 + 83, code: `${prefix}-CUS`, legalName: `${prefix} Customer`, active: true, balance: companyId * 13, balanceSide: "Dr", balanceBasis: "ledger" }] });
  if (url.pathname === "/api/offline-reports/voucher-history") return exact(200, { basisVersion: "offline-voucher-history-v1", companyId, capturedAt, complete: true, scope: { startDate: BUSINESS_DATE, endDate: BUSINESS_DATE }, rows: [{ id: companyId * 1000 + 89, voucherNumber: `${prefix}-JV-89`, voucherType: "Journal", voucherDate: BUSINESS_DATE, optional: false, totalAmount: String(companyId * 5), currency: "USD", locationName: `${prefix} Office`, createdAt: capturedAt }] });

  if (url.pathname === "/api/daybook" && url.searchParams.get("profile") === "offline-pages") {
    const revision = `${prefix.toLowerCase()}-daybook-revision`;
    const items = Array.from({ length: 101 }, (_, index) => ({ _type: "voucher", data: { id: companyId * 10000 + index, voucherNumber: index === 100 ? `${prefix}-DAYBOOK-PAGE-2` : `${prefix}-DAYBOOK-${index + 1}`, voucherDate: BUSINESS_DATE, voucherType: "Receipt", description: `${prefix} synthetic daybook`, optional: false, totalAmount: String(index + 1), currency: "USD", locationName: `${prefix} Warehouse` } }));
    return exact(200, { basisVersion: "offline-daybook-pages-v1", companyId, capturedAt, revision, complete: true, pages: [{ page: 1, limit: 100, total: 101, totalPages: 2, summary: null, revision, items: items.slice(0, 100) }, { page: 2, limit: 100, total: 101, totalPages: 2, summary: null, revision, items: items.slice(100) }] });
  }
  if (url.pathname === "/api/offline-reports/inventory-pages") {
    const pageSize = Number(url.searchParams.get("pageSize") || 100);
    if (!Number.isSafeInteger(pageSize) || pageSize !== 100) return { status: 400, body: { error: "unsupported_page_size" }, headers: {} };
    const generation = (session.inventoryGenerations.get(companyId) || 0) + 1;
    session.inventoryGenerations.set(companyId, generation);
    session.preparedSentinels.set(companyId, `${prefix}-G${generation}-PAGE-2`);
    return exact(200, inventoryCapture(companyId, generation, pageSize));
  }
  if (url.pathname === "/api/stock-items" && url.searchParams.get("profile") === "offline-pages") {
    const data = Array.from({ length: 101 }, (_, index) => ({ id: companyId * 10000 + index, code: index === 100 ? `${prefix}-STOCK-PAGE-2` : `${prefix}-STOCK-${index + 1}`, name: `${prefix} Stock ${index + 1}`, uom: "EA", active: true }));
    const revision = createHash("sha256").update(JSON.stringify({ companyId, data })).digest("hex");
    return exact(200, { basisVersion: "offline-stock-items-pages-v1", companyId, capturedAt, revision, complete: true, pages: [{ page: 1, pageSize: 100, total: 101, totalPages: 2, revision, data: data.slice(0, 100) }, { page: 2, pageSize: 100, total: 101, totalPages: 2, revision, data: data.slice(100) }] });
  }
  if (url.pathname === "/api/reports/stock-in-sales/detail" && url.searchParams.get("profile") === "offline-pages") {
    const rows = Array.from({ length: 101 }, (_, index) => ({ id: companyId * 10000 + index, activityDate: BUSINESS_DATE, locationName: `${prefix} Warehouse`, stockItemName: index === 100 ? `${prefix}-SALES-DETAIL-PAGE-2` : `${prefix} Sales Detail ${index + 1}`, quantity: index + 1, totalValue: index + 10 }));
    const revision = createHash("sha256").update(JSON.stringify({ companyId, rows })).digest("hex");
    const page = (number, kind) => ({ page: number, limit: 100, total: 101, totalPages: 2, truncated: false, rows: rows.slice((number - 1) * 100, number * 100).map((row) => kind === "out" ? { ...row, totalSales: row.totalValue, totalValue: undefined } : row) });
    return exact(200, { basisVersion: "offline-sales-detail-pages-v1", companyId, capturedAt, revision, complete: true, scope: { startDate: monthStart, endDate: BUSINESS_DATE, locationIds: [locationId], stockGroupIds: [], search: "", pageSize: 100 }, base: { generatedAt: capturedAt, period: { startDate: monthStart, endDate: BUSINESS_DATE }, filters: {}, summary: {}, adjustments: { rows: [], total: 0, page: 1, limit: 100, totalPages: 1, truncated: false } }, stockInPages: [page(1, "in"), page(2, "in")], stockOutPages: [page(1, "out"), page(2, "out")] });
  }

  if (url.pathname === "/api/offline-reports/combined-inventory") return exact(200, { basisVersion: "combined-inventory-atomic-v1", companyId, locationIds: [locationId], capturedAt, complete: true, rows: [{ stockItemId, stockItemCode: `${prefix}-ITEM`, stockItemName: `${prefix} Combined Item`, stockGroupName: `${prefix} Group`, inHandQty: companyId, otwQty: 3, totalQty: companyId + 3 }] });
  if (url.pathname === "/api/offline-reports/net-position-summary") return exact(200, { basisVersion: "net-position-canonical-v3-3868", companyId, currency: "USD", asOf: url.searchParams.get("toDate") || BUSINESS_DATE, forUsTotal: companyId * 1000 + 100, onUsTotal: 93, netPosition: companyId * 1000 + 7, netPositionLabel: `${prefix} canonical position`, capturedAt });
  if (url.pathname === "/api/reports/net-profit-statement") return exact(200, { basisVersion: "net-profit-statement-canonical-v1", companyId, currency: "USD", startDate: monthStart, endDate: BUSINESS_DATE, capturedAt, netPosition: companyId * 100, leftPane: { openingStock: { value: 0 }, purchaseAccounts: { total: 22, count: 1, accounts: [] }, directExpenses: { total: 0, count: 0, accounts: [] }, tradingTotal: 22, grossProfit: companyId * 100, indirectExpenses: { total: 0, count: 0, accounts: [] }, netProfit: companyId * 100 }, rightPane: { salesAccounts: { total: companyId * 100 + 22, count: 1, accounts: [] }, directIncomes: { total: 0, count: 0, accounts: [] }, closingStock: { value: 0 }, tradingTotal: companyId * 100 + 22, grossProfitBf: companyId * 100, indirectIncomes: { total: 0, count: 0, accounts: [] }, total: companyId * 100 + 22 } });
  if (url.pathname === "/api/supplier-profit-reconciliation/report") return exact(200, { basisVersion: "supplier-profit-reconciliation-v1", companyId, capturedAt, complete: true, detailsTruncated: false, itemsTruncated: false, supplier: { id: supplierId, name: `${prefix} Supplier` }, groupId: null, dateRange: { from: monthStart, to: BUSINESS_DATE }, grouping: "daily", totals: { salesRevenue: companyId * 20, recordedCogs: companyId * 12, salesReportProfit: companyId * 8 }, periods: [], items: [], saleDetails: [], warnings: [] });
  if (url.pathname === "/api/dashboard/sales-report-comparison" && url.searchParams.get("offlineScope") === "exact-v1") return exact(200, { basisVersion: "sales-comparison-exact-v1", companyIds: [7, 8], companyCodes: ["BETA", "ZM"], companies: COMPANIES.map(({ companyId: id, companyCode: companyCode, companyName }) => ({ id, code: companyCode, name: companyName })), startDate: monthStart, endDate: BUSINESS_DATE, capturedAt, complete: true, rows: [{ stockItemId, stockItemCode: `${prefix}-ITEM`, stockItemName: `${prefix} Comparison Item`, stockGroupName: `${prefix} Group`, quantity: 2, totalSales: companyId * 10, costProfit: companyId, companyId, companyCode: code, companyName: `${prefix} Company` }] });
  if (url.pathname === "/api/offline-reports/sales-summary") return exact(200, { basisVersion: "sales-summary-exact-v1", companyId, capturedAt, complete: true, scope: { startDate: monthStart, endDate: BUSINESS_DATE, grouping: "daily", mergeView: false, profitFilter: "all", search: "", locationIds: [locationId], stockGroupIds: [] }, groups: [{ date: BUSINESS_DATE, dateKey: BUSINESS_DATE, displayDate: BUSINESS_DATE, totalSales: companyId * 20, totalCost: companyId * 12, totalConfiguredCost: companyId * 12, costProfit: companyId * 8, configuredProfit: companyId * 8, itemCount: 1, totalQty: 2, isCreditSale: false, hasMixedSales: false }], totals: { itemCount: 1, totalQty: 2, totalSales: companyId * 20, totalCost: companyId * 12, totalConfiguredCost: companyId * 12, costProfit: companyId * 8, configuredProfit: companyId * 8 } });
  if (url.pathname === "/api/offline-reports/opening-stock") return exact(200, { basisVersion: "opening-stock-atomic-v1", companyId, locationIds: [locationId], capturedAt, revision: `${prefix.toLowerCase()}-opening`, complete: true, totalGroups: 1, totalItems: 1, grandTotal: { opening: { quantity: companyId * 2 }, closing: { quantity: companyId } }, groups: [{ id: groupId, code: `${prefix}-GROUP`, name: `${prefix} Opening Group`, itemCount: 1, opening: { quantity: companyId * 2 }, closing: { quantity: companyId }, items: [{ id: stockItemId, code: `${prefix}-ITEM`, name: `${prefix} Opening Item`, uom: "EA", opening: { quantity: companyId * 2 }, closing: { quantity: companyId } }] }] });
  if (url.pathname === "/api/stock-transfers/list") return exact(200, [{ transferId: companyId * 1000 + 801, voucherId: companyId * 1000 + 802, voucherNumber: `${prefix}-TRANSFER`, voucherDate: BUSINESS_DATE, inventoryApplied: true, sourceLocationName: `${prefix} Warehouse A`, destinationLocationName: `${prefix} Warehouse B`, itemCount: 1, stockItemNames: [`${prefix} Transfer Item`], createdAt: capturedAt }]);
  if (url.pathname === "/api/reports/stock-in-sales") { const metrics = { openingStockQty: companyId, stockInQty: 4, stockOutQty: 3, closingStockQty: companyId + 1, closingStockValue: companyId * 10, totalSales: companyId * 20, costProfit: companyId * 8 }; return exact(200, { generatedAt: capturedAt, rowCount: 1, rows: [{ ...metrics, periodKey: `${prefix} Stock Sales`, periodStart: monthStart, periodEnd: BUSINESS_DATE }], summary: metrics }); }
  if (url.pathname === "/api/reports/item-market-analysis") return exact(200, { rows: [{ companyId, companyCode: code, companyName: `${prefix} Company`, code: `${prefix}-MARKET`, name: `${prefix} Market Item`, stockGroupName: `${prefix} Group`, importedQty: 10, soldQty: 4, revenue: companyId * 20, profit: companyId * 8, marginPct: 40, marketStatus: "strong" }], companySummaries: [{ companyId, itemCount: 1, importedQty: 10, soldQty: 4, revenue: companyId * 20, profit: companyId * 8, marginPct: 40 }], summary: { itemCount: 1, importedQty: 10, soldQty: 4, revenue: companyId * 20, profit: companyId * 8, marginPct: 40 }, generatedAt: capturedAt });
  if (url.pathname === "/api/offline-reports/stock-query-page") return exact(200, { basisVersion: "offline-stock-query-page-v1", companyId, capturedAt, completePage: true, scope: { page: 1, pageSize: 100, search: "", headerFilters: null }, data: [{ id: stockItemId, code: `${prefix}-QUERY`, name: `${prefix} Stock Query`, active: true }], page: 1, pageSize: 100, total: 1, totalPages: 1 });
  if (url.pathname === "/api/offline-reports/offload-search") return exact(200, { basisVersion: "offline-offload-search-v1", companyId, capturedAt, complete: true, query: "synthetic", rows: [{ itemName: `${prefix} Offload`, quantity: "2", rate: "3", lineTotal: "6", containerNumber: `${prefix}-OFFLOAD`, offloadDate: BUSINESS_DATE }] });
  if (url.pathname === `/api/offline-reports/location-stock-movements/${locationId}/stock-items/${stockItemId}/vouchers/2026/12`) return exact(200, { basisVersion: "offline-location-stock-movements-v1", companyId, capturedAt, complete: true, scope: { locationId, stockItemId, year: 2026, month: 12 }, data: { stockItem: { id: stockItemId, code: `${prefix}-ITEM`, name: `${prefix} Movement Item`, uom: "EA" }, location: { id: locationId, code: `${prefix}-WH`, name: `${prefix} Warehouse` }, year: 2026, month: 12, monthName: "December", transactions: [{ date: BUSINESS_DATE, vchType: "Stock Transfer", inwardQty: 2, outwardQty: 0, closingQty: companyId * 2, isOpeningBalance: false }], totals: { inwardQty: 2, outwardQty: 0, closingQty: companyId * 2 } } });
  if (url.pathname === `/api/offline-reports/ledger-monthly-summary/${accountId}`) { const months = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, monthName: new Date(2026, index, 1).toLocaleString("en", { month: "long" }), debit: index + companyId, credit: index, closingBalance: companyId * 10 + index })); return exact(200, { basisVersion: "offline-ledger-monthly-v1", companyId, capturedAt, complete: true, scope: { accountId, startDate: "2026-01-01", endDate: "2026-12-31" }, data: { account: { id: accountId, code: `${prefix}-CASH`, name: `${prefix} Cash` }, openingBalance: companyId, months, grandTotal: { debit: 78, credit: 66, closingBalance: companyId * 10 }, dateRange: { startDate: "2026-01-01", endDate: "2026-12-31" } } }); }
  if (url.pathname === `/api/offline-reports/ledger-period-summary/${accountId}/2026/12`) return exact(200, { basisVersion: "offline-ledger-period-v1", companyId, capturedAt, complete: true, scope: { accountId, year: 2026, month: 12, startDate: monthStart, endDate: "2026-12-31" }, data: { companyId, account: { id: accountId, code: `${prefix}-CASH`, name: `${prefix} Cash` }, startDate: monthStart, endDate: "2026-12-31", year: 2026, month: 12, monthName: "December", openingBalance: companyId, totals: { debit: companyId * 4, credit: companyId }, closingBalance: companyId * 4 } });
  if (url.pathname === "/api/offline-reports/pos-daybook") return exact(200, { basisVersion: "offline-pos-daybook-v1", companyId, capturedAt, complete: true, scope: { date: BUSINESS_DATE, locationId }, rows: [{ voucherType: "Sales", voucherDate: BUSINESS_DATE, optional: false, totalAmount: String(companyId * 5), currency: "USD", nativeZmwTotal: null, locationId, locationName: `${prefix} Till`, createdAt: capturedAt }] });
  if (url.pathname === "/api/pos/price-list") return exact(200, [{ stockItemId, code: `${prefix}-PRICE`, name: `${prefix} Price Item`, stockGroupName: `${prefix} Group`, sellingPrice: String(companyId * 3), quantity: String(companyId) }]);

  return null;
}

export function createPhonePreviewServer({ manualPreparation = false, publicRoot, accessHash, cookieSecret, now = Date.now, sessionTtlMs = 15 * 60_000, tls = null }) {
  if (!publicRoot || !accessHash || typeof cookieSecret !== "string" || cookieSecret.length < 32) throw new Error("OFFLINE_PHONE_PREVIEW_CONFIG_INVALID");
  const root = resolve(publicRoot);
  const sessions = new Map();

  function readSession(request) {
    const rawCookie = String(request.headers.cookie || "").split(";").map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE_NAME}=`));
    const token = rawCookie?.slice(COOKIE_NAME.length + 1) || "";
    const [sessionId, expiresText, signature] = token.split(".");
    const expiresAt = Number(expiresText);
    if (!sessionId || !Number.isSafeInteger(expiresAt) || !signature || expiresAt <= now()) return null;
    const unsigned = `${sessionId}.${expiresText}`;
    const expected = signCookie(unsigned, cookieSecret);
    const provided = Buffer.from(signature);
    if (provided.length !== expected.length || !timingSafeEqual(provided, Buffer.from(expected))) return null;
    const session = sessions.get(sessionId);
    if (!session || session.expiresAt !== expiresAt || session.expiresAt <= now()) return null;
    return session;
  }

  const handler = async (request, response) => {
    const url = new URL(request.url || "/", "https://preview.invalid");
    const method = request.method || "GET";

    if (url.pathname === "/api/health/ready" && method === "GET") return sendJson(response, 200, { ready: true, synthetic: true, version: PREVIEW_VERSION });
    if (url.pathname === "/pilot-access" && method === "GET") return accessPage(response);
    if (url.pathname === "/pilot-access" && method === "POST") {
      let candidate;
      try { candidate = new URLSearchParams(await readBody(request)).get("password") || ""; }
      catch { return accessPage(response, 400); }
      if (!(await passwordMatches(candidate, accessHash))) return accessPage(response, 401);
      const sessionId = randomBytes(24).toString("base64url");
      const expiresAt = now() + sessionTtlMs;
      sessions.set(sessionId, { expiresAt, activeCompanyId: 7, inventoryGenerations: new Map(), preparedSentinels: new Map() });
      const unsigned = `${sessionId}.${expiresAt}`;
      const cookie = `${COOKIE_NAME}=${unsigned}.${signCookie(unsigned, cookieSecret)}; Max-Age=${Math.max(1, Math.floor(sessionTtlMs / 1000))}; Path=/; Secure; HttpOnly; SameSite=Strict`;
      response.writeHead(303, { "Cache-Control": "no-store", Location: "/inventory?tab=by-location", "Set-Cookie": cookie });
      return response.end();
    }

    const session = readSession(request);
    if (!session) {
      if (url.pathname.startsWith("/api/")) return sendJson(response, 401, { error: "preview_access_required" });
      response.writeHead(303, { "Cache-Control": "no-store", Location: "/pilot-access" });
      return response.end();
    }

    if (method !== "GET" && method !== "HEAD") {
      if (url.pathname === "/api/auth/set-company" && method === "POST") {
        let companyId;
        try { companyId = Number(JSON.parse(await readBody(request)).companyId); }
        catch { return sendJson(response, 400, { error: "invalid_body" }); }
        if (!COMPANIES.some((company) => company.companyId === companyId)) return sendJson(response, 403, { error: "company_not_assigned" });
        session.activeCompanyId = companyId;
        return sendJson(response, 200, { companyId, companyRevision: `phone-preview-${companyId}` });
      }
      return sendJson(response, 405, { error: "preview_is_read_only" }, { Allow: "GET, HEAD" });
    }

    const companyId = session.activeCompanyId;
    if (url.pathname === "/api/health") return sendJson(response, 200, { status: "ok", synthetic: true });
    if (url.pathname === "/api/auth/me") return sendJson(response, 200, { id: "synthetic-phone-user", username: "synthetic-phone", role: "Developer", active: true });
    if (url.pathname === "/api/auth/session-company") return sendJson(response, 200, { companyId, companyRevision: `phone-preview-${companyId}` });
    if (url.pathname === "/api/user/companies") return sendJson(response, 200, COMPANIES);
    if (url.pathname === "/api/phone-preview/version") {
      const fixture = companyFixture(companyId);
      const preparedSentinels = [...session.preparedSentinels.entries()]
        .sort(([left], [right]) => left - right)
        .map(([capturedCompanyId, sentinel]) => ({ companyId: capturedCompanyId, sentinel }));
      if (manualPreparation) {
        return sendJson(response, 200, { version: "offline-phone-preview-v1", syntheticOnly: true, preparedSentinels });
      }
      return sendJson(response, 200, {
        version: PREVIEW_VERSION,
        syntheticOnly: true,
        applicationBase: "1a083f88d1acde6dad462d53dd526116e8befc6b",
        businessDate: BUSINESS_DATE,
        locationId: fixture.locationId,
        stockItemId: fixture.stockItemId,
        accountId: fixture.accountId,
        supplierId: fixture.supplierId,
        companyCodes: ["BETA", "ZM"],
        preparedSentinels,
      });
    }
    if (url.pathname.startsWith("/api/")) {
      const fixture = syntheticRead(url, companyId, session);
      if (fixture) return sendJson(response, fixture.status, fixture.body, fixture.headers);
      return sendJson(response, 404, { error: "preview_endpoint_unavailable", path: url.pathname });
    }

    let file = resolve(root, `.${url.pathname}`);
    if (file !== root && !file.startsWith(`${root}${sep}`)) return sendJson(response, 404, { error: "not_found" });
    try { if ((await stat(file)).isDirectory()) file = join(file, "index.html"); }
    catch { file = join(root, "index.html"); }
    try {
      const body = await readFile(file);
      response.writeHead(200, { "Cache-Control": url.pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-store", "Content-Type": CONTENT_TYPES[extname(file)] || "application/octet-stream" });
      return response.end(method === "HEAD" ? undefined : body);
    } catch {
      return sendJson(response, 404, { error: "not_found" });
    }
  };
  return tls ? createSecureServer(tls, handler) : createServer(handler);
}
