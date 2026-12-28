import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Company } from "@/contexts/CompanyContext";
import type { StockSlice } from "@/lib/api/locationInventoryReads";
import { CompanyStockComparison } from "@/pages/location-inventory/CompanyStockComparison";
import { setInterfaceLanguage } from "@/i18n/interfaceLanguageStore";

const state = vi.hoisted(() => ({ language: "en" as "en" | "fr", slices: [] as StockSlice[] }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueries: () => state.slices.map((data) => ({ data, isError: false, isPending: false })),
}));
vi.mock("@/contexts/ApplicationLanguageContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/contexts/ApplicationLanguageContext")>()),
  useApplicationLanguageCode: () => state.language,
}));

const companies: Company[] = [
  { id: 1, name: "Lubumbashi", code: "LU", active: true, companyType: "erp", role: "Admin" },
  { id: 2, name: "Kolwezi", code: "KO", active: true, companyType: "erp", role: "Admin" },
];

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

function rowCount() {
  return screen.getAllByRole("row").length - 1;
}

describe("company stock comparison", () => {
  afterEach(() => {
    state.language = "en";
    setInterfaceLanguage("en");
  });

  it("renders 50 rows initially, loads subsequent rows and resets when filters change", () => {
    setInterfaceLanguage("en");
    state.slices = [sample(1, "1"), sample(2, "2")];
    render(<CompanyStockComparison companies={companies} activeId={1} />);
    expect(rowCount()).toBe(50);
    fireEvent.click(within(screen.getByTestId("pagination-bar")).getByRole("button", { name: /load more/i }));
    expect(rowCount()).toBe(100);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Article-" } });
    expect(rowCount()).toBe(50);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Article-120" } });
    expect(rowCount()).toBe(1);
    expect(screen.getByText("Article-120")).toBeTruthy();
  });

  it("uses the language's separators and three decimals in cells and totals, preserving absent cells", () => {
    state.language = "fr";
    const first = sample(1, "1234.5671");
    const second = sample(2, "0.1231");
    second.rows = second.rows.slice(1);
    state.slices = [first, second];
    render(<CompanyStockComparison companies={companies} activeId={1} />);
    const rows = screen.getAllByRole("row");
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(cells(rows[1])).toEqual(["1\u202f234,567", "—", "1\u202f234,567"]);
    expect(cells(rows[2])).toEqual(["1\u202f234,567", "0,123", "1\u202f234,69"]);
  });
});
