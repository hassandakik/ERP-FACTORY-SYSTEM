import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { AppModeProvider } from "@/contexts/AppModeContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { readFromBuffer } from "@/lib/excelHelper";
import Containers from "@/pages/containers-page/Containers";
import { useStockOTWContentState } from "@/pages/stockotw/useStockOTWContentState";
import { installFakeApi, respond, type FakeHandler } from "./fakeApi";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";

const { downloadBlob, company } = vi.hoisted(() => ({
  downloadBlob: vi.fn<(file: Blob, name: string) => void>(),
  company: { selectedCompany: { id: 1, name: "Test Co", role: "View Only", companyType: "erp" } },
}));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob }));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => company, useOptionalCompany: () => company }));

const container = {
  id: 11,
  containerNumber: "Shipment ERP",
  status: "OTW",
  supplierId: 9,
  importDate: "2026-11-13",
  itemsTotal: "743.25",
  chargesTotal: "0",
  grandTotal: "743.25",
};
const nativeContainer = {
  id: 21,
  containerNumber: "Shipment SP",
  invoiceNumber: "IN-55",
  supplierName: "Supplier",
  invoiceDate: "2026-11-14",
  status: "open",
  invoiceTotalUsd: "853.25",
  totalQty: "7",
  discountPct: "0",
  freightEstimateUsd: "25.75",
  lines: [{ articleCode: "NATIVE", description: "Native item", qty: "7", unitRateUsd: "90.75" }],
};

function api(policy: string[] | FakeHandler) {
  return installFakeApi()
    .get("/api/auth/me", { role: "Admin", currentRole: "View Only" })
    .get(
      "/api/my-erp-pages",
      Array.isArray(policy)
        ? { fullAccess: false, pageKeys: ["containers", "stock_otw"], hiddenErpCostFields: policy }
        : policy
    )
    .get("/api/containers/active", [container, { ...container, id: 12, containerNumber: "Excluded ERP" }])
    .get("/api/suppliers", [{ id: 9, legalName: "Supplier" }])
    .get("/api/sp/containers", [
      nativeContainer,
      { ...nativeContainer, id: 22, containerNumber: "Skipped SP", invoiceNumber: "OUT-99" },
    ])
    .get("/api/containers/11", {
      pos: [{ items: [{ itemName: "ERP item", quantity: "5", rate: "53.2", lineTotal: "266" }] }],
    })
    .get("/api/containers", [container])
    .get("/api/containers/otw-items", {
      c: [["Shipment ERP", "Supplier"]],
      i: [
        { n: "Selected cotton", g: "A", c: "Fibre", r: [[0, 5, 266]] },
        { n: "Other wool", g: "B", c: "Fibre", r: [[0, 7, 553]] },
      ],
    })
    .get("/api/excel-export/appearance", { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "Test Co" });
}

async function workbookValues(index = 0) {
  await waitFor(() => expect(downloadBlob.mock.calls[index]).toBeDefined());
  const [file] = downloadBlob.mock.calls[index];
  const workbook = await readFromBuffer(await file.arrayBuffer());
  return workbook.worksheets.flatMap((sheet) => {
    const values: unknown[] = [];
    sheet.eachRow((row) => row.eachCell((cell) => values.push(cell.value)));
    return values;
  });
}

function testQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: Infinity,
        retry: false,
        queryFn: async ({ queryKey }) => {
          const response = await fetch(String(queryKey[0]));
          if (!response.ok) throw new Error(`GET ${queryKey[0]} failed with ${response.status}`);
          return response.json();
        },
      },
    },
  });
}

function mountContainers() {
  const queryClient = testQueryClient();
  const page = () => (
    <QueryClientProvider client={queryClient}>
      <ApplicationLanguageProvider>
        <AppModeProvider mode="erp">
          <CurrencyProvider>
            <DateFormatProvider>
              <Containers />
            </DateFormatProvider>
          </CurrencyProvider>
        </AppModeProvider>
      </ApplicationLanguageProvider>
    </QueryClientProvider>
  );
  return { ...render(page()), queryClient, page };
}

async function chooseExport(label: string) {
  fireEvent.keyDown(screen.getByRole("button", { name: "Export" }), { key: "Enter" });
  await userEvent.click(await screen.findByRole("menuitem", { name: label }));
}

beforeEach(() => {
  downloadBlob.mockClear();
  company.selectedCompany = { id: 1, name: "Test Co", role: "View Only", companyType: "erp" };
  window.history.replaceState({}, "", "/");
});

for (const policy of ["hide_export_cost_price", "container_costs", "allowed", "pending", "failed"]) {
  it(`applies ${policy} access to the filtered Containers workbook`, async () => {
    const fixture = api(
      policy === "pending"
        ? () => new Promise<never>(() => {})
        : policy === "failed"
          ? respond(503)
          : policy === "allowed"
            ? []
            : [policy]
    );
    const { queryClient } = mountContainers();
    await screen.findByText("Shipment ERP");
    await waitFor(() => expect(fixture.callsTo("GET", "/api/my-erp-pages")).toHaveLength(1));
    if (policy !== "pending")
      await waitFor(() =>
        expect(queryClient.getQueryState(["/api/my-erp-pages", 1])?.status).toBe(
          policy === "failed" ? "error" : "success"
        )
      );
    await userEvent.type(screen.getByRole("searchbox"), "Shipment");
    await waitFor(() => expect(screen.queryByText("Excluded ERP")).not.toBeInTheDocument());
    await chooseExport("Export Excel (Filtered)");
    const values = await workbookValues();
    expect(values).toEqual(expect.arrayContaining(["Shipment ERP", "Supplier", "Import Date", "11/13/2026"]));
    expect(values).not.toContain("Excluded ERP");
    if (policy === "allowed") expect(values).toEqual(expect.arrayContaining(["Amount", 743.25]));
    if (policy !== "allowed") {
      expect(values).not.toContain("Amount");
      expect(values).not.toContain(743.25);
    }
  });
}

it("applies complete-list container headers to cards and the filtered workbook while preserving summary scope", async () => {
  api([]).get("/api/containers/active", [
    container,
    {
      ...container,
      id: 12,
      containerNumber: "Excluded ERP",
      status: "OFFLOADED",
      offloadDate: "2026-11-20",
    },
  ]);
  mountContainers();
  await screen.findByText("Shipment ERP");
  expect(screen.getByTestId("erp-containers-mobile-container")).toBeInTheDocument();
  await userEvent.click(screen.getByTestId("button-status-all"));

  await userEvent.click(screen.getByTestId("erp-containers-desktop-container"));
  const filter = await screen.findByRole("dialog", { name: "Container column filter" });
  await userEvent.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await userEvent.click(within(filter).getByRole("checkbox", { name: "Shipment ERP" }));
  await userEvent.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

  expect(screen.getByText(/Showing 1 of 2 toolbar-matched containers/)).toBeInTheDocument();
  expect(screen.getByTestId("text-total-containers")).toHaveTextContent("2");
  expect(screen.queryByText("Excluded ERP")).toBeNull();

  await chooseExport("Export Excel (Filtered)");
  const values = await workbookValues();
  expect(values).toContain("Shipment ERP");
  expect(values).not.toContain("Excluded ERP");

  await userEvent.click(screen.getByRole("button", { name: "Clear column filters" }));
  await userEvent.click(screen.getByTestId("button-status-offloaded"));
  await userEvent.click(screen.getByTestId("erp-containers-desktop-offloadDate"));
  const dates = await screen.findByRole("dialog", { name: "Offloaded Date column filter" });
  const offloadedDate = await within(dates).findByRole("checkbox", { name: "2026-11-20" });
  await userEvent.click(within(dates).getByRole("button", { name: "Deselect all" }));
  await userEvent.click(offloadedDate);
  await userEvent.click(within(dates).getByRole("button", { name: "Apply", exact: true }));
  expect(screen.getByText("Excluded ERP")).toBeInTheDocument();
});

it("does not use the previous company's access or rows during a switch", async () => {
  api([])
    .get("/api/my-erp-pages", () =>
      company.selectedCompany.id === 1
        ? { fullAccess: true, pageKeys: [], hiddenErpCostFields: [] }
        : new Promise<never>(() => {})
    )
    .get("/api/containers/active", () =>
      company.selectedCompany.id === 1
        ? [container]
        : [{ ...container, id: 31, containerNumber: "Second company", grandTotal: "653.55" }]
    );
  const { queryClient, rerender, page } = mountContainers();
  await screen.findByText("Shipment ERP");
  await waitFor(() => expect(queryClient.getQueryState(["/api/my-erp-pages", 1])?.status).toBe("success"));
  await chooseExport("Export Excel (Filtered)");
  expect(await workbookValues()).toContain(743.25);

  company.selectedCompany = { ...company.selectedCompany, id: 2 };
  rerender(page());
  await screen.findByText("Second company");
  await chooseExport("Export Excel (Filtered)");
  const values = await workbookValues(1);
  expect(values).toContain("Second company");
  for (const value of ["Shipment ERP", "Amount", 743.25, 653.55]) expect(values).not.toContain(value);
});

describe("Supplier Partner exports", () => {
  it.each(["hide_export_cost_price", "container_costs", "allowed"])(
    "applies %s access to summary and detail workbooks",
    async (policy) => {
      company.selectedCompany.companyType = "supplier_partner";
      api(policy === "allowed" ? [] : [policy]);
      const { queryClient } = mountContainers();
      await screen.findByTestId("sp-container-summary");
      await waitFor(() => expect(queryClient.getQueryState(["/api/my-erp-pages", 1])?.status).toBe("success"));
      await userEvent.type(screen.getByRole("searchbox"), "Shipment");
      await chooseExport("Export Excel");
      const summary = await workbookValues();
      await chooseExport("Export Excel (Full)");
      const detailed = await workbookValues(1);

      expect(summary).toEqual(
        expect.arrayContaining(["Shipment ERP", "IN-55", "Import / Invoice Date", "11/13/2026", "11/14/2026"])
      );
      expect(summary).not.toContain("OUT-99");
      expect(detailed).toEqual(expect.arrayContaining(["Native item", "ERP item", "Quantity", 7, 5]));
      if (policy === "allowed") {
        expect(summary).toEqual(expect.arrayContaining(["Total (USD)", 743.25, 853.25]));
        expect(detailed).toEqual(
          expect.arrayContaining([
            "Rate (USD)",
            "Recorded Invoice Total",
            "Freight — container invoice",
            25.75,
            90.75,
            53.2,
            266,
          ])
        );
      } else {
        for (const value of ["Total (USD)", 743.25, 853.25]) expect(summary).not.toContain(value);
        for (const value of [
          "Total (USD)",
          "Rate (USD)",
          "Recorded Invoice Total",
          "Freight — container invoice",
          25.75,
          90.75,
          53.2,
          266,
          853.25,
        ]) {
          expect(detailed).not.toContain(value);
        }
      }
    }
  );
});

describe("Stock OTW exports", () => {
  it.each(["hide_export_cost_price", "stock_rates", "container_costs", "allowed"])(
    "applies %s access to grouped values, detail rates, and merged totals",
    async (policy) => {
      api(policy === "allowed" ? [] : [policy]);
      const client = testQueryClient();
      const { result } = renderHook(() => useStockOTWContentState({ showCombined: false, onToggleCombined: vi.fn() }), {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>
            <CurrencyProvider>{children}</CurrencyProvider>
          </QueryClientProvider>
        ),
      });
      await waitFor(() => expect(result.current.filteredItems).toHaveLength(2));
      await waitFor(() => expect(client.isFetching({ queryKey: ["/api/my-erp-pages"] })).toBe(0));
      act(() => result.current.setSearchTerm("Selected"));
      await act(async () => result.current.exportToExcel());
      const values = await workbookValues();
      expect(values).toEqual(expect.arrayContaining(["Quantity", 5, "Selected cotton", "Shipment ERP"]));
      expect(values.join(" ")).toContain('Active filters: Search: "Selected"');
      expect(values).not.toContain("Other wool");
      if (policy === "allowed") {
        expect(values).toEqual(expect.arrayContaining(["Rate", "Total Cost", 53.2, 266]));
        expect(values.join(" ")).toContain("Total value:");
      } else {
        for (const value of ["Rate", "Total Cost", 53.2, 266]) expect(values).not.toContain(value);
        expect(values.join(" ")).not.toContain("Total value:");
      }
    }
  );
});

describe("Container and stock-on-the-way column rules", () => {
  it("narrows the Supplier Partner list and both exports without changing the summary", async () => {
    company.selectedCompany.companyType = "supplier_partner";
    const fixture = api([]);
    const { queryClient } = mountContainers();
    await screen.findByTestId("sp-container-summary");
    await waitFor(() => expect(fixture.callsTo("GET", "/api/my-erp-pages")).toHaveLength(1));
    await waitFor(() => expect(queryClient.getQueryState(["/api/my-erp-pages", 1])?.status).toBe("success"));
    expect(screen.queryByRole("button", { name: /Total \(USD\)/ })).toBeNull();

    await userEvent.click(screen.getByTestId("sp-containers-desktop-container"));
    const filter = await screen.findByRole("dialog", { name: "Container column filter" });
    await userEvent.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await userEvent.click(within(filter).getByRole("checkbox", { name: "Shipment SP" }));
    await userEvent.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

    expect(screen.getByTestId("row-sp-container-21")).toBeInTheDocument();
    expect(screen.queryByTestId("row-sp-container-22")).toBeNull();
    expect(screen.queryByTestId("row-sp-container-11")).toBeNull();
    expect(screen.getByTestId("sp-container-summary")).toHaveTextContent(/^4Containers4OTW/);

    await chooseExport("Export Excel");
    const summary = await workbookValues();
    expect(summary).toContain("IN-55");
    for (const value of ["Shipment ERP", "OUT-99"]) expect(summary).not.toContain(value);
    await chooseExport("Export Excel (Full)");
    const detailed = await workbookValues(1);
    expect(detailed).toContain("Native item");
    expect(detailed).not.toContain("ERP item");
  });

  it("applies Stock OTW rules after the toolbar to the footer and the workbook", async () => {
    api([]);
    const client = testQueryClient();
    const { result } = renderHook(() => useStockOTWContentState({ showCombined: false, onToggleCombined: vi.fn() }), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <CurrencyProvider>{children}</CurrencyProvider>
        </QueryClientProvider>
      ),
    });
    await waitFor(() => expect(result.current.filteredItems).toHaveLength(2));
    await waitFor(() => expect(client.isFetching({ queryKey: ["/api/my-erp-pages"] })).toBe(0));
    render(
      <QueryClientProvider client={client}>
        <ApplicationLanguageProvider>{result.current.columnRules.controls}</ApplicationLanguageProvider>
      </QueryClientProvider>
    );
    await userEvent.click(screen.getByTestId("stock-otw-desktop-grade"));
    const filter = await screen.findByRole("dialog", { name: "Grade column filter" });
    await userEvent.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await userEvent.click(within(filter).getByRole("checkbox", { name: "B" }));
    await userEvent.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

    await waitFor(() => expect(result.current.filteredItems.map((item) => item.stockItemName)).toEqual(["Other wool"]));
    expect(result.current.totalQuantity).toBe(7);
    expect(result.current.displayTotal).toBe(553);
    expect(result.current.groupedItems).toHaveLength(2);
    await act(async () => result.current.exportToExcel());
    const values = await workbookValues();
    expect(values).toContain("Other wool");
    expect(values).not.toContain("Selected cotton");
  });
});
