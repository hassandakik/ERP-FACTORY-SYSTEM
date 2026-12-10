/**
 * Sales Report comparison: Item and Group rules run after the toolbar controls.
 * The company cards and the export read the same visible rows; per-company
 * quantity, price and profit columns have no picker.
 */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { ApplicationLanguageProvider } from "@/contexts/ApplicationLanguageContext";
import { useSalesReportComparisonModel } from "@/pages/sales-report-comparison/useSalesReportComparisonState";
import { installFakeApi } from "../fakeApi";

vi.mock("wouter", () => ({ useLocation: () => ["/sales-report/comparison", vi.fn()] }));
vi.mock("@/contexts/CurrencyContext", () => ({ useCurrencyContext: () => ({ formatAmount: (n: number) => `$${n}` }) }));
vi.mock("@/contexts/CompanyContext", () => {
  const company = {
    selectedCompany: { id: 1, code: "A", name: "Alpha" },
    companies: [
      { id: 1, code: "A", name: "Alpha" },
      { id: 2, code: "B", name: "Beta" },
    ],
  };
  return { useCompany: () => company, useOptionalCompany: () => company };
});

const sale = (code: string, name: string, group: string, companyCode: string, totalSales: number) => ({
  stockItemId: 1,
  stockItemCode: code,
  stockItemName: name,
  stockGroupName: group,
  quantity: "2",
  totalSales: String(totalSales),
  costProfit: String(totalSales / 4),
  configuredProfit: 0,
  configuredProfitPercentage: 0,
  costProfitPercentage: 0,
  totalConfiguredCost: 0,
  companyId: companyCode === "A" ? 1 : 2,
  companyCode,
  companyName: companyCode === "A" ? "Alpha" : "Beta",
});

it("filters comparison rows by group", async () => {
  installFakeApi()
    .get("/api/stock-groups", [])
    .get("/api/dashboard/sales-report-comparison", [
      sale("S1", "Shirt", "Tops", "A", 100),
      sale("S1", "Shirt", "Tops", "B", 80),
      sale("J1", "Jeans", "Bottoms", "A", 60),
    ]);
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        queryFn: async ({ queryKey }) => (await fetch(String(queryKey[0]))).json(),
      },
    },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>
      <ApplicationLanguageProvider>{children}</ApplicationLanguageProvider>
    </QueryClientProvider>
  );
  const { result } = renderHook(() => useSalesReportComparisonModel(), { wrapper });
  act(() => {
    result.current.toggleCompany("A");
    result.current.toggleCompany("B");
  });
  await waitFor(() => expect(result.current.tableData).toHaveLength(2));

  render(<>{result.current.columnRules.controls}</>, { wrapper });
  expect(screen.getAllByRole("button").map((button) => button.getAttribute("data-testid"))).toEqual([
    "sales-comparison-desktop-item",
    "sales-comparison-desktop-group",
  ]);
  await userEvent.click(screen.getByTestId("sales-comparison-desktop-group"));
  const filter = await screen.findByRole("dialog", { name: "Group column filter" });
  await userEvent.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await userEvent.click(within(filter).getByRole("checkbox", { name: "Bottoms" }));
  await userEvent.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

  await waitFor(() => expect(result.current.tableData.map((row) => row.stockItemName)).toEqual(["Jeans"]));
});
