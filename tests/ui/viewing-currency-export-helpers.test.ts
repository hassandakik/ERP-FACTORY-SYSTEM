import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const exportRows = vi.hoisted(() => vi.fn());
vi.mock("@/erp-core", () => ({
  erpReportFileName: (name: string, ext: string) => `${name}.${ext}`,
  exportErpReportRowsExcel: exportRows,
}));

import { exportDaybookDetail, exportDaybookSummary } from "../../client/src/pages/daybook/exportDaybook";
import type { Voucher } from "../../client/src/pages/daybook/types";
import { productionOverviewExport } from "../../client/src/pages/factory/dailyproductionreport/components/productionOverviewExport";
import type { ReportData } from "../../client/src/pages/factory/dailyproductionreport/types";
import {
  brandLabel,
  locationLabel,
  productLabel,
  rankingSheet,
  sizeLabel,
  stockSheet,
} from "../../client/src/pages/retail/retailDashboardExport";
import { getJson, type DashboardRow } from "../../client/src/pages/retail/RetailDashboardRankingTable";
import {
  costPerKgUsd,
  escapeSupplierCsvCell,
  fmtDateRange,
  fmtKg,
  fmtMoney,
  fmtNum,
  fmtUsd,
  lastMonthRange,
  lastYearRange,
  thisMonthRange,
  thisYearRange,
  todayStr,
  yesterdayStr,
} from "../../client/src/pages/factory/productioncomparison/utils";
import type { RowsExportColumn } from "../../client/src/components/export/RowsExportMenu";

const zmw = { currencyCode: "ZMW", amount: (value: string | number | null | undefined) => Number(value ?? 0) * 25 };

function cells<Row>(columns: readonly RowsExportColumn<Row>[], row: Row) {
  return Object.fromEntries(columns.map((column) => [column.header, column.value(row)]));
}

describe("Daybook export in a viewing currency", () => {
  const voucher = {
    id: 1,
    voucherNumber: "V-1",
    voucherType: "Journal",
    voucherDate: "2026-12-01",
    description: "",
    totalAmount: "10",
    optional: true,
    createdAt: "2026-12-01",
    entries: [{ accountName: "Cash", debit: "10", credit: "0", currency: "USD", nativeDebit: "10", nativeCredit: "0" }],
  } as unknown as Voucher;
  const options = { operationalFiltered: true, formatDisplayDate: (value: string | Date) => String(value) };

  beforeEach(() => exportRows.mockReset().mockResolvedValue(undefined));

  it("projects the summary total and labels the currency", async () => {
    await exportDaybookSummary([voucher], { ...options, projection: zmw });
    const spec = exportRows.mock.calls[0][0];
    expect(spec.rows[0]).toMatchObject({ "Total Amount": 250, Optional: "Yes", Description: "" });
    expect(spec.sheetName).toBe("Operational Filtered");
    expect(spec.columnFormats["Total Amount"].numberFormatOptions.currencyCode).toBe("ZMW");
  });

  it("adds labelled display columns beside the historical USD cells", async () => {
    const rows = await exportDaybookDetail([voucher], { ...options, projection: zmw });
    const spec = exportRows.mock.calls[0][0];
    expect(spec.sheetName).toBe("Operational Detail Filtered");
    expect(spec.columnTypes["Display Debit"]).toBe("money");
    expect(spec.columnFormats["Display Credit"].numberFormatOptions.currencyCode).toBe("ZMW");
    for (const row of rows as Array<Record<string, unknown>>) expect(row["Display Currency"]).toBe("ZMW");
  });

  it("derives display amounts from the historical base, then from USD native amounts", async () => {
    const detail = [
      { Currency: "ZMW", "Historical Base Debit": "4", "Historical Base Credit": "", "Native Credit": "99" },
      { Currency: "USD", "Historical Base Debit": null, "Native Debit": 3, "Historical Base Credit": "" },
      { Currency: "EUR", "Native Debit": "8" },
    ];
    vi.resetModules();
    vi.doMock("@/lib/daybook-export", () => ({ buildDetailedDaybookRows: () => detail.map((row) => ({ ...row })) }));
    const fresh = await import("../../client/src/pages/daybook/exportDaybook");
    const rows = (await fresh.exportDaybookDetail([voucher], { ...options, projection: zmw })) as Array<
      Record<string, unknown>
    >;
    expect(rows.map((row) => [row["Display Debit"], row["Display Credit"]])).toEqual([
      [100, null],
      [75, null],
      [null, null],
    ]);
    vi.doUnmock("@/lib/daybook-export");
  });

  it("keeps the USD workbook unchanged when no other currency is selected", async () => {
    const rows = await exportDaybookDetail([voucher], { operationalFiltered: false, formatDisplayDate: String });
    const spec = exportRows.mock.calls[0][0];
    expect(spec.sheetName).toBe("Daybook Detail");
    expect(spec.columnTypes?.["Display Debit"]).toBeUndefined();
    for (const row of rows as Array<Record<string, unknown>>) expect(row).not.toHaveProperty("Display Currency");
  });
});

describe("Production overview export", () => {
  const data = {
    production: {
      byProduct: [
        {
          categoryName: "Cream",
          articleCode: "HMD10",
          productName: "A",
          qty: 2,
          totalWeightKg: 90,
          pricePerBale: 50,
          totalValue: 100,
        },
      ],
    },
    wipersGarbage: {
      products: [{ articleCode: "HMD16", productName: "W", qty: 1, totalWeightKg: 40, pricePerBale: 5, totalValue: 5 }],
    },
    rawMaterial: {
      batches: [
        {
          batchCode: "B1",
          name: "",
          batchDate: null,
          createdAt: "2026-12-02T10:00:00Z",
          totalWeightKg: "100",
          costPerKg: "1.5",
          totalCost: "150",
        },
        { batchCode: "B2", name: "Mix", batchDate: "2026-12-03", totalWeightKg: "10", costPerKg: null, totalCost: "0" },
        {
          batchCode: "B3",
          name: null,
          batchDate: null,
          createdAt: null,
          totalWeightKg: "1",
          costPerKg: "2",
          totalCost: "2",
        },
      ],
    },
  } as unknown as ReportData;

  it("lists products with wipers & garbage and shows USD costs", () => {
    const result = productionOverviewExport(data, false, "selling");
    expect(result.products.map((p) => p.categoryName)).toEqual(["Cream", "Wipers & Garbage"]);
    expect(cells(result.productColumns, result.products[0])).toMatchObject({
      Category: "Cream",
      "Selling / Bale": 50,
      Value: 100,
      "Weight (kg)": 90,
    });
    expect(result.batches.map((b) => cells(result.batchColumns, b))).toEqual([
      {
        "Batch Code": "B1",
        Name: "—",
        Date: "2026-12-02",
        "Weight (kg)": 100,
        "Cost / kg": "1.5000",
        "Total Cost": 150,
      },
      {
        "Batch Code": "B2",
        Name: "Mix",
        Date: "2026-12-03",
        "Weight (kg)": 10,
        "Cost / kg": "0.0000",
        "Total Cost": 0,
      },
      { "Batch Code": "B3", Name: "—", Date: "—", "Weight (kg)": 1, "Cost / kg": "2.0000", "Total Cost": 2 },
    ]);
  });

  it("projects money columns into the viewing currency and hides costs on request", () => {
    const projected = productionOverviewExport(data, false, "cost", zmw);
    expect(projected.productColumns.map((c) => c.header)).toContain("Cost / Bale");
    expect(projected.productColumns.find((c) => c.header === "Value")?.value(projected.products[0])).toBe(2500);

    const hidden = productionOverviewExport(undefined, true, "cost", zmw);
    expect(hidden.products).toEqual([]);
    expect(hidden.batches).toEqual([]);
    expect(hidden.productColumns.map((c) => c.header)).not.toContain("Value");
    expect(hidden.batchColumns.map((c) => c.header)).not.toContain("Total Cost");
  });
});

describe("Retail dashboard export sheets", () => {
  const row = { name: "Tee", quantity: 3, revenue: 12, profit: 4 } as DashboardRow;

  it("projects revenue and profit when a viewing currency is selected", () => {
    const sheet = rankingSheet("Top", [row], productLabel, true, zmw);
    expect(cells(sheet.columns, row)).toEqual({ Name: "Tee", Qty: 3, Revenue: 300, Profit: 100 });
    expect(sheet.columns.find((c) => c.header === "Profit")?.numberFormatOptions?.currencyCode).toBe("ZMW");
  });

  it("keeps USD amounts without a projection", () => {
    const sheet = rankingSheet("Top", [row], brandLabel, true);
    expect(cells(sheet.columns, row)).toEqual({ Name: "Tee", Qty: 3, Revenue: 12, Profit: 4 });
    expect(rankingSheet("Top", [row], sizeLabel).columns.map((c) => c.header)).toEqual(["Name", "Qty", "Revenue"]);
  });

  it("labels rows by their fallbacks", () => {
    expect(locationLabel({ location_name: "Shop" } as DashboardRow)).toBe("Shop");
    expect(locationLabel({} as DashboardRow)).toBe("—");
    expect(brandLabel({ brand: "B" } as DashboardRow)).toBe("B");
    expect(sizeLabel({ size: "M" } as DashboardRow)).toBe("M");
  });

  it("builds the stock sheets for each mode", () => {
    const stock = {
      product_name: "Tee",
      barcode: "123",
      quantity: 1,
      threshold: 2,
      last_sale_at: null,
    } as DashboardRow;
    expect(stockSheet("Low", [stock], "low").columns.map((c) => c.header)).toContain("Low at");
    expect(cells(stockSheet("Slow", [stock], "slow").columns, stock)).toMatchObject({
      Code: "123",
      "Last sale": "Never",
    });
    expect(stockSheet("Out", [stock], "out").columns.map((c) => c.header)).not.toContain("Location");
  });
});

describe("Retail dashboard requests", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("surfaces the server message, or the status when there is none", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ message: "No access" }) })
        .mockResolvedValueOnce({ ok: false, status: 500, json: async () => Promise.reject(new Error("bad json")) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: 1 }) })
    );
    await expect(getJson("/a")).rejects.toThrow("No access");
    await expect(getJson("/b")).rejects.toThrow("Request failed (500)");
    await expect(getJson("/c")).resolves.toEqual({ ok: 1 });
  });
});

describe("Production comparison helpers", () => {
  afterEach(() => vi.useRealTimers());

  it("computes the preset date ranges", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 12));
    expect(todayStr()).toBe(new Date(2026, 5, 15, 12).toISOString().slice(0, 10));
    expect(yesterdayStr()).toBe(new Date(2026, 5, 14, 12).toISOString().slice(0, 10));
    expect(thisMonthRange()[0]).toBe("2026-06-01");
    expect(thisMonthRange()[1]).toBe(new Date(2026, 6, 0).toISOString().slice(0, 10));
    expect(lastMonthRange()).toEqual([
      new Date(2026, 4, 1).toISOString().slice(0, 10),
      new Date(2026, 5, 0).toISOString().slice(0, 10),
    ]);
    expect(thisYearRange()).toEqual(["2026-01-01", "2026-12-31"]);
    expect(lastYearRange()).toEqual(["2025-01-01", "2025-12-31"]);
  });

  it("formats ranges, weights, counts and money", () => {
    expect(fmtDateRange("2026-01-01", "2026-01-01")).toBe("2026-01-01");
    expect(fmtDateRange("2026-01-01", "2026-01-31")).toBe("2026-01-01 → 2026-01-31");
    expect(fmtKg(12)).toBe("12");
    expect(fmtKg(12.25)).toMatch(/^12\.[23]$/);
    expect(fmtNum(1234)).toBe("1,234");
    expect(fmtMoney(-5)).toBe("-$5.00");
    expect(fmtMoney(5)).toBe("+$5.00");
    expect(fmtUsd(1234.5)).toBe("$1,234.50");
  });

  it("prices per kg and guards CSV cells", () => {
    expect(costPerKgUsd(10, 0)).toBe("—");
    expect(costPerKgUsd(10, 4)).toContain("2.5000");
    expect(escapeSupplierCsvCell("=SUM(A1)")).toBe(`"'=SUM(A1)"`);
    expect(escapeSupplierCsvCell("-12.5")).toBe(`"-12.5"`);
    expect(escapeSupplierCsvCell("-x")).toBe(`"'-x"`);
    expect(escapeSupplierCsvCell('say "hi"')).toBe(`"say ""hi"""`);
  });
});

describe("Shipping container helpers", () => {
  it("formats dates and status labels", async () => {
    const { fmtDate, statusLabel, shippingStatusKind } =
      await import("../../client/src/pages/factory/factoryshippingcontainers/utils");
    expect(fmtDate("2026-12-03T10:00:00Z")).toBe("03/12/26");
    expect(fmtDate("")).toBe("—");
    expect(fmtDate("2026/12/03")).toBe("—");
    expect(statusLabel("PENDING_VERIFICATION")).toBe("Verified");
    expect(statusLabel("IN_TRANSIT")).toBe("in transit");
    expect(shippingStatusKind("PENDING_VERIFICATION")).toBe("VERIFIED");
    expect(shippingStatusKind("LOADING")).toBe("LOADING");
  });
});
