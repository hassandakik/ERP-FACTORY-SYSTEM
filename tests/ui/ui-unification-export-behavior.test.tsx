import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RefSacStockReport } from "@shared/factoryRefSacReports";
import { FactoryRefSacReportPanel } from "@/pages/factory/stock-query-workspace/FactoryRefSacReportPanel";
import type { StockOtwWirePayload } from "@/lib/stockOtwWirePayload";
import { useContainerImportExport } from "@/pages/containers/useContainerImportExport";
import { useStockOTWContentState } from "@/pages/stockotw/useStockOTWContentState";
import { ContainerToolbar } from "@/pages/containers/ContainerToolbar";
import { SessionHistoryCard } from "@/pages/factory/factoryinvoiceloadingscan/components/SessionHistoryCard";
import { useFactoryLocationInventoryProformaActions } from "@/pages/factory/factorylocationinventory/useFactoryLocationInventoryProformaActions";
import { NetProfitDetailsPageHeaderSection } from "@/pages/netprofitdetails/NetProfitDetailsPageHeaderSection";

const { downloadBlob, toast } = vi.hoisted(() => ({ downloadBlob: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: 8 } }),
  useOptionalCompany: () => null,
}));

vi.mock("@/contexts/CurrencyContext", () => ({
  useCurrencyContext: () => ({ formatAmount: (value: number) => `$${value.toFixed(2)}` }),
}));

const fetchExport = vi.fn();
const recordChanges = { allowed: false, isCreateOnly: false, reason: null };

function renderSavedProforma() {
  type Props = Parameters<typeof useFactoryLocationInventoryProformaActions>[0];
  return renderHook(() =>
    useFactoryLocationInventoryProformaActions({
      activeInventoryData: [],
      autoSaveTimerRef: { current: null },
      bulkCreateMutation: {} as Props["bulkCreateMutation"],
      canCreateProforma: false,
      editModeInitialized: false,
      editingProformaId: null,
      filteredProducts: [],
      isSilentAutoSaveRef: { current: false },
      proformaAutoSave: false,
      proformaDestination: "Port of Tema",
      proformaMode: false,
      proformaName: "Winter shipment",
      recordChanges,
      replaceLinesMutation: {} as Props["replaceLinesMutation"],
      savedProformaId: 27,
      selectedCustomerId: "5",
      selections: new Map(),
      setFinalizeOpen: vi.fn(),
      setOverloadWarning: vi.fn(),
      setProformaAutoSave: vi.fn(),
      setSavedProformaId: vi.fn(),
      setSelections: vi.fn(),
      setShowSelectedOnly: vi.fn(),
      toast,
    })
  ).result;
}

function pdfResponse() {
  return new Response("%PDF-1.7\n%%EOF\n", { headers: { "Content-Type": "application/pdf" } });
}

async function openExportMenu(button: HTMLElement) {
  fireEvent.keyDown(button, { key: "Enter" });
  return screen.findAllByRole("menuitem");
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchExport);
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  vi.spyOn(window, "print").mockImplementation(() => {});
  vi.spyOn(window, "open").mockImplementation(() => null);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fetchExport.mockReset();
  downloadBlob.mockReset();
  toast.mockReset();
});

describe("saved Factory Location Inventory proforma PDF", () => {
  it("explains that PDF needs a connection without printing, opening a tab or fetching", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const proforma = renderSavedProforma();

    await act(async () => proforma.current.handleExportPdf());

    expect(toast).toHaveBeenCalledExactlyOnceWith({ title: "PDF needs a connection", variant: "destructive" });
    expect(window.print).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
    expect(fetchExport).not.toHaveBeenCalled();
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("downloads the original authenticated PDF bytes with a dated filename", async () => {
    fetchExport.mockResolvedValueOnce(pdfResponse());
    const proforma = renderSavedProforma();

    await act(async () => proforma.current.handleExportPdf());

    expect(fetchExport).toHaveBeenCalledExactlyOnceWith(
      "/api/factory/customer-proformas/27/export/pdf",
      expect.objectContaining({ credentials: "include", method: "GET" })
    );
    expect(downloadBlob).toHaveBeenCalledTimes(1);
    const [file, name] = downloadBlob.mock.calls[0] as [Blob, string];
    expect(name).toMatch(/^proforma-winter-shipment_\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(await file.text()).toBe("%PDF-1.7\n%%EOF\n");
    expect(window.print).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it.each([
    {
      result: "denied",
      response: () => Response.json({ message: "Permission denied" }, { status: 403 }),
      description: "Permission denied",
    },
    {
      result: "empty",
      response: () => new Response(null, { headers: { "Content-Type": "application/pdf" } }),
      description: expect.stringMatching(/empty/i),
    },
    {
      result: "non-PDF",
      response: () => new Response("<html>Sign in</html>", { headers: { "Content-Type": "text/html" } }),
      description: "The server did not return a PDF file. Please try again.",
    },
  ])("shows Export failed for a $result response without downloading", async ({ response, description }) => {
    fetchExport.mockResolvedValueOnce(response());
    const proforma = renderSavedProforma();

    await act(async () => proforma.current.handleExportPdf());

    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: "Export failed",
      description,
      variant: "destructive",
    });
    expect(downloadBlob).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
    expect(window.print).not.toHaveBeenCalled();
  });
});

describe("report export menus", () => {
  it("keeps Net Position Full and Monthly dates while WhatsApp and Refresh are separate", async () => {
    type Props = React.ComponentProps<typeof NetProfitDetailsPageHeaderSection>;
    const downloadExcel = vi.fn().mockResolvedValue(undefined);
    const refetch = vi.fn();
    const mutate = vi.fn();
    render(
      <NetProfitDetailsPageHeaderSection
        downloadExcel={downloadExcel}
        fromDate="2026-08-01"
        toDate="2026-09-30"
        refetch={refetch}
        sendWhatsApp={{ isPending: false, mutate } as Props["sendWhatsApp"]}
      />
    );
    const user = userEvent.setup();
    const exportButton = screen.getByRole("button", { name: "Export" });
    const options = await openExportMenu(exportButton);
    expect(options.map((item) => item.textContent)).toEqual(["Export Excel (Full)", "Export Excel (Monthly)"]);
    await user.click(options[0]);
    expect(downloadExcel).toHaveBeenNthCalledWith(
      1,
      "/api/stats/net-position-excel?fromDate=2026-08-01&toDate=2026-09-30",
      "net-position_2026-08-01_2026-09-30.xlsx"
    );
    const [, monthly] = await openExportMenu(exportButton);
    await user.click(monthly);
    expect(downloadExcel).toHaveBeenNthCalledWith(
      2,
      "/api/reports/net-position-monthly-excel?startDate=2026-08-01&endDate=2026-09-30",
      "net-position-monthly_2026-08-01_2026-09-30.xlsx"
    );
    await user.click(screen.getByRole("button", { name: "Send to WhatsApp" }));
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(mutate).toHaveBeenCalledOnce();
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("offers distinct filtered and full Containers exports", async () => {
    const onExportExcel = vi.fn();
    const onExportAllFull = vi.fn();
    render(<ContainerToolbar onExportExcel={onExportExcel} onExportAllFull={onExportAllFull} />);
    const user = userEvent.setup();
    const exportButton = screen.getByRole("button", { name: "Export" });
    const [filtered] = await openExportMenu(exportButton);
    expect(filtered).toHaveTextContent("Export Excel (Filtered)");
    await user.click(filtered);
    expect(onExportExcel).toHaveBeenCalledOnce();
    expect(onExportAllFull).not.toHaveBeenCalled();
    const [, full] = await openExportMenu(exportButton);
    expect(full).toHaveTextContent("Export All (Full)");
    await user.click(full);
    expect(onExportAllFull).toHaveBeenCalledOnce();
    expect(onExportExcel).toHaveBeenCalledOnce();
  });

  it("requests actual PDFs for both the invoice report and a history row", async () => {
    fetchExport.mockImplementation(async () => pdfResponse());
    render(
      <SessionHistoryCard
        invoiceId={44}
        activeSessionId={12}
        sessions={[
          {
            id: 19,
            status: "COMPLETED",
            truckNo: "TEST-19",
            driverName: null,
            notes: null,
            startedAt: "2026-11-02T12:00:00.000Z",
            completedAt: "2026-11-02T13:00:00.000Z",
            cancelledAt: null,
            createdByName: null,
            totalBales: 3,
          },
        ]}
        onViewSession={vi.fn()}
        onResumeSession={vi.fn()}
      />
    );
    const user = userEvent.setup();
    const [full, session] = screen.getAllByRole("button", { name: /export/i });
    const fullOptions = await openExportMenu(full);
    expect(fullOptions.map((item) => item.textContent)).toEqual([
      "Export Excel (Full Report)",
      "Export PDF (Full Report)",
    ]);
    await user.click(fullOptions[1]);
    const sessionOptions = await openExportMenu(session);
    expect(sessionOptions.map((item) => item.textContent)).toEqual(["Export Excel (Session)", "Export PDF (Session)"]);
    await user.click(sessionOptions[1]);
    const request = expect.objectContaining({ credentials: "include", headers: { Accept: "application/pdf" } });
    expect(fetchExport).toHaveBeenNthCalledWith(1, "/api/factory/invoices/44/loading-report/export/pdf", request);
    expect(fetchExport).toHaveBeenNthCalledWith(2, "/api/factory/invoice-loading-sessions/19/export/pdf", request);
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(2));
    expect(window.open).not.toHaveBeenCalled();
    expect(window.print).not.toHaveBeenCalled();
  });
});

describe("Factory REF SAC Excel", () => {
  it("retains the company, report filters and selling-price restriction when export is denied", async () => {
    const endpoint = "/api/factory/location-inventory/ref-sacs/report";
    const params =
      "expectedCompanyId=8&locationId=2&categoryId=3&customerId=4&from=2026-09-01&to=2026-09-30&search=cotton&container=CN-88&includeSellPrice=0";
    const report: RefSacStockReport = {
      companyId: 8,
      locationId: 2,
      priceVisible: false,
      stock: [],
      totals: {
        masterCount: 0,
        openMasterCount: 0,
        originalKg: "0.000",
        remainingKg: "0.000",
        availableCount: 0,
        availableKg: "0.000",
        soldCount: 0,
        soldKg: "0.000",
        voidedCount: 0,
        physicalKg: "0.000",
        availableSellingUsd: null,
        nonUsdAvailableCount: 0,
      },
      sales: [],
      salesSummary: null,
      salesExcludedByContainer: true,
    };
    fetchExport.mockImplementation(async (url: string) => {
      if (url === `${endpoint}?${params}`) return Response.json(report);
      if (url === `${endpoint}/export/excel?${params}`) {
        return Response.json({ message: "Export permission required" }, { status: 403 });
      }
      throw new Error(`Unexpected request: ${url}`);
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <FactoryRefSacReportPanel
          source="location-inventory"
          locationId="2"
          categoryId="3"
          customerId="4"
          from="2026-09-01"
          to="2026-09-30"
          search=" cotton "
          container="CN-88"
          hideSellingPrice
        />
      </QueryClientProvider>
    );
    const exportButton = screen.getByRole("button", { name: "Export Excel" });
    await waitFor(() => expect(exportButton).toBeEnabled());
    expect(screen.queryByRole("columnheader", { name: "Selling value (USD)" })).not.toBeInTheDocument();
    await userEvent.click(exportButton);
    expect(fetchExport).toHaveBeenCalledWith(
      `${endpoint}/export/excel?${params}`,
      expect.objectContaining({ credentials: "include", method: "GET" })
    );
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: "Export failed",
      variant: "destructive",
      description: "Export permission required",
    });
    expect(downloadBlob).not.toHaveBeenCalled();
  });
});

describe("browser workbook export failures", () => {
  it("explains a refused Excel appearance request during the filtered Containers export", async () => {
    fetchExport.mockResolvedValueOnce(Response.json({ message: "Denied" }, { status: 403 }));
    const { result } = renderHook(() =>
      useContainerImportExport({
        containers: [],
        filteredOtwContainers: [],
        getSupplierName: () => "Supplier",
        formatDisplayDate: (date) => date,
        canExportCosts: true,
      })
    );

    await act(async () => {
      await expect(result.current.exportToExcel()).resolves.toBeUndefined();
    });

    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: "Export failed",
      variant: "destructive",
      description: "Could not load company Excel appearance (403)",
    });
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("explains a local Stock OTW download failure and clears the busy state", async () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: Infinity,
          retry: false,
          queryFn: ({ queryKey }) => {
            throw new Error(`Unexpected Stock OTW query: ${queryKey[0]}`);
          },
        },
      },
    });
    client.setQueryData(["/api/containers?profile=otw-summary", 8], [{ containerNumber: "OTW-1", status: "OTW" }]);
    client.setQueryData<StockOtwWirePayload>(["/api/containers/otw-items?profile=stock-otw-v2", 8], {
      c: [["OTW-1", "Supplier"]],
      i: [{ n: "Cotton", g: null, c: null, r: [[0, 2, 15.25]] }],
    });
    client.setQueryData(["/api/my-erp-pages", 8], { hiddenErpCostFields: [] });
    downloadBlob.mockImplementationOnce(() => {
      throw new Error("Download blocked");
    });
    const { result } = renderHook(() => useStockOTWContentState({ showCombined: false, onToggleCombined: vi.fn() }), {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });

    await act(async () => {
      await expect(result.current.exportToExcel()).resolves.toBeUndefined();
    });

    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: "Export failed",
      variant: "destructive",
      description: "Download blocked",
    });
    expect(result.current.isExporting).toBe(false);
  });
});
