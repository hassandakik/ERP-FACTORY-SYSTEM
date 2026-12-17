/**
 * The page-side seed for scripts/verify-offline-normal-route-browser.mjs: an
 * esbuild bundle of the real client offline modules that saves the synthetic
 * verified read batch and page snapshots the offline routes reopen.
 */
import { build } from "esbuild";

/** Bundles the seed module served at /seed.mjs; it defines window.seedOfflineNormalRoute. */
export async function buildOfflineRouteSeed(passphrase, verifyPrepareUi) {
  const seedBundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      sourcefile: "offline-normal-route-seed.ts",
      contents: `
        import { activateCompanyCacheScope, captureCompanyReadSnapshot } from "./client/src/lib/companyCacheScope";
        import { db } from "./client/src/lib/db";
        import { verifyOfflineReadScope, saveVerifiedOfflineReadBatch } from "./client/src/lib/offline/saveVerifiedOfflineReadBatch";
        import { pageReadContext, savePageResponse } from "./client/src/lib/offline/offlinePageSnapshots";
        window.seedOfflineNormalRoute = async () => {
          const original = window.fetch.bind(window);
          window.fetch = async (input, init) => {
            const path = new URL(input instanceof Request ? input.url : String(input), location.origin).pathname;
            const bodies = {
              "/api/auth/me": { id: "synthetic-user", username: "synthetic", role: "Developer", active: true },
              "/api/auth/session-company": { companyId: 7 },
              "/api/user/companies": [{ companyId: 7, companyName: "Synthetic Company", companyActive: true }],
            };
            if (path in bodies) return new Response(JSON.stringify(bodies[path]), { status: 200, headers: { "Content-Type": "application/json" } });
            return original(input, init);
          };
          activateCompanyCacheScope(7);
          const actor = await verifyOfflineReadScope(7);
          if (!actor) throw new Error("seed identity failed");
          await saveVerifiedOfflineReadBatch({ companyId: 7, userId: actor.userId, total: 1, snapshots: [{ url: "/api/locations", body: "[]" }] }, ${JSON.stringify(passphrase)});
          const context = pageReadContext("/api/stock-items?page=1&pageSize=100", undefined, captureCompanyReadSnapshot(), "/stock");
          if (!context) throw new Error("page context failed");
          const body = JSON.stringify({ page: 1, pageSize: 100, total: 1, totalPages: 1, data: [{ id: 41, code: "SYN-041", name: "Synthetic cloth", uom: "kg", active: true, sellingPrice: "999.00", companyId: 7 }] });
          const saved = await savePageResponse(context, new Response(body, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }));
          if (!saved) throw new Error("page snapshot failed");
          const containersContext = pageReadContext("/api/containers/active", undefined, captureCompanyReadSnapshot(), "/containers");
          if (!containersContext) throw new Error("containers context failed");
          const containersBody = JSON.stringify([{ id: 51, companyId: 7, containerNumber: "MSCU-SYN-051", status: "OTW", importDate: "2026-12-01", eta: "2026-12-20", itemName: "Synthetic cloth", itemsTotal: "9000.00", trackingLink: "https://example.invalid/private" }]);
          const containersSaved = await savePageResponse(containersContext, new Response(containersBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }));
          if (!containersSaved) throw new Error("containers snapshot failed");
          const locationsContext = pageReadContext("/api/locations", undefined, captureCompanyReadSnapshot(), "/inventory");
          if (!locationsContext) throw new Error("locations context failed");
          const locationsBody = JSON.stringify([{ id: 61, companyId: 7, code: "LUS-WH", name: "Lusaka Warehouse", city: "Lusaka", state: null, country: "ZM", whatsappGroupChatId: "private" }]);
          const locationsSaved = await savePageResponse(locationsContext, new Response(locationsBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }));
          if (!locationsSaved) throw new Error("locations snapshot failed");
          const inventoryContext = pageReadContext("/api/inventory", undefined, captureCompanyReadSnapshot(), "/inventory");
          if (!inventoryContext) throw new Error("inventory context failed");
          const inventoryBody = JSON.stringify({ total: 1, data: [{ inventoryId: 71, companyId: 7, locationId: 61, locationName: "Lusaka Warehouse", stockItemId: 41, stockItemCode: "SYN-041", stockItemName: "Synthetic cloth", stockItemUom: "kg", quantity: "12.500", averageRate: "9.00", totalValue: "112.50", stockGroupId: 91, stockGroupName: "Cloth", categoryName: null }] });
          const inventorySaved = !${JSON.stringify(verifyPrepareUi)} && await savePageResponse(inventoryContext, new Response(inventoryBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }));
          if (!${JSON.stringify(verifyPrepareUi)} && !inventorySaved) throw new Error("inventory snapshot failed");
          for (const [page, inventoryId, code] of (${JSON.stringify(verifyPrepareUi)} ? [] : [[1, 711, "SYN-PAGE-1"], [2, 712, "SYN-PAGE-2"]])) {
            const url = "/api/inventory?locationId=61&page=" + page + "&pageSize=1";
            const context = pageReadContext(url, undefined, captureCompanyReadSnapshot(), "/inventory");
            const body = JSON.stringify({ page, pageSize: 1, total: 2, totalPages: 2, revision: "inventory-r7", data: [{ inventoryId, locationId: 61, locationName: "Lusaka Warehouse", stockItemId: 40 + page, stockItemCode: code, stockItemName: "Prepared page " + page, stockItemUom: "kg", quantity: page + ".000", averageRate: "SECRET-COST", totalValue: "SECRET-VALUE", stockGroupId: 91, stockGroupName: "Cloth", categoryName: null }] });
            const saved = context && await savePageResponse(context, new Response(body, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user", "X-ERP-Offline-Dataset-Revision": "inventory-r7" } }));
            if (!saved) throw new Error("inventory exact page snapshot failed");
          }
          for (const [url, page, body] of [["/api/ledger-accounts", "/accounts", [{ id: 81, companyId: 7, code: "LED-081", name: "Synthetic ledger", active: true, openingBalance: "500" }]], ["/api/suppliers", "/parties", [{ id: 82, companyId: 7, code: "SUP-082", legalName: "Synthetic supplier", active: true, email: "private@example.invalid" }]], ["/api/customers", "/parties", [{ id: 83, companyId: 7, code: "CUS-083", legalName: "Synthetic customer", active: true, phone: "private" }]]]) {
            const context = pageReadContext(url, undefined, captureCompanyReadSnapshot(), page);
            if (!context || !(await savePageResponse(context, new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("business directory snapshot failed");
          }
          const exactBalanceReads = [
            ["/api/offline-reports/account-balances", "/accounts", { basisVersion: "offline-account-balances-book-v1", companyId: 7, capturedAt: "2026-12-11T09:00:00.000Z", complete: true, asOfDate: "2026-12-11", allPosted: true, rows: [{ accountId: 81, type: "ledger", code: "LED-081", name: "Synthetic ledger", balance: "51", balanceSide: "Dr", private: "SECRET-ACCOUNT" }] }],
            ["/api/offline-reports/supplier-balances", "/parties", { basisVersion: "offline-supplier-balances-v1", companyId: 7, capturedAt: "2026-12-11T09:00:00.000Z", complete: true, rows: [{ id: 82, code: "SUP-082", legalName: "Synthetic supplier", active: true, balance: 41, balanceSide: "Cr", balanceBasis: "ledger", email: "private@example.invalid" }] }],
            ["/api/offline-reports/customer-balances", "/parties", { basisVersion: "offline-customer-balances-v1", companyId: 7, capturedAt: "2026-12-11T09:00:00.000Z", complete: true, rows: [{ id: 83, code: "CUS-083", legalName: "Synthetic customer", active: true, balance: 31, balanceSide: "Dr", balanceBasis: "ledger", phone: "private" }] }],
          ];
          for (const [url, page, body] of exactBalanceReads) {
            const context = pageReadContext(url, undefined, captureCompanyReadSnapshot(), page);
            if (!context || !(await savePageResponse(context, new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("limited balance snapshot failed");
          }
          const voucherHistoryUrl = "/api/offline-reports/voucher-history?startDate=2026-12-11&endDate=2026-12-11";
          const voucherHistoryContext = pageReadContext(voucherHistoryUrl, undefined, captureCompanyReadSnapshot(), "/vouchers");
          const voucherHistoryBody = { basisVersion: "offline-voucher-history-v1", companyId: 7, capturedAt: "2026-12-11T09:00:00.000Z", complete: true, scope: { startDate: "2026-12-11", endDate: "2026-12-11" }, rows: [{ id: 89, voucherNumber: "JV-SYN-89", voucherType: "Journal", voucherDate: "2026-12-11", optional: false, totalAmount: "25", currency: "USD", locationName: "Office", createdAt: "2026-12-11T08:00:00.000Z", description: "SECRET-VOUCHER-NARRATION" }] };
          if (!voucherHistoryContext || !(await savePageResponse(voucherHistoryContext, new Response(JSON.stringify(voucherHistoryBody), { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("voucher history snapshot failed");
          const movementPage = "/locations/61/stock-items/41/vouchers/2026/12";
          const movementContext = pageReadContext("/api/locations/61/stock-items/41/vouchers/2026/12?startDate=2026-12-01&endDate=2026-12-31", undefined, captureCompanyReadSnapshot(), movementPage);
          const movementBody = JSON.stringify({ stockItem: { id: 41, code: "SYN-041", name: "Synthetic cloth", uom: "kg", costPrice: 9 }, location: { id: 61, code: "LUS-WH", name: "Lusaka Warehouse", whatsappGroupChatId: "private" }, year: 2026, month: 12, monthName: "December", transactions: [{ date: "2026-12-11", particulars: "SECRET-REFERENCE", vchType: "Sale", voucherId: 991, inwardQty: 0, inwardRate: 0, inwardValue: 0, outwardQty: 2, outwardRate: 9, outwardValue: 18, closingQty: 10.5, closingRate: 9, closingValue: 94.5 }], totals: { inwardQty: 0, inwardValue: 0, outwardQty: 2, outwardValue: 18, closingQty: 10.5, closingValue: 94.5 } });
          if (!movementContext || !(await savePageResponse(movementContext, new Response(movementBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("location movement snapshot failed");
          const monthlyPage = "/ledger-monthly/12";
          const monthlyContext = pageReadContext("/api/reports/ledger-monthly-summary/12?startDate=2026-01-01&endDate=2026-12-31", undefined, captureCompanyReadSnapshot(), monthlyPage);
          const months = Array.from({ length: 12 }, (_, index) => ({ month: index + 1, monthName: new Date(2026, index, 1).toLocaleString("en", { month: "long" }), debit: index + 1, credit: index, closingBalance: -10 - index, voucherIds: [900 + index] }));
          const monthlyBody = JSON.stringify({ account: { id: 12, code: "SYN-CASH", name: "Synthetic Cash", privateNote: "SECRET-LEDGER-NOTE" }, openingBalance: -10, months, grandTotal: { debit: 78, credit: 66, closingBalance: -22, internalDifference: 12 }, dateRange: { startDate: "2026-01-01", endDate: "2026-12-31", generatedBy: "private" }, rentServiceMonthPreview: { kind: "non-posting-rental-subledger", total: 999 } });
          if (!${JSON.stringify(verifyPrepareUi)} && (!monthlyContext || !(await savePageResponse(monthlyContext, new Response(monthlyBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }))))) throw new Error("ledger monthly snapshot failed");
          const ledgerPeriodPage = "/ledger-vouchers/12/2026/12";
          const ledgerPeriodContext = pageReadContext("/api/reports/ledger-vouchers/12/2026/12?startDate=2026-12-01&endDate=2026-12-31", undefined, captureCompanyReadSnapshot(), ledgerPeriodPage);
          const ledgerPeriodBody = JSON.stringify({ companyId: 7, account: { id: 12, code: "SYN-CASH", name: "Synthetic Cash", openingBalance: "private" }, startDate: "2026-12-01", endDate: "2026-12-31", year: 2026, month: 12, monthName: "December", openingBalance: -10, totals: { debit: 20, credit: 15 }, closingBalance: -15, vouchers: [{ voucherId: 999, voucherNumber: "SECRET-VOUCHER", particulars: "SECRET-PARTY", debit: 20 }] });
          if (!${JSON.stringify(verifyPrepareUi)} && (!ledgerPeriodContext || !(await savePageResponse(ledgerPeriodContext, new Response(ledgerPeriodBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }))))) throw new Error("ledger period snapshot failed");
          const salesPage = "/sales-report";
          const salesContext = pageReadContext("/api/sales-report/summary?startDate=2026-12-01&endDate=2026-12-31&grouping=daily&mergeView=false&profitFilter=all", undefined, captureCompanyReadSnapshot(), salesPage);
          const salesBody = JSON.stringify({ groups: [{ date: "2026-12-11", dateKey: "2026-12-11", displayDate: "2026-12-11", totalSales: 100, totalCost: 70, totalConfiguredCost: 75, costProfit: 30, configuredProfit: 25, itemCount: 2, totalQty: 3, isCreditSale: false, hasMixedSales: false, items: [{ voucherId: 999, customerName: "SECRET-CUSTOMER" }] }], totals: { itemCount: 2, totalQty: 3, totalSales: 100, totalCost: 70, totalConfiguredCost: 75, costProfit: 30, configuredProfit: 25, customerName: "SECRET-CUSTOMER" }, companies: [{ code: "SECRET-COMPANY", name: "Other" }] });
          if (!${JSON.stringify(verifyPrepareUi)} && (!salesContext || !(await savePageResponse(salesContext, new Response(salesBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }))))) throw new Error("sales summary snapshot failed");
          const offloadContext = pageReadContext("/api/offload-item-search?q=Synthetic%20cloth", undefined, captureCompanyReadSnapshot(), "/stock");
          const offloadBody = JSON.stringify([{ itemName: "Synthetic cloth", quantity: "4", rate: "11", lineTotal: "44", poNumber: "SECRET-PO", containerNumber: "MSCU-OFFLOAD-1", offloadDate: "2026-12-02", importDate: "2026-11-20", containerStatus: "OFFLOADED", currency: "USD", supplierName: "SECRET-SUPPLIER" }]);
          if (!offloadContext || !(await savePageResponse(offloadContext, new Response(offloadBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("offload search snapshot failed");
          const posCustomersContext = pageReadContext("/api/pos/customers", undefined, captureCompanyReadSnapshot(), "/pos-customers");
          const posCustomersBody = JSON.stringify([{ id: 101, legalName: "Synthetic POS customer", phone: "+260-SECRET-PHONE", email: "SECRET-EMAIL", ledgerAccountId: 999, balance: 25, balanceSide: "Dr" }]);
          if (!posCustomersContext || !(await savePageResponse(posCustomersContext, new Response(posCustomersBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("POS customer directory snapshot failed");
          const posDaybookContext = pageReadContext("/api/vouchers?startDate=2026-12-11&endDate=2026-12-11&locationId=61", undefined, captureCompanyReadSnapshot(), "/pos-daybook");
          const posDaybookBody = JSON.stringify([{ id: 201, voucherNumber: "SECRET-POS-RECEIPT", voucherType: "Sales", voucherDate: "2026-12-11", description: "SECRET-POS-NARRATION", customerName: "SECRET-POS-CUSTOMER", optional: false, totalAmount: "25", currency: "USD", nativeZmwTotal: null, locationId: 61, locationName: "Assigned till", createdAt: "2026-12-11T08:00:00.000Z", userId: "SECRET-CASHIER", salesItems: [{ costPrice: "9", profit: "16" }] }]);
          if (!${JSON.stringify(verifyPrepareUi)} && (!posDaybookContext || !(await savePageResponse(posDaybookContext, new Response(posDaybookBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }))))) throw new Error("POS Daybook snapshot failed");
          const transferContext = pageReadContext("/api/stock-transfers/list?startDate=2026-12-01&endDate=2026-12-11", undefined, captureCompanyReadSnapshot(), "/sales-tools?tab=transfers");
          const transferBody = JSON.stringify([{ transferId: 301, voucherId: 302, voucherNumber: "ST-SYN-1", voucherDate: "2026-12-10", notes: "SECRET-TRANSFER-NOTE", inventoryApplied: true, sourceLocationName: "Warehouse A", destinationLocationName: "Warehouse B", itemCount: 1, totalAmount: 900, stockItemNames: ["Synthetic cloth"], createdAt: "2026-12-10T10:00:00.000Z" }]);
          if (!${JSON.stringify(verifyPrepareUi)} && (!transferContext || !(await savePageResponse(transferContext, new Response(transferBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }))))) throw new Error("Transfer History snapshot failed");
          const priceListContext = pageReadContext("/api/pos/price-list?locationId=61&fromDate=2026-12-01&toDate=2026-12-11", undefined, captureCompanyReadSnapshot(), "/sales-tools?tab=pricelist");
          const priceListBody = JSON.stringify([{ stockItemId: 41, code: "SYN-041", name: "Synthetic cloth", stockGroupName: "Cloth", baseSellingPrice: "20", hasCustomPrice: true, sellingPrice: "21", quantity: "8", costPrice: "SECRET-COST", offloadingCost: "SECRET-OFFLOAD", highestPriceSold: "SECRET-HIGH", lowestPriceSold: "SECRET-LOW", qtySold: "SECRET-SOLD" }]);
          if (!priceListContext || !(await savePageResponse(priceListContext, new Response(priceListBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("POS price-list snapshot failed");
          const stockInSalesContext = pageReadContext("/api/reports/stock-in-sales?startDate=2026-12-01&endDate=2026-12-31&grouping=monthly&profitFilter=all&locationIds=61", undefined, captureCompanyReadSnapshot(), "/stock-in-sales-report");
          const stockInSalesMetrics = { openingStockQty: 10, openingStockValue: 90, stockInQty: 4, stockInValue: 40, stockInAvgRate: 10, stockAdjustmentQty: 0, stockAdjustmentValue: 0, totalAvailableQty: 14, stockOutQty: 3, stockOutValue: 30, closingStockQty: 11, closingStockValue: 110, totalSales: 60, costOfSales: 40, costProfit: 20, avgProfitPerBale: 6.66, privateReconciliation: "SECRET-RECONCILIATION" };
          const stockInSalesBody = JSON.stringify({ generatedAt: "SECRET-GENERATED", rowCount: 1, rows: [{ ...stockInSalesMetrics, periodKey: "2026-12", periodStart: "2026-12-01", periodEnd: "2026-12-31" }], summary: stockInSalesMetrics, reconciliation: { private: "SECRET-RECONCILIATION" } });
          if (!${JSON.stringify(verifyPrepareUi)} && (!stockInSalesContext || !(await savePageResponse(stockInSalesContext, new Response(stockInSalesBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }))))) throw new Error("Stock and Sales summary snapshot failed");
          const salesDetailPage = "/sales-report/detail?startDate=2026-12-01&endDate=2026-12-11";
          const salesDetailContext = pageReadContext("/api/reports/stock-in-sales/detail?startDate=2026-12-01&endDate=2026-12-11&stockInPage=2&stockOutPage=1&limit=25", undefined, captureCompanyReadSnapshot(), salesDetailPage);
          const salesDetailBody = JSON.stringify({ generatedAt: "2026-12-11T09:00:00Z", period: { startDate: "2026-12-01", endDate: "2026-12-11" }, stockIn: { total: 30, page: 2, limit: 25, totalPages: 2, truncated: false, rows: [{ id: 401, activityDate: "2026-12-02", containerNumber: "SECRET-CONTAINER", locationName: "Warehouse A", stockItemName: "Synthetic cloth", quantity: 2, totalValue: 20 }] }, stockOut: { total: 1, page: 1, limit: 25, totalPages: 1, truncated: false, rows: [{ id: 402, sourceType: "Sale", activityDate: "2026-12-10", locationName: "Warehouse B", stockItemName: "Synthetic cloth", quantity: 1, totalSales: 15, totalCost: 9, costProfit: 6 }] } });
          if (!salesDetailContext || !(await savePageResponse(salesDetailContext, new Response(salesDetailBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("Sales Detail snapshot failed");
          const salesDetailBulkRejected = !(await savePageResponse(pageReadContext("/api/reports/stock-in-sales/detail?startDate=2026-12-01&endDate=2026-12-11&exportAll=true", undefined, captureCompanyReadSnapshot(), salesDetailPage), new Response(salesDetailBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })));
          const itemMarketContext = pageReadContext("/api/reports/item-market-analysis?companyIds=7", undefined, captureCompanyReadSnapshot(), "/item-market-analysis");
          const itemMarketBody = JSON.stringify({ rows: [{ companyId: 7, companyCode: "SYN", companyName: "Synthetic Company", stockItemId: 41, code: "SYN-041", name: "Synthetic cloth", stockGroupName: "Cloth", importCount: 1, importedQty: 10, purchaseValue: "SECRET-PURCHASE", historicalCost: "SECRET-COST", soldQty: 4, revenue: 80, profit: 20, avgSellingPrice: 20, profitPerUnit: 5, marginPct: 25, marketStatus: "strong" }], companySummaries: [{ companyId: 7, companyCode: "SYN", companyName: "Synthetic Company", itemCount: 1, importedQty: 10, soldQty: 4, revenue: 80, profit: 20, marginPct: 25 }], summary: { itemCount: 1, importedQty: 10, soldQty: 4, revenue: 80, profit: 20, marginPct: 25 }, generatedAt: "SECRET-GENERATED" });
          if (!${JSON.stringify(verifyPrepareUi)} && (!itemMarketContext || !(await savePageResponse(itemMarketContext, new Response(itemMarketBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }))))) throw new Error("Item Market snapshot failed");
          const mismatchedScopeRejected = !(await savePageResponse(posDaybookContext, new Response(posDaybookBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "8:other-user" } })));
          const openingContext = pageReadContext("/api/reports/opening-stock-summary", undefined, captureCompanyReadSnapshot(), "/opening-stock");
          const openingBody = JSON.stringify({ stockGroups: [{ id: 91, code: "CLOTH", name: "Cloth", itemCount: 1, opening: { quantity: 10, rate: 9, value: 90 }, closing: { quantity: 8, rate: 11, value: 88 } }], grandTotal: { opening: { quantity: 10, value: 90 }, closing: { quantity: 8, value: 88 } }, filters: { locationId: null }, notes: { private: "SECRET-OPENING-NOTE" } });
          if (!${JSON.stringify(verifyPrepareUi)} && (!openingContext || !(await savePageResponse(openingContext, new Response(openingBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }))))) throw new Error("Opening Stock summary snapshot failed");
          const openingDetailContext = pageReadContext("/api/reports/opening-stock-summary/91/items", undefined, captureCompanyReadSnapshot(), "/opening-stock/91");
          const openingDetailBody = JSON.stringify({ stockGroup: { id: 91, code: "CLOTH", name: "Cloth", private: "SECRET-GROUP" }, items: [{ id: 41, code: "SYN-041", name: "Synthetic cloth", uom: "BL", opening: { quantity: 10, rate: 9, value: 90 }, closing: { quantity: 8, rate: 11, value: 88 } }], grandTotal: { opening: { value: 90 }, closing: { value: 88 } } });
          if (!${JSON.stringify(verifyPrepareUi)} && (!openingDetailContext || !(await savePageResponse(openingDetailContext, new Response(openingDetailBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } }))))) throw new Error("Opening Stock detail snapshot failed");
          const combinedContext = pageReadContext("/api/offline-reports/combined-inventory", undefined, captureCompanyReadSnapshot(), "/inventory");
          const combinedBody = JSON.stringify({ basisVersion: "combined-inventory-atomic-v1", companyId: 7, actorId: "SECRET-ACTOR", locationIds: [61], capturedAt: "2026-12-11T09:00:00.000Z", complete: true, rows: [{ stockItemId: 41, stockItemCode: "SYN-041", stockItemName: "Synthetic cloth", stockGroupId: 91, stockGroupName: "Cloth", inHandQty: 11, otwQty: 4, totalQty: 15, avgRate: 999, combinedValue: 14985 }] });
          if (!combinedContext || !(await savePageResponse(combinedContext, new Response(combinedBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("Combined Inventory snapshot failed");
          const netPositionContext = pageReadContext("/api/offline-reports/net-position-summary?currency=USD&toDate=2026-12-11", undefined, captureCompanyReadSnapshot(), "/net-position-details");
          const netPositionBody = JSON.stringify({ basisVersion: "net-position-canonical-v3-3868", companyId: 7, currency: "USD", asOf: "2026-12-11", forUsTotal: 1500, onUsTotal: 400, netPosition: 1100, netPositionLabel: "We have more than we owe", capturedAt: "2026-12-11T09:00:00.000Z", forUs: [{ secret: "SECRET-ACCOUNT" }] });
          if (!netPositionContext || !(await savePageResponse(netPositionContext, new Response(netPositionBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("Net Position snapshot failed");
          const staleBasisRejected = !(await savePageResponse(netPositionContext, new Response(JSON.stringify({ ...JSON.parse(netPositionBody), basisVersion: "legacy-pre-3858" }), { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })));
          const netProfitContext = pageReadContext("/api/reports/net-profit-statement?startDate=2026-12-01&endDate=2026-12-11", undefined, captureCompanyReadSnapshot(), "/net-profit-report");
          const netProfitBody = JSON.stringify({ basisVersion: "net-profit-statement-canonical-v1", companyId: 7, currency: "USD", startDate: "2026-12-01", endDate: "2026-12-11", capturedAt: "2026-12-11T09:00:00.000Z", netPosition: 1100, leftPane: { openingStock: { value: 10 }, purchaseAccounts: { total: 20, count: 1, accounts: [{ id: 1, code: "PURCHASES", name: "Purchases", debit: 20, credit: 0, balance: 20, rawVoucher: "SECRET-VOUCHER" }] }, directExpenses: { total: 5, count: 0, accounts: [] }, tradingTotal: 35, grossProfit: 60, indirectExpenses: { total: 5, count: 0, accounts: [] }, netProfit: 60 }, rightPane: { salesAccounts: { total: 100 }, directIncomes: { total: 0, count: 0, accounts: [] }, closingStock: { value: 0 }, tradingTotal: 100, grossProfitBf: 60, indirectIncomes: { total: 0, count: 0, accounts: [] }, total: 100 }, rawVouchers: [{ description: "SECRET-NARRATION" }] });
          if (!netProfitContext || !(await savePageResponse(netProfitContext, new Response(netProfitBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("Net Profit snapshot failed");
          const supplierProfitContext = pageReadContext("/api/supplier-profit-reconciliation/report?supplierId=82&startDate=2026-12-01&endDate=2026-12-11", undefined, captureCompanyReadSnapshot(), "/supplier-profit-reconciliation");
          const supplierProfitBody = JSON.stringify({ basisVersion: "supplier-profit-reconciliation-v1", companyId: 7, capturedAt: "2026-12-11T09:00:00.000Z", complete: true, detailsTruncated: false, itemsTruncated: false, supplier: { id: 82, name: "Synthetic supplier", privateContact: "SECRET-CONTACT" }, groupId: null, dateRange: { from: "2026-12-01", to: "2026-12-11" }, grouping: "daily", totals: { salesRevenue: 100, recordedCogs: 70, salesReportProfit: 30 }, periods: [{ period: "2026-12-11", revenue: 100, cogs: 70, salesReportProfit: 30 }], items: [{ id: 41, code: "SYN-041", name: "Synthetic cloth", revenue: 100, cogs: 70, rawVoucher: "SECRET-VOUCHER" }], saleDetails: [{ voucher: "SECRET-VOUCHER" }], warnings: [] });
          if (!supplierProfitContext || !(await savePageResponse(supplierProfitContext, new Response(supplierProfitBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("Supplier Profit snapshot failed");
          const comparisonUrl = "/api/dashboard/sales-report-comparison?startDate=2026-12-01&endDate=2026-12-11&companyFilter=SYN%2CALT&offlineScope=exact-v1";
          const comparisonContext = pageReadContext(comparisonUrl, undefined, captureCompanyReadSnapshot(), "/sales-report/comparison");
          const comparisonBody = JSON.stringify({ basisVersion: "sales-comparison-exact-v1", companyIds: [7, 8], companyCodes: ["ALT", "SYN"], companies: [{ id: 8, code: "ALT", name: "Alternate Company", private: "SECRET-COMPANY" }, { id: 7, code: "SYN", name: "Synthetic Company" }], startDate: "2026-12-01", endDate: "2026-12-11", capturedAt: "2026-12-11T09:00:00.000Z", complete: true, rows: [{ stockItemId: 41, stockItemCode: "SYN-041", stockItemName: "Synthetic cloth", stockGroupName: "Cloth", quantity: "2", totalSales: "100", costProfit: "30", companyId: 7, companyCode: "SYN", companyName: "Synthetic Company", voucherNumber: "SECRET-COMPARISON-VOUCHER" }, { stockItemId: 81, stockItemCode: "SYN-041", stockItemName: "Synthetic cloth", stockGroupName: "Cloth", quantity: "3", totalSales: "120", costProfit: "40", companyId: 8, companyCode: "ALT", companyName: "Alternate Company" }] });
          if (!comparisonContext || !(await savePageResponse(comparisonContext, new Response(comparisonBody, { status: 200, headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:synthetic-user" } })))) throw new Error("Sales Comparison snapshot failed");
          window.fetch = original;
          return { tickets: await db.offlineColdStartTickets.count(), snapshots: await db.offlineReadSnapshots.count(), mismatchedScopeRejected, staleBasisRejected, salesDetailBulkRejected };
        };
      `,
    },
    bundle: true,
    platform: "browser",
    format: "esm",
    target: "es2022",
    define: { "import.meta.env": JSON.stringify({ VITE_OFFLINE_POS_CASH_ENABLED: "0" }) },
    write: false,
  });
  const seedJs = seedBundle.outputFiles[0]?.text;
  if (!seedJs) throw new Error("OFFLINE_NORMAL_ROUTE_SEED_MISSING");
  return seedJs;
}
