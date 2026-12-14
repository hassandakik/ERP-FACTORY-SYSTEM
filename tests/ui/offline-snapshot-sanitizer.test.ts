import { describe, expect, it } from "vitest";
import { sanitizeOfflineSnapshotBody } from "@/lib/offline/sanitizeOfflineSnapshot";
describe("offline snapshot storage minimization", () => {
  it("stores a genuine voucher-history row without narration, parties, or entry details", () => {
    const url = "/api/offline-reports/voucher-history?startDate=2026-12-11&endDate=2026-12-11";
    const saved = JSON.parse(sanitizeOfflineSnapshotBody(url, JSON.stringify({
      basisVersion: "offline-voucher-history-v1", companyId: 7, capturedAt: "2026-12-11T10:00:00.000Z", complete: true,
      scope: { startDate: "2026-12-11", endDate: "2026-12-11", secret: "scope" },
      rows: [{ id: 9, voucherNumber: "JV-9", voucherType: "Journal", voucherDate: "2026-12-11", optional: false, totalAmount: "25", currency: "USD", locationName: "Office", createdAt: "2026-12-11T08:00:00.000Z", description: "SECRET", customerName: "PRIVATE", entries: [{ debit: 25 }] }],
    }), 7));
    expect(saved.rows).toEqual([{ id: 9, voucherNumber: "JV-9", voucherType: "Journal", voucherDate: "2026-12-11", optional: false, totalAmount: "25", currency: "USD", locationName: "Office", createdAt: "2026-12-11T08:00:00.000Z" }]);
    expect(JSON.stringify(saved)).not.toMatch(/SECRET|PRIVATE|description|customerName|entries|debit/);
    expect(() => sanitizeOfflineSnapshotBody(`${url}&page=1`, JSON.stringify(saved), 7)).toThrow("SCOPE");
  });
  it("stores only displayed account and party balance fields", () => {
    const accounts = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/offline-reports/account-balances",
        JSON.stringify({
          basisVersion: "offline-account-balances-book-v1",
          companyId: 7,
          capturedAt: "2026-12-14T10:00:00.000Z",
          complete: true,
          rows: [{ accountId: 1, type: "ledger", code: "CASH", name: "Cash", balance: "25", balanceSide: "Dr", phone: "secret", ledgerEntries: [1] }],
          asOfDate: "2026-12-14",
          allPosted: true,
          privateMeta: "secret",
        }),
        7
      )
    );
    expect(accounts).toEqual({
      basisVersion: "offline-account-balances-book-v1",
      companyId: 7,
      capturedAt: "2026-12-14T10:00:00.000Z",
      complete: true,
      rows: [{ accountId: 1, type: "ledger", code: "CASH", name: "Cash", balance: "25", balanceSide: "Dr" }],
      asOfDate: "2026-12-14",
      allPosted: true,
    });
    const parties = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/offline-reports/customer-balances",
        JSON.stringify({ basisVersion: "offline-customer-balances-v1", companyId: 7, capturedAt: "2026-12-14T10:00:00.000Z", complete: true, rows: [{ id: 2, code: "C2", legalName: "Customer", active: true, balance: 10, balanceSide: "Dr", balanceBasis: "ledger", phone: "secret", email: "secret@example.test", transactions: [1] }] }),
        7
      )
    );
    expect(parties).toEqual({ basisVersion: "offline-customer-balances-v1", companyId: 7, capturedAt: "2026-12-14T10:00:00.000Z", complete: true, rows: [{ id: 2, code: "C2", legalName: "Customer", active: true, balance: 10, balanceSide: "Dr", balanceBasis: "ledger" }] });
    expect(() => sanitizeOfflineSnapshotBody("/api/offline-reports/customer-balances?extra=1", JSON.stringify(parties), 7)).toThrow("SCOPE");
    expect(() => sanitizeOfflineSnapshotBody("/api/offline-reports/account-balances", JSON.stringify(accounts), 8)).toThrow("ROWS");
    expect(JSON.stringify({ accounts, parties })).not.toMatch(/phone|email|ledgerEntries|transactions|privateMeta|secret/);
  });
  it("keeps only rendered Stock Transfer History fields for one exact date range", () => {
    const url = "/api/stock-transfers/list?startDate=2026-12-02&endDate=2026-12-09";
    const saved = JSON.parse(sanitizeOfflineSnapshotBody(url, JSON.stringify([{
      transferId: 8,
      voucherId: 9,
      voucherNumber: "ST-9",
      voucherDate: "2026-12-04",
      notes: "SECRET-NOTE",
      inventoryApplied: true,
      sourceLocationName: "A",
      destinationLocationName: "B",
      itemCount: 1,
      totalAmount: 999,
      stockItemNames: ["Fabric"],
      createdAt: "2026-12-04T10:00:00.000Z",
    }])));
    expect(saved).toEqual([{
      voucherNumber: "ST-9",
      voucherDate: "2026-12-04",
      inventoryApplied: true,
      sourceLocationName: "A",
      destinationLocationName: "B",
      itemCount: 1,
      stockItemNames: ["Fabric"],
      createdAt: "2026-12-04T10:00:00.000Z",
    }]);
    expect(JSON.stringify(saved)).not.toMatch(/SECRET|999|transferId|voucherId|notes|totalAmount/);
    expect(() => sanitizeOfflineSnapshotBody(`${url}&page=2`, JSON.stringify([]))).toThrow("SCOPE");
  });
  it("stores only the exact Sales Summary contract and rendered aggregates", () => {
    const saved = JSON.parse(sanitizeOfflineSnapshotBody(
      "/api/offline-reports/sales-summary?startDate=2026-12-01&endDate=2026-12-11&grouping=monthly&mergeView=false&profitFilter=positive&search=fabric&locationIds=61&stockGroupIds=4",
      JSON.stringify({
        basisVersion: "sales-summary-exact-v1", companyId: 7, capturedAt: "2026-12-11T12:00:00.000Z", complete: true,
        scope: { startDate: "2026-12-01", endDate: "2026-12-11", grouping: "monthly", mergeView: false, profitFilter: "positive", search: "fabric", locationIds: [61], stockGroupIds: [4], internal: "SECRET-SCOPE" },
        groups: [{ dateKey: "2026-12", displayDate: "December 2026", totalSales: 144, totalCost: 100, costProfit: 44, itemCount: 3, totalQty: 4, isCreditSale: false, hasMixedSales: false, customerName: "SECRET-CUSTOMER" }],
        totals: { itemCount: 3, totalQty: 4, totalSales: 144, totalCost: 100, totalConfiguredCost: 100, costProfit: 44, configuredProfit: 44, rawVoucherTotal: 999 },
        rawRows: [{ voucherNumber: "SECRET-VOUCHER" }],
      }),
      7
    ));
    expect(saved.scope).toEqual({ startDate: "2026-12-01", endDate: "2026-12-11", grouping: "monthly", mergeView: false, profitFilter: "positive", search: "fabric", locationIds: [61], stockGroupIds: [4] });
    expect(saved.groups[0].totalSales).toBe(144);
    expect(JSON.stringify(saved)).not.toMatch(/SECRET|rawRows|rawVoucherTotal|customerName/);
  });
  it("keeps only complete Combined Inventory quantities", () => {
    const body = JSON.stringify({
      basisVersion: "combined-inventory-atomic-v1",
      companyId: 7,
      actorId: "private-user",
      locationIds: [61],
      capturedAt: "2026-12-11T00:00:00Z",
      complete: true,
      rows: [
        {
          stockItemId: 4,
          stockItemCode: "A",
          stockItemName: "Alpha",
          stockGroupId: 2,
          stockGroupName: "Group",
          inHandQty: 7,
          otwQty: 5,
          totalQty: 12,
          combinedValue: 999,
          avgRate: 99,
        },
      ],
    });
    const saved = JSON.parse(sanitizeOfflineSnapshotBody("/api/offline-reports/combined-inventory", body, 7));
    expect(saved.rows[0]).toEqual({
      stockItemId: 4,
      stockItemCode: "A",
      stockItemName: "Alpha",
      stockGroupId: 2,
      stockGroupName: "Group",
      inHandQty: 7,
      otwQty: 5,
      totalQty: 12,
    });
    expect(JSON.stringify(saved)).not.toContain("private-user");
    expect(() => sanitizeOfflineSnapshotBody("/api/offline-reports/combined-inventory?locationIds=61", body, 7)).toThrow(
      "SCOPE"
    );
    expect(() => sanitizeOfflineSnapshotBody("/api/offline-reports/combined-inventory", body, 8)).toThrow(
      "SHAPE"
    );
  });
  it("rejects stale-basis and cross-company Net Position captures", () => {
    const response = {
      basisVersion: "net-position-canonical-v3-3868",
      companyId: 7,
      currency: "USD",
      asOf: "2026-12-11",
      forUsTotal: 100,
      onUsTotal: 40,
      netPosition: 60,
      netPositionLabel: "We have more than we owe",
      capturedAt: "2026-12-11T00:00:00Z",
      rawLedgerRows: [{ secret: true }],
    };
    const saved = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/offline-reports/net-position-summary?currency=USD&toDate=2026-12-11",
        JSON.stringify(response),
        7
      )
    );
    expect(saved.netPosition).toBe(60);
    expect(saved).not.toHaveProperty("rawLedgerRows");
    expect(() =>
      sanitizeOfflineSnapshotBody(
        "/api/offline-reports/net-position-summary?currency=USD&toDate=2026-12-11",
        JSON.stringify(response),
        8
      )
    ).toThrow("COMPANY_SCOPE");
    expect(() =>
      sanitizeOfflineSnapshotBody(
        "/api/offline-reports/net-position-summary?currency=USD&toDate=2026-12-11",
        JSON.stringify({ ...response, basisVersion: "net-position-canonical-v1" }),
        7
      )
    ).toThrow("STALE_BASIS");
  });
  it("accepts only an exact active-company Item Market response", () => {
    const response = {
      rows: [
        {
          companyId: 7,
          companyCode: "C",
          companyName: "Co",
          stockItemId: 99,
          code: "A",
          name: "Alpha",
          stockGroupName: "G",
          importCount: 1,
          importedQty: 10,
          purchaseValue: 999,
          soldQty: 4,
          revenue: 80,
          historicalCost: 60,
          profit: 20,
          avgSellingPrice: 20,
          profitPerUnit: 5,
          marginPct: 25,
          marketStatus: "strong",
        },
      ],
      companySummaries: [
        {
          companyId: 7,
          companyCode: "C",
          companyName: "Co",
          itemCount: 1,
          importedQty: 10,
          soldQty: 4,
          revenue: 80,
          profit: 20,
          marginPct: 25,
        },
      ],
      summary: { itemCount: 1, importedQty: 10, soldQty: 4, revenue: 80, profit: 20, marginPct: 25 },
      generatedAt: "private",
    };
    const saved = JSON.parse(
      sanitizeOfflineSnapshotBody("/api/reports/item-market-analysis?companyIds=7", JSON.stringify(response), 7)
    );
    expect(saved.rows[0]).not.toHaveProperty("purchaseValue");
    expect(saved.rows[0]).not.toHaveProperty("historicalCost");
    expect(saved.rows[0]).not.toHaveProperty("stockItemId");
    expect(() => sanitizeOfflineSnapshotBody("/api/reports/item-market-analysis", JSON.stringify(response), 7)).toThrow(
      "COMPANY_SCOPE"
    );
    expect(() =>
      sanitizeOfflineSnapshotBody("/api/reports/item-market-analysis?companyIds=7,8", JSON.stringify(response), 7)
    ).toThrow("COMPANY_SCOPE");
    expect(() =>
      sanitizeOfflineSnapshotBody("/api/reports/item-market-analysis?companyIds=8", JSON.stringify(response), 7)
    ).toThrow("COMPANY_SCOPE");
    expect(() =>
      sanitizeOfflineSnapshotBody(
        "/api/reports/item-market-analysis?companyIds=7",
        JSON.stringify({ ...response, rows: [{ ...response.rows[0], companyId: 8 }] }),
        7
      )
    ).toThrow("RESPONSE_SCOPE");
  });
  it("keeps only bounded Stock and Sales summary metrics", () => {
    const metrics = {
      openingStockQty: 1,
      stockInQty: 2,
      stockOutQty: 1,
      closingStockQty: 2,
      closingStockValue: 20,
      totalSales: 8,
      costProfit: 3,
      costOfSales: 5,
      privateReconciliation: "secret",
    };
    const result = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/reports/stock-in-sales?startDate=2026-12-01",
        JSON.stringify({
          generatedAt: "private",
          rowCount: 1,
          rows: [{ ...metrics, periodKey: "2026-12", periodStart: "2026-12-01", periodEnd: "2026-12-31" }],
          summary: metrics,
          reconciliation: { private: true },
        })
      )
    );
    expect(result).toEqual({
      rows: [
        {
          periodKey: "2026-12",
          periodStart: "2026-12-01",
          periodEnd: "2026-12-31",
          openingStockQty: 1,
          stockInQty: 2,
          stockOutQty: 1,
          closingStockQty: 2,
          closingStockValue: 20,
          totalSales: 8,
          costProfit: 3,
        },
      ],
      summary: {
        openingStockQty: 1,
        stockInQty: 2,
        stockOutQty: 1,
        closingStockQty: 2,
        closingStockValue: 20,
        totalSales: 8,
        costProfit: 3,
      },
    });
  });
  it("keeps only bounded Sales Detail page fields and rejects bulk export", () => {
    const body = JSON.stringify({
      generatedAt: "2026-12-11T00:00:00Z",
      period: { startDate: "2026-12-01", endDate: "2026-12-11" },
      stockIn: {
        total: 2,
        page: 1,
        limit: 25,
        totalPages: 1,
        truncated: false,
        rows: [
          {
            id: 9,
            activityDate: "2026-12-02",
            containerNumber: "SECRET",
            locationName: "A",
            stockItemName: "Cloth",
            quantity: 2,
            totalValue: 20,
          },
        ],
      },
      stockOut: {
        total: 1,
        page: 1,
        limit: 25,
        totalPages: 1,
        truncated: false,
        rows: [
          {
            id: 10,
            sourceType: "Sale",
            activityDate: "2026-12-10",
            locationName: "B",
            stockItemName: "Cloth",
            quantity: 1,
            totalSales: 15,
            totalCost: 9,
            costProfit: 6,
          },
        ],
      },
    });
    const url =
      "/api/reports/stock-in-sales/detail?startDate=2026-12-01&endDate=2026-12-11&stockInPage=1&stockOutPage=1&limit=25";
    const saved = JSON.parse(sanitizeOfflineSnapshotBody(url, body));
    expect(saved.stockIn.rows[0]).toEqual({
      activityDate: "2026-12-02",
      locationName: "A",
      stockItemName: "Cloth",
      quantity: 2,
      totalValue: 20,
    });
    expect(saved.stockOut.rows[0]).toEqual({
      activityDate: "2026-12-10",
      locationName: "B",
      stockItemName: "Cloth",
      quantity: 1,
      totalValue: 15,
    });
    expect(JSON.stringify(saved)).not.toContain("SECRET");
    expect(() => sanitizeOfflineSnapshotBody(`${url}&exportAll=true`, body)).toThrow("OFFLINE_SALES_DETAIL_SCOPE");
  });
  it("keeps only read-only POS price-list fields", () => {
    const result = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/pos/price-list?locationId=7",
        JSON.stringify([
          {
            stockItemId: 1,
            code: "A",
            name: "Alpha",
            stockGroupName: "G",
            sellingPrice: "12",
            quantity: "4",
            costPrice: "9",
            offloadingCost: "1",
            highestPriceSold: "15",
            qtySold: "3",
          },
        ])
      )
    );
    expect(result).toEqual([
      { stockItemId: 1, code: "A", name: "Alpha", stockGroupName: "G", sellingPrice: "12", quantity: "4" },
    ]);
  });
  it("removes Opening Stock rates and values before persistence", () => {
    const summary = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/reports/opening-stock-summary",
        JSON.stringify({
          stockGroups: [
            {
              id: 91,
              code: "C",
              name: "Cloth",
              itemCount: 2,
              opening: { quantity: 10, rate: 9, value: 90 },
              closing: { quantity: 8, rate: 11, value: 88 },
            },
          ],
          grandTotal: { opening: { quantity: 10, value: 90 }, closing: { quantity: 8, value: 88 } },
          filters: { locationId: null },
          notes: { private: "secret" },
        })
      )
    );
    expect(summary).toEqual({
      stockGroups: [
        { id: 91, code: "C", name: "Cloth", itemCount: 2, opening: { quantity: 10 }, closing: { quantity: 8 } },
      ],
      filters: { locationId: null },
    });
    const detail = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/reports/opening-stock-summary/91/items",
        JSON.stringify({
          stockGroup: { id: 91, code: "C", name: "Cloth", private: "secret" },
          items: [
            {
              id: 41,
              code: "S",
              name: "Stock",
              uom: "BL",
              opening: { quantity: 10, rate: 9, value: 90 },
              closing: { quantity: 8, rate: 11, value: 88 },
            },
          ],
          grandTotal: { opening: { value: 90 }, closing: { value: 88 } },
        })
      )
    );
    expect(detail).toEqual({
      stockGroup: { id: 91, code: "C", name: "Cloth" },
      items: [{ id: 41, code: "S", name: "Stock", uom: "BL", opening: { quantity: 10 }, closing: { quantity: 8 } }],
    });
  });
  it("stores a POS daybook period without receipt, customer, narration, item, cost, or profit fields", () => {
    const value = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/vouchers?startDate=2026-12-11&endDate=2026-12-11",
        JSON.stringify([
          {
            id: 99,
            voucherNumber: "SECRET-RECEIPT",
            voucherType: "Sales",
            voucherDate: "2026-12-11",
            description: "SECRET-NARRATION",
            customerName: "SECRET-CUSTOMER",
            optional: false,
            totalAmount: "25",
            currency: "USD",
            nativeZmwTotal: null,
            locationId: 61,
            locationName: "Assigned till",
            createdAt: "2026-12-11T08:00:00.000Z",
            salesItems: [{ costPrice: "9", profit: "16" }],
          },
        ])
      )
    );
    expect(value).toEqual([
      {
        voucherType: "Sales",
        voucherDate: "2026-12-11",
        optional: false,
        totalAmount: "25",
        currency: "USD",
        nativeZmwTotal: null,
        locationId: 61,
        locationName: "Assigned till",
        createdAt: "2026-12-11T08:00:00.000Z",
      },
    ]);
  });
  it("removes POS customer contacts and account linkage before persistence", () => {
    const value = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/pos/customers",
        JSON.stringify([
          {
            id: 4,
            legalName: "Saved customer",
            phone: "+260-private",
            email: "private@example.invalid",
            ledgerAccountId: 99,
            balance: 25,
            balanceSide: "Dr",
          },
        ])
      )
    );
    expect(value).toEqual([{ id: 4, legalName: "Saved customer", balance: 25, balanceSide: "Dr" }]);
  });
  it("stores only displayed offload search fields", () => {
    const value = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/offload-item-search?q=cloth",
        JSON.stringify([
          {
            itemName: "Cloth",
            quantity: "2",
            rate: "9",
            lineTotal: "18",
            containerNumber: "C-1",
            offloadDate: "2026-12-01",
            poNumber: "SECRET-PO",
            supplierName: "Private supplier",
            currency: "USD",
            importDate: "2026-11-01",
            containerStatus: "OFFLOADED",
          },
        ])
      )
    );
    expect(value).toEqual([
      {
        itemName: "Cloth",
        quantity: "2",
        rate: "9",
        lineTotal: "18",
        containerNumber: "C-1",
        offloadDate: "2026-12-01",
      },
    ]);
  });
  it("removes every voucher row from a ledger period summary", () => {
    const value = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/reports/ledger-vouchers/12/2026/12?startDate=2026-12-01&endDate=2026-12-31",
        JSON.stringify({
          companyId: 7,
          account: { id: 12, code: "CASH", name: "Cash", openingBalance: "secret" },
          startDate: "2026-12-01",
          endDate: "2026-12-31",
          year: 2026,
          month: 12,
          monthName: "December",
          openingBalance: -10,
          totals: { debit: 20, credit: 15 },
          closingBalance: -15,
          vouchers: [{ voucherId: 999, particulars: "Private", debit: 20 }],
        })
      )
    );
    expect(value).not.toHaveProperty("vouchers");
    expect(value.account).toEqual({ id: 12, code: "CASH", name: "Cash" });
    expect(value.totals).toEqual({ debit: 20, credit: 15 });
  });
  it("stores aggregate sales without raw sale or customer data", () => {
    const value = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/sales-report/summary?startDate=2026-12-01&endDate=2026-12-31&grouping=daily&mergeView=false&profitFilter=all",
        JSON.stringify({
          groups: [
            {
              date: "2026-12-11",
              dateKey: "2026-12-11",
              displayDate: "2026-12-11",
              totalSales: 100,
              totalCost: 70,
              totalConfiguredCost: 75,
              costProfit: 30,
              configuredProfit: 25,
              itemCount: 2,
              totalQty: 3,
              isCreditSale: false,
              hasMixedSales: false,
              items: [{ voucherId: 99, customerName: "Private" }],
            },
          ],
          totals: {
            itemCount: 2,
            totalQty: 3,
            totalSales: 100,
            totalCost: 70,
            totalConfiguredCost: 75,
            costProfit: 30,
            configuredProfit: 25,
            customerName: "Private",
          },
          companies: [{ code: "SECRET", name: "Other" }],
        })
      )
    );
    expect(value.groups[0]).not.toHaveProperty("items");
    expect(value.totals).not.toHaveProperty("customerName");
    expect(value).not.toHaveProperty("companies");
    expect(value.groups[0].totalSales).toBe(100);
  });
  it("stores only posted aggregates for a ledger monthly summary", () => {
    const value = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/reports/ledger-monthly-summary/12?startDate=2026-01-01&endDate=2026-12-31",
        JSON.stringify({
          account: { id: 12, code: "CASH", name: "Cash", openingBalance: "private" },
          openingBalance: -10,
          months: [{ month: 1, monthName: "January", debit: 2, credit: 3, closingBalance: -9, voucherIds: [99] }],
          grandTotal: { debit: 2, credit: 3, closingBalance: -9, internalDifference: 1 },
          dateRange: { startDate: "2026-01-01", endDate: "2026-12-31", generatedBy: "private" },
          rentServiceMonthPreview: { kind: "non-posting-rental-subledger", total: 999 },
        })
      )
    );
    expect(value).toEqual({
      account: { id: 12, code: "CASH", name: "Cash" },
      openingBalance: -10,
      months: [{ month: 1, monthName: "January", debit: 2, credit: 3, closingBalance: -9 }],
      grandTotal: { debit: 2, credit: 3, closingBalance: -9 },
      dateRange: { startDate: "2026-01-01", endDate: "2026-12-31" },
    });
  });
  it("removes inventory costs before persistence", () => {
    const value = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/inventory",
        JSON.stringify({
          total: 1,
          data: [
            {
              inventoryId: 1,
              locationId: 2,
              locationName: "L",
              stockItemId: 3,
              stockItemCode: "S",
              stockItemName: "Stock",
              stockItemUom: "kg",
              quantity: "2",
              stockGroupId: 4,
              averageRate: "9",
              totalValue: "18",
              companyId: 7,
            },
          ],
        })
      )
    );
    expect(value.data[0]).not.toHaveProperty("averageRate");
    expect(value.data[0]).not.toHaveProperty("totalValue");
    expect(value.data[0]).not.toHaveProperty("companyId");
    expect(value.data[0].stockGroupId).toBe(4);
  });
  it("removes party contacts and financial fields before persistence", () => {
    const value = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/suppliers",
        JSON.stringify([
          {
            id: 1,
            code: "S",
            legalName: "Supplier",
            active: true,
            email: "private",
            phone: "123",
            taxId: "tax",
            openingBalance: "9",
          },
        ])
      )
    );
    expect(value).toEqual([{ id: 1, code: "S", legalName: "Supplier", active: true }]);
  });
  it("stores only quantity fields for one location movement month", () => {
    const value = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/locations/61/stock-items/41/vouchers/2026/12?startDate=2026-12-01&endDate=2026-12-31",
        JSON.stringify({
          stockItem: { id: 41, code: "S-41", name: "Cloth", uom: "kg", costPrice: 99 },
          location: { id: 61, code: "WH", name: "Warehouse", whatsappGroupChatId: "private" },
          year: 2026,
          month: 12,
          monthName: "December",
          transactions: [
            {
              date: "2026-12-11",
              particulars: "private reference",
              vchType: "Sale",
              voucherId: 991,
              inwardQty: 0,
              inwardRate: 0,
              inwardValue: 0,
              outwardQty: 2,
              outwardRate: 40,
              outwardValue: 80,
              closingQty: 8,
              closingRate: 9,
              closingValue: 72,
              posSellingValue: 100,
            },
          ],
          totals: { inwardQty: 0, inwardValue: 0, outwardQty: 2, outwardValue: 80, closingQty: 8, closingValue: 72 },
        })
      )
    );
    expect(value.stockItem).toEqual({ id: 41, code: "S-41", name: "Cloth", uom: "kg" });
    expect(value.location).toEqual({ id: 61, code: "WH", name: "Warehouse" });
    expect(value.transactions).toEqual([
      { date: "2026-12-11", vchType: "Sale", inwardQty: 0, outwardQty: 2, closingQty: 8 },
    ]);
    expect(value.totals).toEqual({ inwardQty: 0, outwardQty: 2, closingQty: 8 });
  });
});
