import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RefSacSaleRow, RefSacStockReport } from "@shared/factoryRefSacReportMath";
import { setInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { useSaveAction } from "@/hooks/use-save-action";
import { Tabs } from "@/components/ui/tabs";
import { RefSacSalesReportTable } from "@/pages/factory/stock-query-workspace/RefSacReportTables";
import { AdvancesTabTabsContentSection } from "@/pages/payroll/AdvancesTabTabsContentSection";
import { SackOffloadSelection } from "@/pages/retail/RetailSackOffloadQuantities";

const queryClient = new QueryClient();
const Queries = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

const names = (count: number) =>
  Array.from({ length: count }, (_, index) => `Item-${String(index + 1).padStart(3, "0")}`);
/** First name, last name and number of the names on screen. */
function shown() {
  const found = [...new Set(document.body.textContent?.match(/Item-\d{3}/g) ?? [])];
  return [found[0], found[found.length - 1], found.length];
}
const press = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

function Offload({ count }: { count: number }) {
  const variants = names(count).map((name, index) => ({
    variantId: index + 1,
    rowNumber: index + 1,
    barcode: `B${index}`,
    name,
    category: "",
    color: "",
    size: "",
    quantity: 1,
    value: "1.00",
  }));
  const sack = {
    sackId: 1,
    sackReference: "S1",
    version: 1,
    sourceLocationId: 1,
    destinationLocationId: null,
    originalQuantity: count,
    originalValue: "1.00",
    remainingQuantity: count,
    remainingValue: "1.00",
    priorQuantity: 0,
    priorValue: "0.00",
    variants,
  };
  return (
    <SackOffloadSelection
      sack={sack}
      choice={{ mode: "partial", quantities: {} }}
      setChoice={vi.fn()}
      disabled={false}
      locationName={() => "Main"}
    />
  );
}

function Deductions({ count }: { count: number }) {
  const deleteWorkerDeductionMutation = useSaveAction({
    mutationFn: async (_target: { workerId: number; deductionId: number }) => new Response(),
    errorTitle: "Failed",
  });
  return (
    <Tabs value="worker-deductions">
      <AdvancesTabTabsContentSection
        deductionsLoading={false}
        deleteWorkerDeductionMutation={deleteWorkerDeductionMutation}
        formatAmount={String}
        formatDisplayDate={String}
        recordChanges={{ allowed: false, isCreateOnly: false, reason: null, canCreate: () => false }}
        setAddWorkerDeductionDialogOpen={() => undefined}
        workerDeductions={names(count).map((workerName, id) => ({ id, workerId: id, workerName, amount: "1" }))}
      />
    </Tabs>
  );
}

const NO_STOCK: RefSacStockReport["totals"] = {
  masterCount: 0,
  openMasterCount: 0,
  originalKg: "0",
  remainingKg: "0",
  availableCount: 0,
  availableKg: "0",
  soldCount: 0,
  soldKg: "0",
  voidedCount: 0,
  physicalKg: "0",
  availableSellingUsd: null,
  nonUsdAvailableCount: 0,
};

function salesReport(count: number, priceVisible: boolean): RefSacStockReport {
  const sales = names(count).map((saleNumber, index): RefSacSaleRow => ({
    saleId: index + 1,
    saleNumber,
    date: "2026-12-27",
    locationName: "Main",
    customerName: "Customer",
    paymentType: "Cash",
    status: "COMPLETED",
    sackCount: 1,
    kg: "1.000",
    refSacRevenueUsd: null,
    wholeSaleUsd: null,
    wholeLineTotalUsd: null,
    daybookUsd: null,
    voucherRevenueUsd: null,
    receiptNumber: null,
    reconciliation: "matched",
  }));
  return {
    companyId: 1,
    locationId: null,
    priceVisible,
    stock: [],
    totals: NO_STOCK,
    sales,
    salesSummary: null,
    salesExcludedByContainer: false,
  };
}

describe("lists that show more as the reader goes down", () => {
  beforeEach(() => setInterfaceLanguage("en"));

  it("adds a sack's items 50 at a time and starts again on a search", () => {
    const { rerender } = render(<Offload count={120} />);
    expect(shown()).toEqual(["Item-001", "Item-050", 50]);
    press(/load more/i);
    expect(shown()).toEqual(["Item-001", "Item-100", 100]);
    press(/load more/i);
    expect(shown()).toEqual(["Item-001", "Item-120", 120]);
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    rerender(<Offload count={60} />);
    expect(shown()).toEqual(["Item-001", "Item-060", 60]);
    fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: "item-0" } });
    expect(shown()).toEqual(["Item-001", "Item-050", 50]);
  });

  it("adds worker deductions 100 at a time", () => {
    const { rerender } = render(<Deductions count={150} />, { wrapper: Queries });
    expect(shown()).toEqual(["Item-001", "Item-100", 100]);
    press(/load more/i);
    expect(shown()).toEqual(["Item-001", "Item-150", 150]);
    rerender(<Deductions count={40} />);
    expect(shown()).toEqual(["Item-001", "Item-040", 40]);
  });

  it("adds Ref-Sac sales 50 at a time", () => {
    render(<RefSacSalesReportTable report={salesReport(70, false)} />, { wrapper: Queries });
    expect(shown()).toEqual(["Item-001", "Item-050", 50]);
    const bar = within(screen.getByTestId("pagination-bar"));
    fireEvent.click(bar.getByRole("button", { name: /load more/i }));
    expect(shown()).toEqual(["Item-001", "Item-070", 70]);
  });

  it("starts again at the first step when the filters change, and again when they change back", () => {
    const { result, rerender } = renderHook(({ filters }) => useClientTablePagination(300, 100, filters), {
      initialProps: { filters: "a" },
    });
    act(() => result.current.setPage((page) => page + 2));
    expect(result.current.page).toBe(3);
    expect(result.current.paginate(names(300))).toHaveLength(300);
    rerender({ filters: "b" });
    expect(result.current.page).toBe(1);
    rerender({ filters: "a" });
    expect(result.current.page).toBe(1);
  });
});
