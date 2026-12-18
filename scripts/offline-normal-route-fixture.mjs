import {createServer} from "node:http";
import {readFile,stat} from "node:fs/promises";
import {extname,join,resolve} from "node:path";

export async function startFixture({publicRoot,seedJs,verifyPrepareUi}){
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
      const revision = "a".repeat(64);
      const selectedDate = url.searchParams.get("startDate") || "2026-12-11";
      const items = Array.from({ length: 101 }, (_, index) => ({
        _type: "voucher",
        data: {
          id: index + 1,
          voucherNumber: index === 100 ? "PREPARED-DAYBOOK-PAGE-2" : `PREPARED-${index + 1}`,
          voucherDate: selectedDate,
          voucherType: "Receipt",
          description: index === 100 ? "Prepared later page" : "Prepared fixture",
          optional: false,
          totalAmount: String(index + 1),
          currency: "USD",
          locationName: "Lusaka Warehouse",
        },
      }));
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify({ basisVersion: "offline-daybook-pages-v1", companyId: 7,
        capturedAt: "2026-12-11T12:00:00.000Z", revision, complete: true,
        pages: [
          { page: 1, limit: 100, total: 101, totalPages: 2, summary: null, revision, items: items.slice(0, 100) },
          { page: 2, limit: 100, total: 101, totalPages: 2, summary: null, revision, items: items.slice(100) },
        ] }));
    }
    if (url.pathname === "/api/offline-reports/inventory-pages") {
      inventoryPrepareRequests++;
      const suffix = prepareGeneration >= 3 ? "B" : "A";
      const revision = `inventory-prepared-${suffix}`;
      const data = Array.from({ length: 101 }, (_, index) => ({
        inventoryId: 3000 + index,
        locationId: 61,
        locationName: "Prepared Warehouse",
        stockItemId: 4000 + index,
        stockItemCode: index === 100 ? `PREPARED-INVENTORY-PAGE-2-${suffix}` : `PREPARED-INVENTORY-${suffix}-${index + 1}`,
        stockItemName: index === 100 ? `Prepared inventory later page ${suffix}` : `Prepared inventory ${suffix} ${index + 1}`,
        stockItemUom: "EA",
        quantity: String(index + 1),
        stockGroupId: 91,
        stockGroupName: `Prepared inventory group ${suffix}`,
        categoryName: null,
      }));
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify({
        basisVersion: "offline-inventory-pages-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z",
        revision, complete: true, filters: { locationId: null, stockGroupId: null, search: null, pageSize: 100 }, total: 101,
        pages: [
          { page: 1, pageSize: 100, total: 101, totalPages: 2, revision, data: data.slice(0, 100) },
          { page: 2, pageSize: 100, total: 101, totalPages: 2, revision, data: data.slice(100) },
        ],
      }));
    }
    if (url.pathname === "/api/stock-items" && url.searchParams.get("profile") === "offline-pages") {
      stockItemsPrepareRequests++;
      const revision = "b".repeat(64);
      const data = Array.from({ length: 101 }, (_, index) => ({
        id: 1000 + index,
        code: index === 100 ? "PREPARED-STOCK-PAGE-2" : `PREPARED-STOCK-${index + 1}`,
        name: index === 100 ? "Prepared stock later page" : `Prepared stock ${index + 1}`,
        uom: "EA",
        active: true,
      }));
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify({ basisVersion: "offline-stock-items-pages-v1", companyId: 7,
        capturedAt: "2026-12-11T12:00:00.000Z", revision, complete: true,
        pages: [
          { page: 1, pageSize: 100, total: 101, totalPages: 2, revision, data: data.slice(0, 100) },
          { page: 2, pageSize: 100, total: 101, totalPages: 2, revision, data: data.slice(100) },
        ] }));
    }
    if (url.pathname === "/api/reports/stock-in-sales/detail" && url.searchParams.get("profile") === "offline-pages") {
      salesDetailPrepareRequests++;
      const revision = "c".repeat(64);
      const rows = Array.from({ length: 101 }, (_, index) => ({
        id: 2000 + index,
        activityDate: "2026-12-11",
        locationName: "Lusaka Warehouse",
        stockItemName: index === 100 ? "PREPARED-SALES-DETAIL-PAGE-2" : `Prepared sales detail ${index + 1}`,
        quantity: index + 1,
        totalValue: index === 100 ? 501 : index + 10,
        voucherNumber: "SECRET-VOUCHER",
      }));
      const page = (number, kind) => ({ page: number, limit: 100, total: 101, totalPages: 2, truncated: false,
        rows: rows.slice((number - 1) * 100, number * 100).map((row) => kind === "out" ? { ...row, totalSales: row.totalValue, totalValue: undefined } : row) });
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify({
        basisVersion: "offline-sales-detail-pages-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z",
        revision, complete: true,
        scope: { startDate: "2026-12-11", endDate: "2026-12-11", locationIds: [], stockGroupIds: [], search: "", pageSize: 100 },
        base: { generatedAt: "2026-12-11T12:00:00.000Z", period: { startDate: "2026-12-11", endDate: "2026-12-11" }, filters: {}, summary: {}, adjustments: { rows: [], total: 0, page: 1, limit: 100, totalPages: 1, truncated: false } },
        stockInPages: [page(1, "in"), page(2, "in")], stockOutPages: [page(1, "out"), page(2, "out")],
      }));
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
return {server,get prepareGeneration(){return prepareGeneration},get daybookPrepareRequests(){return daybookPrepareRequests},get inventoryPrepareRequests(){return inventoryPrepareRequests},get stockItemsPrepareRequests(){return stockItemsPrepareRequests},get salesDetailPrepareRequests(){return salesDetailPrepareRequests},get singleCapturePrepareRequests(){return singleCapturePrepareRequests}};
}
