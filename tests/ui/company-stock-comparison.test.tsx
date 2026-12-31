import type { ComponentProps } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { LOCATION_INVENTORY_PATHS, type StockSlice } from "@/lib/api/locationInventoryReads";
import { CompanyStockComparison } from "@/pages/location-inventory/CompanyStockComparison";
import { APPLICATION_LANGUAGE_STORAGE_KEY } from "@shared/applicationLanguageContract";
import { setInterfaceLanguage } from "@/i18n/interfaceLanguageStore";

const companies: Company[] = [
  { id: 1, name: "Lubumbashi", code: "LU", active: true, companyType: "erp", role: "Admin" },
  { id: 2, name: "Kolwezi", code: "KO", active: true, companyType: "erp", role: "Admin" },
];

const companyContext: ComponentProps<typeof CompanyContext.Provider>["value"] = {
  companies,
  selectedCompany: companies[0],
  isLoading: false,
  isCheckingCompanySession: false,
  error: null,
  selectCompany: () => Promise.resolve(true),
};

function sample(companyId: number, quantity: string): StockSlice {
  return {
    companyId,
    columns: [{ id: 1, name: "Depot" }],
    rows: Array.from({ length: 120 }, (_, i) => ({
      itemId: i + 1,
      locationId: 1,
      name: "Article-" + String(i + 1).padStart(3, "0"),
      code: String(i + 1).padStart(3, "0"),
      unit: "BL",
      quantity,
    })),
  };
}

/** Renders the real page with each company's stock already in the query cache. */
function renderComparison(slices: StockSlice[]) {
  const client = new QueryClient();
  slices.forEach((slice) => {
    const role = companies.find((company) => company.id === slice.companyId)?.role;
    client.setQueryData([LOCATION_INVENTORY_PATHS.inventory, 1, "company-stock", slice.companyId, role], slice);
  });
  render(
    <QueryClientProvider client={client}>
      <CompanyContext.Provider value={companyContext}>
        <CompanyStockComparison companies={companies} activeId={1} />
      </CompanyContext.Provider>
    </QueryClientProvider>
  );
}

function rowCount() {
  return screen.getAllByTestId("company-stock-item-row").length;
}

describe("company stock comparison", () => {
  afterEach(() => {
    window.localStorage.removeItem(APPLICATION_LANGUAGE_STORAGE_KEY);
    setInterfaceLanguage("en");
  });

  it("renders 50 rows initially, loads subsequent rows and resets when filters change", () => {
    setInterfaceLanguage("en");
    renderComparison([sample(1, "1"), sample(2, "2")]);
    expect(rowCount()).toBe(50);
    fireEvent.click(within(screen.getByTestId("pagination-bar")).getByRole("button", { name: /load more/i }));
    expect(rowCount()).toBe(100);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Article-" } });
    expect(rowCount()).toBe(50);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Article-120" } });
    expect(rowCount()).toBe(1);
    expect(screen.getByText("Article-120")).toBeTruthy();
  });

  it("shows only item names while retaining code search", () => {
    setInterfaceLanguage("en");
    renderComparison([sample(1, "1"), sample(2, "2")]);
    const row = screen.getAllByTestId("company-stock-item-row")[0];
    expect(within(row).getByRole("rowheader").textContent).toBe("Article-001");
    expect(screen.queryByText("001 BL")).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "120" } });
    expect(rowCount()).toBe(1);
    expect(screen.getByText("Article-120")).toBeTruthy();
  });

  it("uses the language's separators and three decimals in cells and totals, preserving absent cells", () => {
    window.localStorage.setItem(APPLICATION_LANGUAGE_STORAGE_KEY, "fr");
    setInterfaceLanguage("fr");
    const first = sample(1, "1234.5671");
    const second = sample(2, "0.1231");
    second.rows = second.rows.slice(1);
    renderComparison([first, second]);
    const rows = screen.getAllByTestId("company-stock-item-row");
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(cells(rows[0])).toEqual(["1\u202f234,567", "—", "1\u202f234,567"]);
    expect(cells(rows[1])).toEqual(["1\u202f234,567", "0,123", "1\u202f234,69"]);
  });

  it("keeps merged quantities and computes the footer across all selected groups", () => {
    setInterfaceLanguage("en");
    const first = sample(1, "1");
    const second = sample(2, "2");
    first.rows = first.rows.slice(0, 3).map((row, i) => ({ ...row, stockGroupName: ["H", "AS", "C"][i] }));
    second.rows = second.rows.slice(0, 3).map((row, i) => ({ ...row, stockGroupName: ["H", "AS", "C"][i] }));
    renderComparison([first, second]);
    fireEvent.click(screen.getByTestId("company-stock-groups"));
    fireEvent.click(screen.getByRole("checkbox", { name: "H" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "AS" }));
    expect(rowCount()).toBe(2);
    expect(screen.queryByText("Article-003")).toBeNull();
    const footer = screen.getByRole("table").querySelector("tfoot");
    expect(footer?.lastElementChild?.lastElementChild?.textContent).toBe("6");
  });

  it("shows weighted costs and totals for authorized company selections", () => {
    setInterfaceLanguage("en");
    const first = sample(1, "2");
    const second = sample(2, "3");
    first.canViewCosts = second.canViewCosts = true;
    first.costCurrency = second.costCurrency = "USD";
    first.rows = first.rows.slice(0, 2).map((row) => ({ ...row, totalValue: "20", stockGroupName: "H" }));
    second.rows = second.rows.slice(0, 2).map((row) => ({ ...row, totalValue: "60", stockGroupName: "H" }));
    renderComparison([first, second]);
    const cells = within(screen.getAllByTestId("company-stock-item-row")[0]).getAllByRole("cell");
    expect(cells.slice(-2).map((cell) => cell.textContent)).toEqual([
      expect.stringMatching(/16\.00/),
      expect.stringMatching(/80\.00/),
    ]);
    const footer = screen.getByRole("table").querySelector("tfoot");
    expect(footer?.lastElementChild?.lastElementChild?.textContent).toMatch(/160\.00/);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Article-002" } });
    expect(footer?.lastElementChild?.lastElementChild?.textContent).toMatch(/80\.00/);
  });

  it("withholds both financial columns when any company does not authorize them", () => {
    setInterfaceLanguage("en");
    const first = sample(1, "2");
    const second = sample(2, "3");
    first.canViewCosts = true;
    first.costCurrency = "USD";
    first.rows = first.rows.slice(0, 1).map((row) => ({ ...row, totalValue: "20" }));
    second.canViewCosts = false;
    second.rows = second.rows.slice(0, 1);
    renderComparison([first, second]);
    expect(screen.queryByRole("columnheader", { name: "Avg Cost" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Total Value" })).toBeNull();
    expect(rowCount()).toBe(1);
    expect(
      within(screen.getAllByTestId("company-stock-item-row")[0])
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    ).toEqual(["2", "3", "5"]);
  });
});
