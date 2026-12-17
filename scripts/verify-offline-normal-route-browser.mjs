import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import puppeteer from "puppeteer";
import { buildOfflineNormalRouteSeed } from "./lib/offline-normal-route-seed.mjs";
import { daybookPagesFixture, inventoryPagesFixture, salesDetailPagesFixture, stockItemPagesFixture } from "./lib/offline-normal-route-fixtures.mjs";

const publicRoot = resolve("dist/public");
const workspaceFile = (await readdir(join(publicRoot, "assets"))).find((name) => /^OfflineSavedWorkspace-.*\.js$/.test(name));
if (!workspaceFile) throw new Error("OFFLINE_NORMAL_ROUTE_WORKSPACE_ASSET_MISSING");
const workspaceAsset = `/assets/${workspaceFile}`;
const offlineCacheFile = (await readdir(join(publicRoot, "assets"))).find((name) => /^offlineReadCache-.*\.js$/.test(name));
if (!offlineCacheFile) throw new Error("OFFLINE_NORMAL_ROUTE_CACHE_ASSET_MISSING");
const offlineCacheAsset = `/assets/${offlineCacheFile}`;
const passphrase = "synthetic-offline-passphrase";
const verifyPrepareUi = process.env.VERIFY_OFFLINE_PREP_UI === "1";
const chrome = process.env.CHROME_BIN || (await puppeteer.executablePath());
const profile = await mkdtemp(join(tmpdir(), "erp-offline-normal-route-"));
const seedJs = await buildOfflineNormalRouteSeed({ passphrase, verifyPrepareUi });

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg" };
let prepareGeneration = 0;
let daybookPrepareRequests = 0;
let inventoryPrepareRequests = 0;
let stockItemsPrepareRequests = 0;
let salesDetailPrepareRequests = 0;
let singleCapturePrepareRequests = 0;
const server = createServer(async (request, response) => {
  const url = new URL(request.url || "/", "http://localhost");
  if (url.pathname === "/seed.mjs") {
    response.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" });
    return response.end(seedJs);
  }
  if (url.pathname === "/api/auth/me") {
    response.writeHead(200, { "Content-Type": "application/json" });
    return response.end(JSON.stringify({ id: "synthetic-user", username: "synthetic", role: "Developer", active: true }));
  }
  if (url.pathname === "/api/auth/session-company") {
    response.writeHead(200, { "Content-Type": "application/json" });
    return response.end(JSON.stringify({ companyId: 7 }));
  }
  if (url.pathname === "/api/user/companies") {
    response.writeHead(200, { "Content-Type": "application/json" });
    return response.end(JSON.stringify([{ companyId: 7, companyName: "Synthetic Company", companyActive: true, companyType: "erp" }]));
  }
  if (verifyPrepareUi && url.pathname.startsWith("/api/")) {
    if (request.headers["x-erp-offline-core-read"] === "1") {
      if (url.pathname === "/api/company-settings") prepareGeneration++;
      await new Promise((resolveDelay) => setTimeout(resolveDelay, prepareGeneration >= 2 ? 2000 : 75));
    }
    const scope = { "Content-Type": "application/json", "X-ERP-Offline-Core-Scope": "7:synthetic-user", "X-ERP-Offline-Read-Scope": "7:synthetic-user" };
    if (url.pathname === "/api/daybook" && url.searchParams.get("profile") === "offline-pages") {
      daybookPrepareRequests++;
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify(daybookPagesFixture(url)));
    }
    if (url.pathname === "/api/offline-reports/inventory-pages") {
      inventoryPrepareRequests++;
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify(inventoryPagesFixture(prepareGeneration)));
    }
    if (url.pathname === "/api/stock-items" && url.searchParams.get("profile") === "offline-pages") {
      stockItemsPrepareRequests++;
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify(stockItemPagesFixture()));
    }
    if (url.pathname === "/api/reports/stock-in-sales/detail" && url.searchParams.get("profile") === "offline-pages") {
      salesDetailPrepareRequests++;
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify(salesDetailPagesFixture()));
    }
    const singleCaptureFixture =
      url.pathname === "/api/containers/active" ? [{ id: 701, containerNumber: "PREPARED-CONTAINER", status: "IN_TRANSIT", importDate: "2026-12-01", eta: "2026-12-20", itemName: "Prepared goods", supplierName: "SECRET-SUPPLIER", totalValue: 999 }] :
      url.pathname === "/api/ledger-accounts" ? [{ id: 702, code: "PREP", name: "Prepared ledger", active: true, openingBalance: "999" }] :
      url.pathname === "/api/suppliers" ? [{ id: 703, code: "SUP", legalName: "Prepared supplier", active: true, phone: "SECRET-PHONE" }] :
      url.pathname === "/api/customers" ? [{ id: 704, code: "CUS", legalName: "Prepared customer", active: true, email: "SECRET-EMAIL" }] :
      url.pathname === "/api/pos/customers" ? [{ id: 705, legalName: "Prepared POS customer", balance: 25, balanceSide: "Dr", phone: "SECRET-PHONE" }] :
      url.pathname === "/api/pos/price-list" ? [{ stockItemId: 706, code: "PRICE", name: "Prepared price", stockGroupName: "Prepared group", sellingPrice: "12.50", quantity: "4", costPrice: "SECRET-COST" }] : null;
    if (singleCaptureFixture) {
      singleCapturePrepareRequests++;
      response.writeHead(200, { ...scope, "Content-Type": "application/json" });
      return response.end(JSON.stringify(singleCaptureFixture));
    }
    if (url.pathname === "/api/offline-reports/combined-inventory") {
      singleCapturePrepareRequests++;
      response.writeHead(200, scope);
      return response.end(JSON.stringify({ basisVersion: "combined-inventory-atomic-v1", companyId: 7, locationIds: [61], capturedAt: "2026-12-11T12:00:00.000Z", complete: true, rows: [{ stockItemId: 707, stockItemCode: "COMBINED", stockItemName: "Prepared combined item", stockGroupName: "Prepared group", inHandQty: 2, otwQty: 3, totalQty: 5, combinedValue: "SECRET-VALUE" }] }));
    }
    if (url.pathname === "/api/offline-reports/net-position-summary") {
      singleCapturePrepareRequests++;
      response.writeHead(200, scope);
      return response.end(JSON.stringify({ basisVersion: "net-position-canonical-v3-3868", companyId: 7, currency: "USD", asOf: "2026-12-11", forUsTotal: 900, onUsTotal: 123, netPosition: 777, netPositionLabel: "Prepared canonical net position", capturedAt: "2026-12-11T12:00:00.000Z", rawLedger: "SECRET-LEDGER" }));
    }
    if (url.pathname === "/api/reports/net-profit-statement") {
      singleCapturePrepareRequests++;
      response.writeHead(200, scope);
      return response.end(JSON.stringify({ basisVersion: "net-profit-statement-canonical-v1", companyId: 7, currency: "USD", startDate: "2026-12-01", endDate: "2026-12-11", capturedAt: "2026-12-11T12:00:00.000Z", netPosition: 200, leftPane: { openingStock: { value: 0 }, purchaseAccounts: { total: 22, count: 1, accounts: [] }, directExpenses: { total: 0, count: 0, accounts: [] }, tradingTotal: 22, grossProfit: 200, indirectExpenses: { total: 0, count: 0, accounts: [] }, netProfit: 200 }, rightPane: { salesAccounts: { total: 222, count: 1, accounts: [] }, directIncomes: { total: 0, count: 0, accounts: [] }, closingStock: { value: 0 }, tradingTotal: 222, grossProfitBf: 200, indirectIncomes: { total: 0, count: 0, accounts: [] }, total: 222 }, rawVouchers: [{ description: "SECRET-PREPARED-NARRATION" }] }));
    }
    if (url.pathname === "/api/supplier-profit-reconciliation/report") {
      singleCapturePrepareRequests++;
      response.writeHead(200, scope);
      return response.end(JSON.stringify({ basisVersion: "supplier-profit-reconciliation-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z", complete: true, detailsTruncated: false, itemsTruncated: false, supplier: { id: 2, name: "Prepared supplier exact", phone: "SECRET-CONTACT" }, groupId: null, dateRange: { from: "2026-12-01", to: "2026-12-11" }, grouping: "daily", totals: { salesRevenue: 144, recordedCogs: 100, salesReportProfit: 44 }, periods: [], items: [], saleDetails: [{ voucher: "SECRET-VOUCHER" }], warnings: [] }));
    }
    if (url.pathname === "/api/dashboard/sales-report-comparison" && url.searchParams.get("offlineScope") === "exact-v1") {
      singleCapturePrepareRequests++;
      response.writeHead(200, scope);
      return response.end(JSON.stringify({ basisVersion: "sales-comparison-exact-v1", companyIds: [7, 8], companyCodes: ["SYN", "TWO"], companies: [{ id: 7, code: "SYN", name: "Prepared Alpha" }, { id: 8, code: "TWO", name: "Prepared Beta" }], startDate: "2026-12-01", endDate: "2026-12-11", capturedAt: "2026-12-11T12:00:00.000Z", complete: true, rows: [{ stockItemId: 4, stockItemCode: "P-4", stockItemName: "Prepared comparison item", stockGroupName: "Group", quantity: 2, totalSales: 88, costProfit: 22, companyId: 7, companyCode: "SYN", companyName: "Prepared Alpha" }], rawTransactions: [{ secret: "SECRET-COMPARISON" }] }));
    }
    if (url.pathname === "/api/offline-reports/sales-summary") {
      singleCapturePrepareRequests++;
      response.writeHead(200, scope);
      return response.end(JSON.stringify({ basisVersion: "sales-summary-exact-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z", complete: true, scope: { startDate: "2026-12-01", endDate: "2026-12-11", grouping: "monthly", mergeView: true, profitFilter: "positive", search: "fabric", locationIds: [61], stockGroupIds: [91] }, groups: [{ date: "2026-12-01", dateKey: "2026-12", displayDate: "December 2026", totalSales: 144, totalCost: 100, totalConfiguredCost: 100, costProfit: 44, configuredProfit: 44, itemCount: 3, totalQty: 4, isCreditSale: false, hasMixedSales: false, customerName: "SECRET-SUMMARY-CUSTOMER" }], totals: { itemCount: 3, totalQty: 4, totalSales: 144, totalCost: 100, totalConfiguredCost: 100, costProfit: 44, configuredProfit: 44, rawVoucherTotal: 999 }, rawRows: [{ voucherNumber: "SECRET-SUMMARY-VOUCHER" }] }));
    }
    if (url.pathname === "/api/offline-reports/opening-stock") {
      singleCapturePrepareRequests++;
      const suffix = prepareGeneration >= 3 ? "B" : "A";
      response.writeHead(200, scope);
      return response.end(JSON.stringify({
        basisVersion: "opening-stock-atomic-v1", companyId: 7, locationIds: [61],
        capturedAt: "2026-12-11T12:00:00.000Z", revision: `opening-${suffix}`, complete: true,
        totalGroups: 1, totalItems: 1,
        grandTotal: { opening: { quantity: suffix === "B" ? 15 : 10 }, closing: { quantity: suffix === "B" ? 13 : 8 } },
        groups: [{ id: 91, code: "CLOTH", name: `Prepared opening ${suffix}`, itemCount: 1,
          opening: { quantity: suffix === "B" ? 15 : 10 }, closing: { quantity: suffix === "B" ? 13 : 8 },
          items: [{ id: 41, code: "SYN-041", name: `Prepared opening item ${suffix}`, uom: "BL",
            opening: { quantity: suffix === "B" ? 15 : 10 }, closing: { quantity: suffix === "B" ? 13 : 8 },
            openingRate: "SECRET-OPENING-RATE", openingValue: "SECRET-OPENING-VALUE" }],
        }],
      }));
    }
    if (url.pathname === "/api/stock-transfers/list") {
      singleCapturePrepareRequests++;
      const suffix = prepareGeneration >= 3 ? "B" : "A";
      response.writeHead(200, scope);
      return response.end(JSON.stringify([{
        transferId: 801,
        voucherId: 802,
        voucherNumber: `PREPARED-TRANSFER-${suffix}`,
        voucherDate: "2026-12-10",
        notes: "SECRET-TRANSFER-NOTE",
        inventoryApplied: true,
        sourceLocationName: "Prepared Warehouse A",
        destinationLocationName: "Prepared Warehouse B",
        itemCount: 1,
        totalAmount: 999,
        stockItemNames: [`Prepared transfer item ${suffix}`],
        createdAt: "2026-12-10T10:00:00.000Z",
      }]));
    }
    if (url.pathname === "/api/reports/stock-in-sales") {
      singleCapturePrepareRequests++;
      const suffix = prepareGeneration >= 3 ? "B" : "A";
      const metrics = { openingStockQty: 10, stockInQty: 4, stockOutQty: 3, closingStockQty: 11, closingStockValue: 110, totalSales: suffix === "B" ? 160 : 60, costProfit: suffix === "B" ? 45 : 20 };
      response.writeHead(200, scope);
      return response.end(JSON.stringify({ generatedAt: "2026-12-11T12:00:00.000Z", rowCount: 1, rows: [{ ...metrics, periodKey: `Prepared stock sales ${suffix}`, periodStart: "2026-12-01", periodEnd: "2026-12-11", privateReconciliation: "SECRET-STOCK-SALES" }], summary: metrics, rawRows: [{ voucher: "SECRET-STOCK-SALES" }] }));
    }
    if (url.pathname === "/api/reports/item-market-analysis") {
      singleCapturePrepareRequests++;
      const suffix = prepareGeneration >= 3 ? "B" : "A";
      response.writeHead(200, scope);
      return response.end(JSON.stringify({
        rows: [{ companyId: 7, companyCode: "SYN", companyName: "Synthetic Company", code: `MARKET-${suffix}`, name: `Prepared market item ${suffix}`, stockGroupName: "Cloth", importedQty: 10, soldQty: 4, revenue: 80, profit: 20, marginPct: 25, marketStatus: "strong", purchaseValue: "SECRET-PURCHASE" }],
        companySummaries: [{ companyId: 7, itemCount: 1, importedQty: 10, soldQty: 4, revenue: 80, profit: 20, marginPct: 25 }],
        summary: { itemCount: 1, importedQty: 10, soldQty: 4, revenue: 80, profit: 20, marginPct: 25 }, generatedAt: "SECRET-GENERATED",
      }));
    }
    if (url.pathname === "/api/offline-reports/stock-query-page") {
      singleCapturePrepareRequests++;
      const suffix = prepareGeneration >= 3 ? "B" : "A";
      response.writeHead(200, scope);
      return response.end(JSON.stringify({
        basisVersion: "offline-stock-query-page-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z",
        completePage: true, scope: { page: 1, pageSize: 100, search: "fabric", headerFilters: null },
        data: [{ id: 910, code: `QUERY-${suffix}`, name: `Prepared Stock Query ${suffix}`, active: true }],
        page: 1, pageSize: 100, total: 1, totalPages: 1, secretCost: "SECRET-QUERY-COST",
      }));
    }
    if (url.pathname === "/api/offline-reports/offload-search") {
      singleCapturePrepareRequests++;
      const suffix = prepareGeneration >= 3 ? "B" : "A";
      response.writeHead(200, scope);
      return response.end(JSON.stringify({
        basisVersion: "offline-offload-search-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z", complete: true, query: "fabric",
        rows: [{ itemName: `Prepared offload ${suffix}`, quantity: "2", rate: "3", lineTotal: "6", containerNumber: `OFFLOAD-${suffix}`, offloadDate: "2026-12-05", supplierName: "SECRET-OFFLOAD-SUPPLIER" }],
      }));
    }
    if (url.pathname === "/api/offline-reports/location-stock-movements/61/stock-items/41/vouchers/2026/12") {
      singleCapturePrepareRequests++;
      const suffix = prepareGeneration >= 3 ? "B" : "A";
      response.writeHead(200, scope);
      return response.end(JSON.stringify({
        basisVersion: "offline-location-stock-movements-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z", complete: true,
        scope: { locationId: 61, stockItemId: 41, year: 2026, month: 12 },
        data: { stockItem: { id: 41, code: "SYN-041", name: `Prepared movement ${suffix}`, uom: "kg" }, location: { id: 61, code: "LUS", name: "Prepared Warehouse" }, year: 2026, month: 12, monthName: "December", transactions: [{ date: "2026-12-05", vchType: "Stock Transfer", inwardQty: 2, outwardQty: 0, closingQty: suffix === "B" ? 12 : 10, isOpeningBalance: false, closingRate: "SECRET-MOVEMENT-RATE" }], totals: { inwardQty: 2, outwardQty: 0, closingQty: suffix === "B" ? 12 : 10 } },
      }));
    }
    if (url.pathname === "/api/offline-reports/ledger-monthly-summary/12") {
      singleCapturePrepareRequests++;
      const suffix = prepareGeneration >= 3 ? "B" : "A";
      const months = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, monthName: new Date(2026, index, 1).toLocaleString("en", { month: "long" }), debit: index + 1, credit: index, closingBalance: -10 - index }));
      response.writeHead(200, scope);
      return response.end(JSON.stringify({ basisVersion: "offline-ledger-monthly-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z", complete: true,
        scope: { accountId: 12, startDate: "2026-01-01", endDate: "2026-12-31" },
        data: { account: { id: 12, code: "PREP-CASH", name: `Prepared Cash ${suffix}` }, openingBalance: -10, months,
          grandTotal: { debit: 78, credit: 66, closingBalance: -22 }, dateRange: { startDate: "2026-01-01", endDate: "2026-12-31" } } }));
    }
    if (url.pathname === "/api/offline-reports/ledger-period-summary/12/2026/12") {
      singleCapturePrepareRequests++;
      const suffix = prepareGeneration >= 3 ? "B" : "A";
      response.writeHead(200, scope);
      return response.end(JSON.stringify({ basisVersion: "offline-ledger-period-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z", complete: true,
        scope: { accountId: 12, year: 2026, month: 12, startDate: "2026-12-01", endDate: "2026-12-31" },
        data: { companyId: 7, account: { id: 12, code: "PREP-CASH", name: `Prepared Cash ${suffix}` }, startDate: "2026-12-01", endDate: "2026-12-31", year: 2026, month: 12, monthName: "December", openingBalance: -10, totals: { debit: suffix === "B" ? 25 : 20, credit: 15 }, closingBalance: suffix === "B" ? -20 : -15 } }));
    }
    if (url.pathname === "/api/offline-reports/pos-daybook") {
      singleCapturePrepareRequests++;
      const suffix = prepareGeneration >= 3 ? "B" : "A";
      response.writeHead(200, scope);
      return response.end(JSON.stringify({ basisVersion: "offline-pos-daybook-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z", complete: true,
        scope: { date: "2026-12-11", locationId: 61 }, rows: [{ voucherType: "Sales", voucherDate: "2026-12-11", optional: false,
          totalAmount: suffix === "B" ? "35" : "25", currency: "USD", nativeZmwTotal: null, locationId: 61,
          locationName: `Prepared till ${suffix}`, createdAt: "2026-12-11T08:00:00.000Z" }] }));
    }
    const objects = new Set(["/api/company-settings", "/api/my-erp-pages"]);
    const paged = url.pathname === "/api/inventory"
      ? { data: [{ inventoryId: 71, locationId: 61, locationName: "Lusaka Warehouse", stockItemId: 41, stockItemCode: "SYN-041", stockItemName: "Synthetic cloth", stockItemUom: "kg", quantity: "12.5" }], total: 1, page: 1, pageSize: 1, totalPages: 1 }
      : null;
    response.writeHead(200, scope);
    return response.end(JSON.stringify(paged ?? (objects.has(url.pathname) ? {} : [])));
  }
  if (url.pathname.startsWith("/api/")) {
    response.writeHead(404, { "Content-Type": "application/json" });
    return response.end("{}");
  }
  let file = resolve(publicRoot, "." + url.pathname);
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
  } catch {
    file = join(publicRoot, "index.html");
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
const address = server.address();
if (!address || typeof address === "string") throw new Error("OFFLINE_NORMAL_ROUTE_SERVER_UNAVAILABLE");
const origin = `http://127.0.0.1:${address.port}`;

async function launch() {
  return puppeteer.launch({ headless: true, executablePath: chrome, userDataDir: profile, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
}

let browser;
let serverOpen = true;
try {
  browser = await launch();
  let page = await browser.newPage();
  await page.goto(`${origin}/containers`, { waitUntil: "networkidle0" });
  const offlineReadsBuild = await page.evaluate(() => document.documentElement.dataset.offlinePageReads);
  assert.equal(
    offlineReadsBuild,
    "enabled",
    "OFFLINE_NORMAL_ROUTE_BUILD_FLAG_MISSING: rebuild with VITE_OFFLINE_PAGE_READS_ENABLED=1 npm run build"
  );
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker?.ready)?.active));
  if (!await page.evaluate(() => Boolean(navigator.serviceWorker.controller))) {
    await page.reload({ waitUntil: "networkidle0" });
  }
  if (verifyPrepareUi) {
    await page.click('[data-testid="offline-read-preparation"]');
    await page.waitForSelector('#offline-vault-passphrase');
    await page.evaluate(() => {
      const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save Daybook for an exact date range"));
      const checkbox = label?.querySelector('input[type="checkbox"]');
      if (!(checkbox instanceof HTMLInputElement)) throw new Error("OFFLINE_DAYBOOK_SCOPE_CHECKBOX_MISSING");
      if (!checkbox.checked) checkbox.click();
    });
    await page.waitForFunction(() => {
      const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save Daybook for an exact date range"));
      const checkbox = label?.querySelector('input[type="checkbox"]');
      return checkbox instanceof HTMLInputElement && checkbox.checked;
    });
    await page.evaluate(() => {
      for (const name of ["Containers", "Accounts", "Parties", "POS Customers"]) {
        const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes(`Save ${name}`));
        const checkbox = label?.querySelector('input[type="checkbox"]');
        if (!(checkbox instanceof HTMLInputElement)) throw new Error(`OFFLINE_SINGLE_CAPTURE_CHECKBOX_MISSING:${name}`);
        if (!checkbox.checked) checkbox.click();
      }
      const price = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Price List location ID"))?.querySelector("input");
      if (!(price instanceof HTMLInputElement)) throw new Error("OFFLINE_PRICE_LIST_LOCATION_MISSING");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(price, "61");
      price.dispatchEvent(new Event("input", { bubbles: true }));
      price.dispatchEvent(new Event("change", { bubbles: true }));
      const combined = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save complete Combined Inventory"))?.querySelector('input[type="checkbox"]');
      if (!(combined instanceof HTMLInputElement)) throw new Error("OFFLINE_COMBINED_INVENTORY_CHECKBOX_MISSING");
      if (!combined.checked) combined.click();
      const netDate = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Net Position as-of date"))?.querySelector("input");
      if (!(netDate instanceof HTMLInputElement)) throw new Error("OFFLINE_NET_POSITION_DATE_MISSING");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(netDate, "2026-12-11");
      netDate.dispatchEvent(new Event("input", { bubbles: true }));
      netDate.dispatchEvent(new Event("change", { bubbles: true }));
      for (const [text, value] of [["Net Profit start date", "2026-12-01"], ["Net Profit end date", "2026-12-11"]]) {
        const input = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes(text))?.querySelector("input");
        if (!(input instanceof HTMLInputElement)) throw new Error(`OFFLINE_NET_PROFIT_DATE_MISSING:${text}`);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
      const opening = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save Opening Stock summary and grouped detail"))?.querySelector('input[type="checkbox"]');
      if (!(opening instanceof HTMLInputElement)) throw new Error("OFFLINE_OPENING_STOCK_CHECKBOX_MISSING");
      if (!opening.checked) opening.click();
      const openingLocations = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Opening Stock location IDs"))?.querySelector("input");
      if (!(openingLocations instanceof HTMLInputElement)) throw new Error("OFFLINE_OPENING_STOCK_LOCATIONS_MISSING");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(openingLocations, "61");
      openingLocations.dispatchEvent(new Event("input", { bubbles: true }));
      openingLocations.dispatchEvent(new Event("change", { bubbles: true }));
      for (const labelText of ["Save exact Supplier Profit", "Save exact Sales Comparison", "Save exact Sales Summary", "Save exact Stock Transfer History", "Save exact Stock & Sales summary", "Save exact active-company Item Market", "Save exact Stock Query page", "Save exact Offload Search", "Save exact Location Stock Movements month", "Save exact Account Monthly Summary", "Save exact Account Period Summary", "Save exact POS Daybook day"]) {
        const checkbox = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes(labelText))?.querySelector('input[type="checkbox"]');
        if (!(checkbox instanceof HTMLInputElement)) throw new Error(`OFFLINE_REPORT_CHECKBOX_MISSING:${labelText}`);
        if (!checkbox.checked) checkbox.click();
      }
    });
    await page.waitForFunction(() => document.body.innerText.includes("Supplier ID") && document.body.innerText.includes("Company codes (comma-separated)") && document.body.innerText.includes("Sales Summary search") && document.body.innerText.includes("Transfer History start date") && document.body.innerText.includes("Stock & Sales search") && document.body.innerText.includes("Item Market search") && document.body.innerText.includes("Stock Query page") && document.body.innerText.includes("Offload search") && document.body.innerText.includes("Movement location ID") && document.body.innerText.includes("Monthly summary account ID") && document.body.innerText.includes("Period summary account ID") && document.body.innerText.includes("Permitted POS location ID"));
    await page.evaluate(() => {
      const values = [["Supplier ID", "2"], ["Supplier Profit start date", "2026-12-01"], ["Supplier Profit end date", "2026-12-11"], ["Company codes (comma-separated)", "SYN,TWO"], ["Comparison start date", "2026-12-01"], ["Comparison end date", "2026-12-11"], ["Sales Summary start date", "2026-12-01"], ["Sales Summary end date", "2026-12-11"], ["Sales Summary search", "fabric"], ["Sales Summary location IDs", "61"], ["Sales Summary stock group IDs", "91"], ["Transfer History start date", "2026-12-01"], ["Transfer History end date", "2026-12-11"], ["Stock & Sales start date", "2026-12-01"], ["Stock & Sales end date", "2026-12-11"], ["Stock & Sales location IDs", "61"], ["Stock & Sales stock group IDs", "91"], ["Stock & Sales search", "fabric"], ["Item Market start date", "2026-12-01"], ["Item Market end date", "2026-12-11"], ["Item Market stock group names", "Cloth"], ["Item Market search", "fabric"], ["Stock Query page", "1"], ["Stock Query search", "fabric"], ["Offload search", "fabric"], ["Movement location ID", "61"], ["Movement stock item ID", "41"], ["Movement year", "2026"], ["Movement month", "12"], ["Monthly summary account ID", "12"], ["Calendar year", "2026"], ["Period summary account ID", "12"], ["Permitted POS location ID", "61"], ["POS Daybook date", "2026-12-11"]];
      for (const [text, value] of values) {
        const input = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes(text))?.querySelector("input");
        if (!(input instanceof HTMLInputElement)) throw new Error(`OFFLINE_REPORT_INPUT_MISSING:${text}`);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true }));
      }
      const grouping = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Sales Summary grouping"))?.querySelector("select");
      const profit = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Sales Summary profit filter"))?.querySelector("select");
      const merge = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Merge cash and credit sales"))?.querySelector('input[type="checkbox"]');
      if (!(grouping instanceof HTMLSelectElement) || !(profit instanceof HTMLSelectElement) || !(merge instanceof HTMLInputElement)) throw new Error("OFFLINE_SALES_SUMMARY_FILTER_MISSING");
      grouping.value = "monthly"; grouping.dispatchEvent(new Event("change", { bubbles: true }));
      profit.value = "positive"; profit.dispatchEvent(new Event("change", { bubbles: true }));
      if (!merge.checked) merge.click();
      const stockSalesGrouping = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Stock & Sales grouping"))?.querySelector("select");
      if (!(stockSalesGrouping instanceof HTMLSelectElement)) throw new Error("OFFLINE_STOCK_SALES_GROUPING_MISSING");
      stockSalesGrouping.value = "monthly"; stockSalesGrouping.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.evaluate(() => {
      const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save complete Sales Detail pages"));
      const checkbox = label?.querySelector('input[type="checkbox"]');
      if (!(checkbox instanceof HTMLInputElement)) throw new Error("OFFLINE_SALES_DETAIL_SCOPE_CHECKBOX_MISSING");
      if (!checkbox.checked) checkbox.click();
    });
    await page.waitForFunction(() => {
      const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save complete Sales Detail pages"));
      return label?.querySelector('input[type="checkbox"]') instanceof HTMLInputElement && label.querySelector('input[type="checkbox"]').checked;
    });
    await page.evaluate(() => {
      const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save complete Inventory pages"));
      const checkbox = label?.querySelector('input[type="checkbox"]');
      if (!(checkbox instanceof HTMLInputElement)) throw new Error("OFFLINE_INVENTORY_SCOPE_CHECKBOX_MISSING");
      if (!checkbox.checked) checkbox.click();
    });
    await page.evaluate(() => {
      const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save complete Stock Items pages"));
      const checkbox = label?.querySelector('input[type="checkbox"]');
      if (!(checkbox instanceof HTMLInputElement)) throw new Error("OFFLINE_STOCK_ITEMS_SCOPE_CHECKBOX_MISSING");
      if (!checkbox.checked) checkbox.click();
    });
    await page.waitForFunction(() => {
      const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save complete Stock Items pages"));
      const checkbox = label?.querySelector('input[type="checkbox"]');
      return checkbox instanceof HTMLInputElement && checkbox.checked;
    });
    await page.evaluate(() => {
      const save = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === "Save preparation scope");
      if (!(save instanceof HTMLButtonElement)) throw new Error("OFFLINE_SCOPE_SAVE_MISSING");
      save.click();
    });
    await page.waitForFunction(() => document.body.innerText.includes("Exact preparation scope saved."));
    const selectedPreparation = await page.evaluate(() => [...Array(localStorage.length)].map((_, index) => {
      const key = localStorage.key(index); return key?.startsWith("erp:offline-preparation-selections:") ? localStorage.getItem(key) : null;
    }).find(Boolean));
    assert.deepEqual(
      [JSON.parse(selectedPreparation || "null")?.stockItems?.enabled, JSON.parse(selectedPreparation || "null")?.inventory?.enabled, JSON.parse(selectedPreparation || "null")?.salesDetail?.enabled, JSON.parse(selectedPreparation || "null")?.singleCapture?.priceListLocationId, JSON.parse(selectedPreparation || "null")?.singleCapture?.combinedInventory, JSON.parse(selectedPreparation || "null")?.singleCapture?.netPositionToDate, JSON.parse(selectedPreparation || "null")?.singleCapture?.netProfitStartDate, JSON.parse(selectedPreparation || "null")?.singleCapture?.netProfitEndDate, JSON.parse(selectedPreparation || "null")?.singleCapture?.salesSummary, JSON.parse(selectedPreparation || "null")?.singleCapture?.openingStockLocationIds, JSON.parse(selectedPreparation || "null")?.singleCapture?.transferHistory, JSON.parse(selectedPreparation || "null")?.singleCapture?.stockInSales, JSON.parse(selectedPreparation || "null")?.singleCapture?.itemMarket, JSON.parse(selectedPreparation || "null")?.singleCapture?.stockQueryPage, JSON.parse(selectedPreparation || "null")?.singleCapture?.offloadSearch, JSON.parse(selectedPreparation || "null")?.singleCapture?.locationStockMovements, JSON.parse(selectedPreparation || "null")?.singleCapture?.ledgerMonthly, JSON.parse(selectedPreparation || "null")?.singleCapture?.ledgerPeriod, JSON.parse(selectedPreparation || "null")?.singleCapture?.posDaybook],
      [true, true, true, 61, true, "2026-12-11", "2026-12-01", "2026-12-11", { startDate: "2026-12-01", endDate: "2026-12-11", grouping: "monthly", mergeView: true, profitFilter: "positive", search: "fabric", locationIds: [61], stockGroupIds: [91] }, [61], { startDate: "2026-12-01", endDate: "2026-12-11" }, { startDate: "2026-12-01", endDate: "2026-12-11", grouping: "monthly", locationIds: [61], stockGroupIds: [91], search: "fabric" }, { startDate: "2026-12-01", endDate: "2026-12-11", stockGroupNames: ["Cloth"], search: "fabric" }, { page: 1, pageSize: 100, search: "fabric" }, "fabric", { locationId: 61, stockItemId: 41, year: 2026, month: 12 }, { accountId: 12, year: 2026 }, { accountId: 12, year: 2026, month: 12 }, { locationId: 61, date: "2026-12-11" }],
      `OFFLINE_PAGE_SELECTION_NOT_SAVED:${selectedPreparation}`
    );
    await page.type('#offline-vault-passphrase', passphrase);
    await page.click('[data-testid="button-prepare-offline"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared offline scopes"), { timeout: 30000 });
    const firstLedger = await page.evaluate(() => document.body.innerText.includes("Inventory levels") && document.body.innerText.includes("complete"));
    assert.equal(firstLedger, true, "OFFLINE_PREP_UI_LEDGER_MISSING");
    const stockDeadline = Date.now() + 15000;
    while (inventoryPrepareRequests < 1 && Date.now() < stockDeadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
    while (stockItemsPrepareRequests < 1 && Date.now() < stockDeadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
    while (salesDetailPrepareRequests < 1 && Date.now() < stockDeadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
    while (singleCapturePrepareRequests < 22 && Date.now() < stockDeadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
    assert.equal(daybookPrepareRequests, 1, "OFFLINE_DAYBOOK_PREP_REQUEST_MISSING");
    assert.equal(inventoryPrepareRequests, 1, "OFFLINE_INVENTORY_PREP_REQUEST_MISSING");
    assert.equal(stockItemsPrepareRequests, 1, `OFFLINE_STOCK_ITEMS_PREP_REQUEST_MISSING:${await page.evaluate(() => document.body.innerText.slice(-1200))}`);
    assert.equal(salesDetailPrepareRequests, 1, "OFFLINE_SALES_DETAIL_PREP_REQUEST_MISSING");
    assert.ok(singleCapturePrepareRequests >= 22, `OFFLINE_SINGLE_CAPTURE_PREP_REQUESTS_MISSING:${await page.evaluate(() => document.body.innerText.slice(-1800))}`);
    const firstLedgerText = await page.$eval('[aria-label="Prepared offline scopes"]', (element) => element.textContent);
    await page.waitForFunction(() => {
      const prepare = document.querySelector('[data-testid="button-prepare-offline"]');
      const cancel = [...document.querySelectorAll("button")].some((item) => item.textContent?.includes("Cancel preparation"));
      return prepare instanceof HTMLButtonElement && !prepare.disabled && prepare.textContent?.includes("Update offline data") && !cancel;
    });
    await page.type('#offline-vault-passphrase', passphrase);
    await page.click('[data-testid="button-prepare-offline"]');
    const secondRunDeadline = Date.now() + 10000;
    while (prepareGeneration < 2 && Date.now() < secondRunDeadline) {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
    }
    assert.equal(prepareGeneration, 2, "OFFLINE_PREP_UI_SECOND_RUN_NOT_IN_FLIGHT");
    const cancelled = await page.evaluate(() => {
      const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.includes("Cancel preparation"));
      if (!(button instanceof HTMLButtonElement)) return false;
      button.click();
      return true;
    });
    assert.equal(cancelled, true, "OFFLINE_PREP_UI_CANCEL_MISSING");
    await page.waitForFunction(() => document.body.innerText.includes("previous valid offline data was kept"));
    await page.type('#offline-vault-passphrase', passphrase);
    await page.evaluate(() => {
      const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === "Unlock prepared data");
      if (!(button instanceof HTMLButtonElement)) throw new Error("OFFLINE_PREP_UI_UNLOCK_MISSING");
      button.click();
    });
    await page.waitForSelector('[aria-label="Prepared offline scopes"]');
    assert.equal(await page.$eval('[aria-label="Prepared offline scopes"]', (element) => element.textContent), firstLedgerText);
  }
  await page.addScriptTag({ url: `${origin}/seed.mjs`, type: "module" });
  await page.waitForFunction(() => typeof window.seedOfflineNormalRoute === "function");
  const seeded = await page.evaluate(() => window.seedOfflineNormalRoute());
  assert.equal(seeded.tickets, 1);
  assert.equal(seeded.mismatchedScopeRejected, true);
  assert.equal(seeded.staleBasisRejected, true);
  assert.equal(seeded.salesDetailBulkRejected, true);
  if (verifyPrepareUi) assert.equal(seeded.snapshots, 52, `OFFLINE_PREP_SNAPSHOT_COUNT:${seeded.snapshots}`);
  else assert.equal(seeded.snapshots, 33);
  if (verifyPrepareUi) {
    await page.type('#offline-vault-passphrase', passphrase);
    await page.click('[data-testid="button-prepare-offline"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared offline scopes"), { timeout: 30000 });
    const deadline = Date.now() + 30000;
    while (daybookPrepareRequests < 2 && Date.now() < deadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
    assert.equal(daybookPrepareRequests, 2, "OFFLINE_DAYBOOK_FINAL_PREP_REQUEST_MISSING");
    while (inventoryPrepareRequests < 2 && Date.now() < deadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
    assert.equal(inventoryPrepareRequests, 2, "OFFLINE_INVENTORY_FINAL_PREP_REQUEST_MISSING");
    while (stockItemsPrepareRequests < 2 && Date.now() < deadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
    assert.equal(stockItemsPrepareRequests, 2, "OFFLINE_STOCK_ITEMS_FINAL_PREP_REQUEST_MISSING");
    while (salesDetailPrepareRequests < 2 && Date.now() < deadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
    assert.equal(salesDetailPrepareRequests, 2, "OFFLINE_SALES_DETAIL_FINAL_PREP_REQUEST_MISSING");
    while (singleCapturePrepareRequests < 44 && Date.now() < deadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
    assert.ok(singleCapturePrepareRequests >= 44, `OFFLINE_SINGLE_CAPTURE_FINAL_PREP_REQUESTS_MISSING:${singleCapturePrepareRequests}`);
    await page.waitForFunction(() => {
      const prepare = document.querySelector('[data-testid="button-prepare-offline"]');
      return prepare instanceof HTMLButtonElement && !prepare.disabled && prepare.textContent?.includes("Update offline data");
    }, { timeout: 30000 });
    const finalPreparationText = await page.evaluate(() => document.body.innerText.slice(-2200));
    assert.doesNotMatch(finalPreparationText, /Preparation failed|capture invalid|not published/i, `OFFLINE_FINAL_PREP_FAILED:${finalPreparationText}`);
  }
  await page.evaluate(async (asset) => import(asset), workspaceAsset);
  await page.evaluate(async (asset) => {
    const response = await fetch(asset);
    if (!response.ok) throw new Error("offline cache chunk fetch failed");
  }, offlineCacheAsset);
  await page.evaluate(async (offlineAssets) => {
    const entry = [...document.querySelectorAll('script[type="module"][src]')]
      .map((script) => new URL(script.src).pathname)
      .find((path) => /^\/assets\/.*\.js$/.test(path));
    const resources = performance
      .getEntriesByType("resource")
      .map((item) => item.name)
      .filter((name) => /\/assets\/.*\.(?:js|css)$/.test(name));
    await Promise.all(resources.map((name) => fetch(name)));
    const preloads = [...document.querySelectorAll('link[rel="modulepreload"],link[rel="stylesheet"]')]
      .map((link) => new URL(link.href).pathname);
    const assets = [...new Set([...offlineAssets, ...preloads, ...resources.slice().reverse().map((name) => new URL(name).pathname)])].slice(0, 139);
    if (!entry || !navigator.serviceWorker.controller) throw new Error("offline shell prerequisites missing");
    await new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timeout = setTimeout(() => reject(new Error("offline shell timeout")), 30000);
      channel.port1.onmessage = (event) => {
        clearTimeout(timeout);
        event.data?.ready ? resolve() : reject(new Error("offline shell refused"));
      };
      navigator.serviceWorker.controller.postMessage({ type: "PREPARE_OFFLINE_SHELL", entry, assets }, [channel.port2]);
    });
  }, [workspaceAsset, offlineCacheAsset]);
  await browser.close();
  await new Promise((resolveClose) => server.close(resolveClose));
  serverOpen = false;

  browser = await launch();
  page = await browser.newPage();
  const offlineCdp = await page.createCDPSession();
  await offlineCdp.send("Network.enable");
  await offlineCdp.send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  const browserErrors = [];
  page.on("pageerror", (error) => browserErrors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") browserErrors.push(message.text());
  });
  page.on("requestfailed", (request) => browserErrors.push(`${request.failure()?.errorText}: ${request.url()}`));
  page.on("response", (response) => {
    if (response.status() >= 400) browserErrors.push(`${response.status()}: ${response.url()}`);
  });
  await page.goto(`${origin}/containers`, { waitUntil: "domcontentloaded" });
  try {
    await page.waitForSelector('input[type="password"]', { timeout: 30000 });
  } catch (error) {
    const state = await page.evaluate(async (browserErrors) => ({
      online: navigator.onLine,
      controlled: Boolean(navigator.serviceWorker?.controller),
      databases: await indexedDB.databases(),
      tickets: await new Promise((resolve) => {
        const open = indexedDB.open("ERPDatabase");
        open.onerror = () => resolve("open-error");
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("offlineColdStartTickets", "readonly");
          const count = tx.objectStore("offlineColdStartTickets").count();
          count.onsuccess = () => resolve(count.result);
          count.onerror = () => resolve("count-error");
        };
      }),
      browserErrors,
      text: document.body.innerText.slice(0, 1000),
    }), browserErrors);
    throw new Error(`Offline workspace did not open: ${JSON.stringify(state)}`, { cause: error });
  }
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-containers-heading"]', { timeout: 15000 });
  verification: {
  const text = await page.evaluate(() => document.body.innerText);
  assert.match(text, /Synthetic Company/);
  if (verifyPrepareUi) {
    await page.goto(`${origin}/daybook`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 });
    await page.type('input[type="password"]', passphrase);
    await page.click('button[type="submit"]');
    await page.waitForSelector('[data-testid="offline-daybook"]', { timeout: 15000 });
    await page.evaluate(() => {
      const selects = document.querySelectorAll('[data-testid="offline-daybook"] select');
      const picker = selects.item(selects.length - 1);
      if (!(picker instanceof HTMLSelectElement) || selects.length < 2)
        throw new Error(`OFFLINE_DAYBOOK_PAGE_PICKER_MISSING:${selects.length}:${document.body.innerText.slice(0, 800)}`);
      picker.value = "2";
      picker.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.waitForFunction(() => document.body.innerText.includes("PREPARED-DAYBOOK-PAGE-2"));
    const preparedText = await page.evaluate(() => document.body.innerText);
    assert.match(preparedText, /Prepared later page/);
    assert.match(preparedText, /one verified dataset revision/i);
    await page.click('a[href="/vouchers"]');
    await page.waitForSelector('[aria-labelledby="offline-voucher-list-heading"]', { timeout: 15000 });
    const voucherText = await page.evaluate(() => document.body.innerText);
    assert.match(voucherText, /101 USD/);
    assert.match(voucherText, /Creating, opening, editing, finalizing, importing, or posting vouchers requires a connection/);
    await page.goto(`${origin}/stock?tab=items`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 });
    await page.type('input[type="password"]', passphrase);
    await page.click('button[type="submit"]');
    await page.waitForSelector('[aria-labelledby="offline-stock-items-heading"]', { timeout: 15000 });
    const stockPicker = await page.evaluate(() => {
      const picker = [...document.querySelectorAll('[aria-labelledby="offline-stock-items-heading"] select')]
        .find((element) => element instanceof HTMLSelectElement && [...element.options].some((option) => option.value === "2"));
      if (!(picker instanceof HTMLSelectElement)) return null;
      const options = [...picker.options].map((option) => option.value);
      picker.selectedIndex = options.indexOf("2");
      picker.dispatchEvent(new Event("input", { bubbles: true }));
      picker.dispatchEvent(new Event("change", { bubbles: true }));
      return { options, value: picker.value };
    });
    assert.deepEqual(stockPicker, { options: ["1", "2"], value: "2" }, `OFFLINE_STOCK_ITEMS_PAGE_PICKER_MISSING:${JSON.stringify(stockPicker)}`);
    try {
      await page.waitForFunction(() => document.body.innerText.includes("PREPARED-STOCK-PAGE-2"), { timeout: 15000 });
    } catch (error) {
      throw new Error(`OFFLINE_STOCK_ITEMS_PAGE_2_NOT_RENDERED:${await page.evaluate(() => document.body.innerText.slice(-1600))}`, { cause: error });
    }
    const stockText = await page.evaluate(() => document.body.innerText);
    assert.match(stockText, /Prepared stock later page/);
    assert.match(stockText, /one verified dataset revision/i);
    await page.goto(`${origin}/sales-report/detail?endDate=2026-12-11&startDate=2026-12-11`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 });
    await page.type('input[type="password"]', passphrase);
    await page.click('button[type="submit"]');
    try {
      await page.waitForFunction(() => document.body.innerText.includes("PREPARED-SALES-DETAIL-PAGE-2"), { timeout: 15000 });
    } catch (error) {
      throw new Error(`OFFLINE_SALES_DETAIL_PAGE_2_NOT_RENDERED:${await page.evaluate(() => document.body.innerText.slice(-2400))}`, { cause: error });
    }
    const salesDetailText = await page.evaluate(() => document.body.innerText);
    assert.match(salesDetailText, /Stock in page 2 of 2/);
    assert.match(salesDetailText, /501\.00/);
    assert.match(salesDetailText, /verified revision cccccccccccc/);
    assert.doesNotMatch(salesDetailText, /SECRET-VOUCHER/);
    await page.goto(`${origin}/containers`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 });
    await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    try { await page.waitForFunction(() => document.body.innerText.includes("PREPARED-CONTAINER"), { timeout: 15000 }); }
    catch (error) { throw new Error(`OFFLINE_SINGLE_CAPTURE_CONTAINERS_NOT_RENDERED:${await page.evaluate(() => document.body.innerText.slice(-1800))}`, { cause: error }); }
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /SECRET-SUPPLIER|999/);
    await page.goto(`${origin}/inventory?tab=on-the-way&view=combined`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 });
    await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    try { await page.waitForFunction(() => /Prepared combined item|Synthetic cloth/.test(document.body.innerText), { timeout: 15000 }); }
    catch (error) { throw new Error(`OFFLINE_COMBINED_INVENTORY_NOT_RENDERED:${page.url()}:${await page.evaluate(() => document.body.innerText.slice(-1800))}`, { cause: error }); }
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /SECRET-VALUE/);
    await page.goto(`${origin}/net-position-details`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 });
    await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => /Prepared canonical net position|We have more than we owe/.test(document.body.innerText) && /777|1100/.test(document.body.innerText));
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /SECRET-LEDGER/);
    for (const route of [
      { path: "/accounts", expected: "Prepared ledger", excluded: /999/ },
      { path: "/parties", expected: "Prepared supplier", also: "Prepared customer", excluded: /SECRET-PHONE|SECRET-EMAIL/ },
      { path: "/pos-customers", expected: "Prepared POS customer", excluded: /SECRET-PHONE/ },
      { path: "/pos-price-list", expected: "Prepared price", excluded: /SECRET-COST/ },
    ]) {
      await page.goto(`${origin}${route.path}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('input[type="password"]', { timeout: 10000 });
      await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
      await page.waitForFunction((expected) => document.body.innerText.includes(expected), { timeout: 15000 }, route.expected);
      const routeText = await page.evaluate(() => document.body.innerText);
      if (route.also) assert.match(routeText, new RegExp(route.also));
      assert.doesNotMatch(routeText, route.excluded);
    }
    await page.goto(`${origin}/opening-stock`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 });
    await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared opening B"), { timeout: 15000 });
    const preparedOpeningText = await page.evaluate(() => document.body.innerText);
    assert.match(preparedOpeningText, /Locations 61/); assert.match(preparedOpeningText, /capture revision opening-B/);
    assert.doesNotMatch(preparedOpeningText, /SECRET-OPENING-RATE|SECRET-OPENING-VALUE/);
    await page.goto(`${origin}/opening-stock/91?name=Prepared%20opening%20B`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 });
    await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared opening item B"), { timeout: 15000 });
    const preparedOpeningDetailText = await page.evaluate(() => document.body.innerText);
    assert.match(preparedOpeningDetailText, /capture revision opening-B/);
    assert.doesNotMatch(preparedOpeningDetailText, /SECRET-OPENING-RATE|SECRET-OPENING-VALUE/);
    await page.goto(`${origin}/sales-tools?tab=transfers`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 });
    await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("PREPARED-TRANSFER-B"), { timeout: 15000 });
    const preparedTransferText = await page.evaluate(() => document.body.innerText);
    assert.match(preparedTransferText, /Prepared Warehouse A/); assert.match(preparedTransferText, /Prepared transfer item B/);
    assert.doesNotMatch(preparedTransferText, /SECRET-TRANSFER-NOTE|999|801|802/);
    await page.goto(`${origin}/stock-in-sales-report`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 });
    await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared stock sales B"), { timeout: 15000 });
    const preparedStockSalesText = await page.evaluate(() => document.body.innerText);
    assert.match(preparedStockSalesText, /160\.00/); assert.match(preparedStockSalesText, /45\.00/);
    assert.doesNotMatch(preparedStockSalesText, /SECRET-STOCK-SALES|Prepared stock sales A/);
    await page.goto(`${origin}/item-market-analysis`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 });
    await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared market item B"), { timeout: 15000 });
    const preparedItemMarketText = await page.evaluate(() => document.body.innerText);
    assert.match(preparedItemMarketText, /MARKET-B/); assert.doesNotMatch(preparedItemMarketText, /SECRET-PURCHASE|SECRET-GENERATED|Prepared market item A/);
    await page.goto(`${origin}/stock?tab=query&q=fabric`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared Stock Query B"), { timeout: 15000 });
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /SECRET-QUERY-COST|Prepared Stock Query A/);
    await page.goto(`${origin}/stock?tab=offload`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared offload B"), { timeout: 15000 });
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /SECRET-OFFLOAD-SUPPLIER|Prepared offload A/);
    await page.goto(`${origin}/locations/61/stock-items/41/vouchers/2026/12`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared movement B"), { timeout: 15000 });
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /SECRET-MOVEMENT-RATE|Prepared movement A/);
    await page.goto(`${origin}/ledger-monthly/12`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared Cash B"), { timeout: 15000 });
    const preparedMonthlyText = await page.evaluate(() => document.body.innerText);
    assert.match(preparedMonthlyText, /January/); assert.match(preparedMonthlyText, /Grand Total/); assert.doesNotMatch(preparedMonthlyText, /Prepared Cash A|SECRET/);
    await page.goto(`${origin}/ledger-vouchers/12/2026/12`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared Cash B"), { timeout: 15000 });
    const preparedPeriodText = await page.evaluate(() => document.body.innerText);
    assert.match(preparedPeriodText, /25\.00/); assert.match(preparedPeriodText, /20\.00 Dr/); assert.doesNotMatch(preparedPeriodText, /Prepared Cash A|SECRET/);
    await page.goto(`${origin}/pos-daybook?date=2026-12-11`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared till B"), { timeout: 15000 });
    const preparedPosText = await page.evaluate(() => document.body.innerText);
    assert.match(preparedPosText, /35\.00 USD/); assert.doesNotMatch(preparedPosText, /Prepared till A|SECRET/);
    await page.goto(`${origin}/closing-stock-summary`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared inventory group B"), { timeout: 15000 });
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /Prepared inventory group A|SECRET/);
    await page.goto(`${origin}/closing-stock/91?name=Prepared%20inventory%20group%20B`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("PREPARED-INVENTORY-PAGE-2-B"), { timeout: 15000 });
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /PREPARED-INVENTORY-PAGE-2-A|SECRET/);
    await page.goto(`${origin}/location-summary`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction(() => document.body.innerText.includes("Prepared Warehouse"), { timeout: 15000 });
    console.log("Normal Prepare published the exact Account Monthly Summary, Account Period Summary, POS Daybook day, and complete paged Inventory generation; all six normal/derived URLs reopened after a genuinely disconnected browser restart. Cancellation preserved A and the final atomic replacement exposed only B.");
    break verification;
  }
  assert.match(text, /MSCU-SYN-051/);
  assert.match(text, /Synthetic cloth/);
  assert.match(text, /Costs, suppliers, documents, tracking, sold containers, details, exports, and edits require a connection/);
  await page.goto(`${origin}/inventory?locationId=61&page=2&pageSize=1`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-location-directory-heading"]', { timeout: 15000 });
  const inventoryPage2Text = await page.evaluate(() => document.body.innerText);
  assert.match(inventoryPage2Text, /Prepared page 2/);
  assert.match(inventoryPage2Text, /page 2 of 2/i);
  assert.doesNotMatch(inventoryPage2Text, /SECRET-COST|SECRET-VALUE/);
  await page.goto(`${origin}/inventory?locationId=61&page=3&pageSize=1`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-location-directory-heading"]', { timeout: 15000 });
  assert.match(await page.evaluate(() => document.body.innerText), /Stock rows weren.t saved/i);
  await page.click('a[href="/stock?tab=items"]');
  await page.waitForSelector('[aria-labelledby="offline-stock-items-heading"]', { timeout: 15000 });
  const stockText = await page.evaluate(() => document.body.innerText);
  assert.match(stockText, /SYN-041/);
  await page.click('a[href="/stock?tab=offload"]');
  await page.waitForSelector('[aria-labelledby="offline-offload-search-heading"]', { timeout: 15000 });
  const offloadText = await page.evaluate(() => document.body.innerText);
  assert.match(offloadText, /MSCU-OFFLOAD-1/); assert.match(offloadText, /Synthetic cloth/); assert.match(offloadText, /searches and snapshots are never combined/i); assert.doesNotMatch(offloadText, /SECRET-PO|SECRET-SUPPLIER/);
  await page.click('a[href="/pos-customers"]');
  await page.waitForSelector('[aria-labelledby="offline-pos-customers-heading"]', { timeout: 15000 });
  const posCustomersText = await page.evaluate(() => document.body.innerText);
  assert.match(posCustomersText, /Synthetic POS customer/); assert.match(posCustomersText, /25\.00/); assert.match(posCustomersText, /No customer pages, statements, or snapshots are combined/i); assert.doesNotMatch(posCustomersText, /SECRET-PHONE|SECRET-EMAIL|999/);
  await page.click('a[href="/pos-daybook"]');
  await page.waitForSelector('[aria-labelledby="offline-pos-daybook-heading"]', { timeout: 15000 });
  const posDaybookText = await page.evaluate(() => document.body.innerText);
  assert.match(posDaybookText, /Assigned till/); assert.match(posDaybookText, /25\.00 USD/); assert.match(posDaybookText, /locations, or snapshots are never combined/i); assert.doesNotMatch(posDaybookText, /SECRET-POS-RECEIPT|SECRET-POS-NARRATION|SECRET-POS-CUSTOMER|SECRET-CASHIER|16\.00 USD/);
  await page.click('a[href="/pos-price-list"]');
  await page.waitForSelector('[aria-labelledby="offline-pos-price-list-heading"]', { timeout: 15000 });
  const priceListText = await page.evaluate(() => document.body.innerText);
  assert.match(priceListText, /Location 61/); assert.match(priceListText, /Synthetic cloth/); assert.match(priceListText, /21/); assert.match(priceListText, /Captures are not combined/); assert.doesNotMatch(priceListText, /SECRET-COST|SECRET-OFFLOAD|SECRET-HIGH|SECRET-LOW|SECRET-SOLD/);
  await page.click('a[href="/stock-in-sales-report"]');
  await page.waitForSelector('[aria-labelledby="offline-stock-in-sales-heading"]', { timeout: 15000 });
  const stockInSalesText = await page.evaluate(() => document.body.innerText);
  assert.match(stockInSalesText, /2026-12/); assert.match(stockInSalesText, /locations 61/); assert.match(stockInSalesText, /110\.00/); assert.match(stockInSalesText, /Captures and periods are not combined/); assert.doesNotMatch(stockInSalesText, /SECRET-GENERATED|SECRET-RECONCILIATION|90\.00|40\.00/);
  await page.click('a[href="/item-market-analysis"]'); await page.waitForSelector('[aria-labelledby="offline-item-market-heading"]', { timeout: 15000 });
  const itemMarketText = await page.evaluate(() => document.body.innerText); assert.match(itemMarketText, /Synthetic cloth/); assert.match(itemMarketText, /Companies, filters, and captures are not combined/); assert.doesNotMatch(itemMarketText, /SECRET-PURCHASE|SECRET-COST|SECRET-GENERATED/);
  await page.click('a[href="/sales-tools?tab=transfers"]'); await page.waitForSelector('[aria-labelledby="offline-transfer-history-heading"]', { timeout: 15000 });
  const transferText = await page.evaluate(() => document.body.innerText); assert.match(transferText, /ST-SYN-1/); assert.match(transferText, /Warehouse A/); assert.match(transferText, /Warehouse B/); assert.match(transferText, /Synthetic cloth/); assert.doesNotMatch(transferText, /SECRET-TRANSFER-NOTE|900|301|302/);
  await page.goto(`${origin}/pos-daybook?date=2026-12-10`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-pos-daybook-heading"]', { timeout: 15000 });
  const stalePosDaybookText = await page.evaluate(() => document.body.innerText);
  assert.match(stalePosDaybookText, /Requested date: 2026-12-10/); assert.match(stalePosDaybookText, /wasn.t saved for offline use/); assert.doesNotMatch(stalePosDaybookText, /Assigned till|25\.00 USD/);
  await page.click('a[href="/opening-stock"]'); await page.waitForSelector('[aria-labelledby="offline-opening-stock-heading"]', { timeout: 15000 });
  const openingText = await page.evaluate(() => document.body.innerText); assert.match(openingText, /Cloth \(CLOTH\)/); assert.match(openingText, /No groups, filters, or snapshots are combined/); assert.doesNotMatch(openingText, /SECRET-OPENING-NOTE|90|88/);
  await page.goto(`${origin}/opening-stock/91?name=Cloth`, { waitUntil: "domcontentloaded" }); await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]'); await page.waitForSelector('[aria-labelledby="offline-opening-stock-detail-heading"]', { timeout: 15000 });
  const openingDetailText = await page.evaluate(() => document.body.innerText); assert.match(openingDetailText, /Synthetic cloth \(SYN-041\)/); assert.match(openingDetailText, /Quantity-only/); assert.doesNotMatch(openingDetailText, /SECRET-GROUP|90|88/);
  await page.click('a[href="/inventory?tab=by-location"]');
  await page.waitForSelector('[aria-labelledby="offline-location-directory-heading"]', { timeout: 15000 });
  const locationText = await page.evaluate(() => document.body.innerText);
  assert.match(locationText, /LUS-WH/);
  assert.match(locationText, /12\.500/);
  assert.match(locationText, /No combined valuation or total is reported/);
  assert.doesNotMatch(locationText, /112\.50/);
  await page.click('a[href="/accounts"]');
  await page.waitForSelector('[aria-labelledby="offline-accounts-heading"]', { timeout: 15000 });
  const accountText = await page.evaluate(() => document.body.innerText);
  assert.match(accountText, /LED-081/); assert.match(accountText, /51\.00/); assert.doesNotMatch(accountText, /SECRET-ACCOUNT/);
  await page.click('a[href="/parties"]');
  await page.waitForSelector('[aria-labelledby="offline-parties-heading"]', { timeout: 15000 });
  const partiesText = await page.evaluate(() => document.body.innerText);
  assert.match(partiesText, /SUP-082/); assert.match(partiesText, /41\.00/); assert.match(partiesText, /CUS-083/); assert.match(partiesText, /31\.00/); assert.doesNotMatch(partiesText, /private@example|private$/m);
  await page.click('a[href="/vouchers"]');
  const voucherListText = await page.evaluate(() => document.body.innerText);
  assert.match(voucherListText, /Saved Vouchers/); assert.match(voucherListText, /JV-SYN-89/); assert.match(voucherListText, /2026-12-11/); assert.match(voucherListText, /25 USD/); assert.match(voucherListText, /Opening, editing, finalizing, importing, posting, and exports require a connection/); assert.doesNotMatch(voucherListText, /SECRET-VOUCHER-NARRATION|SECRET-POS-RECEIPT|SECRET-POS-NARRATION|SECRET-POS-CUSTOMER|SECRET-CASHIER/);
  await page.click('a[href="/analytics"]');
  await page.waitForSelector('[aria-labelledby="offline-net-profit-heading"]', { timeout: 15000 });
  const analyticsText = await page.evaluate(() => document.body.innerText);
  assert.match(analyticsText, /2026-12-01/); assert.match(analyticsText, /\$60\.00/); assert.match(analyticsText, /not combined with any other capture/i); assert.doesNotMatch(analyticsText, /SECRET-VOUCHER|SECRET-NARRATION|SECRET-PREPARED-NARRATION/);
  await page.goto(`${origin}/net-profit-report`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-net-profit-heading"]', { timeout: 15000 });
  assert.match(await page.evaluate(() => document.body.innerText), /\$60\.00/);
  await page.goto(`${origin}/supplier-profit-reconciliation`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-supplier-profit-heading"]', { timeout: 15000 });
  const supplierProfitText = await page.evaluate(() => document.body.innerText); assert.match(supplierProfitText, /Synthetic supplier/); assert.match(supplierProfitText, /\$30\.00/); assert.match(supplierProfitText, /never combined/i); assert.doesNotMatch(supplierProfitText, /SECRET-CONTACT|SECRET-VOUCHER/);
  await page.goto(`${origin}/sales-report/comparison`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-sales-comparison-heading"]', { timeout: 15000 });
  const preparedComparisonText = await page.evaluate(() => document.body.innerText); assert.match(preparedComparisonText, /Alternate Company/); assert.match(preparedComparisonText, /Synthetic Company/); assert.match(preparedComparisonText, /Synthetic cloth/); assert.doesNotMatch(preparedComparisonText, /SECRET-COMPARISON/);
  const comparisonText = await page.evaluate(() => document.body.innerText); assert.match(comparisonText, /Alternate Company · Synthetic Company/); assert.match(comparisonText, /Synthetic cloth/); assert.match(comparisonText, /Reconnect to refresh access/); assert.doesNotMatch(comparisonText, /SECRET-COMPANY|SECRET-COMPARISON-VOUCHER|SECRET-COMPARISON/);
  await page.goto(`${origin}/net-position-details`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-net-position-heading"]', { timeout: 15000 });
  const netPositionText = await page.evaluate(() => document.body.innerText);
  assert.match(netPositionText, /As of 2026-12-11/); assert.match(netPositionText, /1500/); assert.match(netPositionText, /400/); assert.match(netPositionText, /1100/); assert.doesNotMatch(netPositionText, /SECRET-ACCOUNT|legacy-pre-3858/);
  await page.click('a[href="/closing-stock-summary"]');
  await page.waitForSelector('[aria-labelledby="offline-closing-stock-heading"]', { timeout: 15000 });
  const closingText = await page.evaluate(() => document.body.innerText);
  assert.match(closingText, /Cloth/); assert.match(closingText, /\b3\b/); assert.match(closingText, /No other snapshot is combined/); assert.doesNotMatch(closingText, /112\.50/);
  await page.goto(`${origin}/closing-stock/91?name=Cloth`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-closing-stock-detail-heading"]', { timeout: 15000 });
  const closingDetailText = await page.evaluate(() => document.body.innerText);
  assert.match(closingDetailText, /Cloth/); assert.match(closingDetailText, /SYN-PAGE-1/); assert.match(closingDetailText, /SYN-PAGE-2/); assert.match(closingDetailText, /Prepared page 1/); assert.match(closingDetailText, /Prepared page 2/); assert.match(closingDetailText, /No other snapshot is combined/); assert.doesNotMatch(closingDetailText, /112\.50|9\.00/);
  await page.goto(`${origin}/locations/61/stock-items/41/vouchers/2026/12`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-location-movements-heading"]', { timeout: 15000 });
  const movementText = await page.evaluate(() => document.body.innerText);
  assert.match(movementText, /December 2026/); assert.match(movementText, /Sale/); assert.match(movementText, /10\.5/); assert.doesNotMatch(movementText, /SECRET-REFERENCE|94\.5|991/);
  await page.goto(`${origin}/ledger-monthly/12`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-ledger-monthly-heading"]', { timeout: 15000 });
  const monthlyText = await page.evaluate(() => document.body.innerText);
  assert.match(monthlyText, /Synthetic Cash/); assert.match(monthlyText, /January/); assert.match(monthlyText, /Grand Total/); assert.match(monthlyText, /22\.00 Dr/); assert.doesNotMatch(monthlyText, /SECRET-LEDGER-NOTE|999|900/);
  await page.goto(`${origin}/ledger-vouchers/12/2026/12`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-ledger-period-heading"]', { timeout: 15000 });
  const ledgerPeriodText = await page.evaluate(() => document.body.innerText);
  assert.match(ledgerPeriodText, /December 2026/); assert.match(ledgerPeriodText, /20\.00/); assert.match(ledgerPeriodText, /15\.00 Dr/); assert.doesNotMatch(ledgerPeriodText, /SECRET-VOUCHER|SECRET-PARTY|999/);
  await page.goto(`${origin}/sales-report`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-sales-summary-heading"]', { timeout: 15000 });
  const salesText = await page.evaluate(() => document.body.innerText);
  if (verifyPrepareUi) {
    assert.match(salesText, /2026-12-01 to 2026-12-11/); assert.match(salesText, /144\.00/); assert.match(salesText, /44\.00/); assert.doesNotMatch(salesText, /SECRET-SUMMARY-CUSTOMER|SECRET-SUMMARY-VOUCHER|999/);
  } else {
    assert.match(salesText, /2026-12-01 to 2026-12-31/); assert.match(salesText, /100\.00/); assert.match(salesText, /30\.00/); assert.doesNotMatch(salesText, /SECRET-CUSTOMER|SECRET-COMPANY|999/);
  }
  await page.goto(`${origin}/sales-report/detail?startDate=2026-12-01&endDate=2026-12-11`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Stock in page 2 of 2; sales page 1 of 1"), { timeout: 15000 });
  const salesDetailText = await page.evaluate(() => document.body.innerText);
  assert.match(salesDetailText, /Independently saved captures are not reconciled/); assert.match(salesDetailText, /Synthetic cloth/); assert.doesNotMatch(salesDetailText, /SECRET-CONTAINER|401|402/);
  await page.goto(`${origin}/inventory?tab=on-the-way&view=combined`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-combined-inventory-heading"]', { timeout: 15000 });
  const combinedText = await page.evaluate(() => document.body.innerText);
  assert.match(combinedText, /Combined Inventory/); assert.match(combinedText, /Synthetic cloth/); assert.match(combinedText, /15/); assert.doesNotMatch(combinedText, /SECRET-ACTOR|14985|999/);
  await page.goto(`${origin}/location-summary`, { waitUntil: "domcontentloaded" }); await page.waitForSelector('input[type="password"]',{timeout:10000}); await page.type('input[type="password"]',passphrase); await page.click('button[type="submit"]'); await page.waitForSelector('[aria-labelledby="offline-location-summary-heading"]',{timeout:15000}); const locationSummaryText=await page.evaluate(()=>document.body.innerText); assert.match(locationSummaryText,/Lusaka Warehouse/); assert.match(locationSummaryText,/\b3\b/); assert.match(locationSummaryText,/No other snapshot is combined/); assert.doesNotMatch(locationSummaryText,/112\.50/);
  console.log("Disconnected browser restart reopened exact multi-company Sales Comparison, canonical Net Profit on Net Profit and Analytics, atomic quantity-only Combined Inventory, canonical-basis Net Position, exact-date Transfer History, view-only Saved Vouchers, and bounded Sales Detail, plus all previously qualified routes and explicit unavailable states.");
  }
} finally {
  await browser?.close();
  if (serverOpen) await new Promise((resolveClose) => server.close(resolveClose));
  await rm(profile, { recursive: true, force: true });
}
