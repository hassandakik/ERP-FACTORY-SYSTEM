/**
 * The Retail sale-history export downloads the complete server CSV for the
 * filters the cashier submitted (plus the selected customer), never unsent
 * form edits or the capped on-screen results. The server side of the export
 * is exercised in tests/retail-sale-search-export-parity.test.ts.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useToast } from "@/hooks/use-toast";
import type { RetailCustomerSummary } from "@/pages/pos/retailTypes";
import { useRetailSalesHistoryExport, type RetailSalesExportFilters } from "@/pages/retail/useRetailSalesHistoryExport";

const mocks = vi.hoisted(() => ({ downloadFromUrl: vi.fn(async () => undefined) }));
vi.mock("@/lib/exportFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exportFile")>()),
  downloadFromUrl: mocks.downloadFromUrl,
}));

const submitted: RetailSalesExportFilters = {
  receipt: "R-000123",
  search: "  ",
  barcode: "0123456789",
  dateFrom: "2026-11-01",
  dateTo: "2026-11-23",
  locationId: "",
};
const customer = { id: 9 } as RetailCustomerSummary;

async function exportWith(filters: RetailSalesExportFilters | null, selected: RetailCustomerSummary | null) {
  const { result } = renderHook(() => useRetailSalesHistoryExport(filters, selected));
  await act(() => result.current.exportFilteredSales());
  return mocks.downloadFromUrl.mock.calls as unknown as Array<[string, { fileName: string }]>;
}

const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

describe("Retail sale-history export", () => {
  beforeEach(() => mocks.downloadFromUrl.mockClear());

  it("downloads the server CSV for the submitted, non-blank filters and the selected customer", async () => {
    const calls = await exportWith(submitted, customer);
    expect(calls).toHaveLength(1);
    const [url, options] = calls[0];
    const parsed = new URL(url, "http://local");
    expect(parsed.pathname).toBe("/api/pos/retail/sales/export.csv");
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      receipt: "R-000123",
      barcode: "0123456789",
      dateFrom: "2026-11-01",
      dateTo: "2026-11-23",
      customerId: "9",
      // The export is bucketed by the browser's time zone, like the on-screen history.
      timeZone: browserTimeZone,
    });
    expect(options.fileName).toMatch(/^retail-sales-history.*\.csv$/);
  });

  it("exports a customer's whole history when no search was submitted, and nothing without either", async () => {
    const calls = await exportWith(null, customer);
    expect(calls.map(([url]) => url)).toEqual([
      `/api/pos/retail/sales/export.csv?${new URLSearchParams({ customerId: "9", timeZone: browserTimeZone })}`,
    ]);

    mocks.downloadFromUrl.mockClear();
    expect(await exportWith(null, null)).toHaveLength(0);
  });

  it("carries the column filters, and exports submitted filters without a customer", async () => {
    const { result } = renderHook(() => useRetailSalesHistoryExport(submitted, null, "receipt:R-0001"));
    await act(() => result.current.exportFilteredSales());
    const [[url]] = mocks.downloadFromUrl.mock.calls as unknown as Array<[string]>;
    const params = new URL(url, "http://local").searchParams;
    expect(params.get("headerFilters")).toBe("receipt:R-0001");
    expect(params.has("customerId")).toBe(false);
    expect(result.current.exporting).toBe(false);
  });

  it("reports a failed download with its reason, or a plain message when there is none", async () => {
    const { result } = renderHook(() => ({
      exporter: useRetailSalesHistoryExport(null, customer),
      toasts: useToast().toasts,
    }));
    mocks.downloadFromUrl.mockRejectedValueOnce(new Error("Export refused"));
    await act(() => result.current.exporter.exportFilteredSales());
    expect(result.current.toasts[0]).toMatchObject({ description: "Export refused", variant: "destructive" });

    mocks.downloadFromUrl.mockRejectedValueOnce("offline");
    await act(() => result.current.exporter.exportFilteredSales());
    expect(result.current.toasts[0]).toMatchObject({
      description: "Could not export sales history",
      variant: "destructive",
    });
    expect(result.current.exporter.exporting).toBe(false);
  });
});
