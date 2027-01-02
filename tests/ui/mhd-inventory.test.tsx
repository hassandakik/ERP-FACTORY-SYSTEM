import { MhdName, MhdSales, SoldCell, SoldHeader } from "@/pages/location-inventory/mhd/MhdSales";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, screen, render, waitFor } from "@testing-library/react";
import { it, expect, vi } from "vitest";
import { MhdToolbar } from "@/pages/location-inventory/mhd/MhdToolbar";
import { mhdQuery } from "@/pages/location-inventory/mhd/mhdFilters";
import type { Company } from "@/contexts/CompanyContext";

const active: Company = { active: true, id: 1, code: "L", name: "Lubumbashi", role: "Admin", companyType: "erp" };
const companies: Company[] = [
  active,
  { ...active, id: 2, name: "Kinshasa" },
  { ...active, id: 3, name: "Beirut", companyType: "factory" },
  { ...active, id: 4, name: "POS only", role: "POS" },
  { ...active, id: 5, name: "Inactive", active: false },
];
const rows = [{ stockItemId: 7, stockItemCode: "A01", stockItemName: "Joggers" }];
function mount(company = active) {
  const read = vi.fn(async () => ({ sourceCompanyId: 1, items: { 7: { 1: 7, 2: "conflict" } } }));
  const client = new QueryClient({ defaultOptions: { queries: { queryFn: read, retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MhdToolbar active={company} companies={companies} rows={rows} />
    </QueryClientProvider>
  );
  return read;
}
it("keeps normal mode idle and scopes matching to eligible selected ERP companies", async () => {
  const read = mount();
  expect(read).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("MHD View"));
  await screen.findByText("1 / 1 matched");
  fireEvent.click(screen.getByLabelText("Companies"));
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  fireEvent.change(screen.getByLabelText("Search companies"), { target: { value: "kin" } });
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  fireEvent.click(screen.getByText("Clear all"));
  expect(screen.getByText("Select companies")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Kinshasa"));
  await waitFor(() => expect(read.mock.calls.length).toBe(2));
  fireEvent.click(screen.getByText("Select all"));
  fireEvent.keyDown(screen.getByLabelText("Search companies"), { key: "Escape" });
  fireEvent.click(await screen.findByText("0 / 1 matched · Review"));
  expect(screen.getByText("Kinshasa · Conflicting codes")).toBeTruthy();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  fireEvent.change(screen.getByLabelText("Sales period"), { target: { value: "custom" } });
  fireEvent.change(screen.getByLabelText("Sales from"), { target: { value: "2099-01-01" } });
  expect(screen.getByText("Enter a valid date range")).toBeTruthy();
  fireEvent.click(screen.getByText("MHD View"));
  expect(screen.queryByLabelText("Companies")).toBeNull();
});
it("hides the view for a POS role", () => {
  mount(companies[3]);
  expect(screen.queryByText("MHD View")).toBeNull();
});
it("uses inclusive calendar dates and never substitutes the active company for an empty selection", () => {
  const dates = (period: string) => mhdQuery([2, 4], period, "2024-01-02", "2024-02-03", "2024-03-01");
  for (const [days, start] of [
    ["7", "2024-02-24"],
    ["30", "2024-02-01"],
    ["60", "2024-01-02"],
    ["90", "2023-12-03"],
  ])
    expect(dates(days)).toContain("startDate=" + start + "&endDate=2024-03-01");
  expect(dates("all")).toMatch(/companyIds=2%2C4$/);
  expect(dates("custom")).toContain("startDate=2024-01-02&endDate=2024-02-03");
  expect(mhdQuery([], "all", "", "", "")).toBeNull();
});

it("shows inline selling prices and matched quantities without opening a popup", () => {
  const m = {
    sold: 8,
    stock: 14,
    low: 20,
    high: 35,
    minSellingPrice: 20,
    maxSellingPrice: 35,
    average: 33,
    gross: 10,
    revenue: 330,
    first: "2026-12-01",
  };
  const value = {
    label: "December",
    start: "2026-12-01",
    end: "2026-12-10",
    companies: companies.slice(0, 2),
    data: {
      sourceCompanyId: 1,
      items: { 7: { 1: 7, 2: 8 }, 9: { 1: 7, 2: "conflict" as const } },
      performance: { 7: m, 8: { ...m, sold: 2, gross: 2, revenue: 90, average: 45, maxSellingPrice: 50, stock: 6 } },
    },
  };
  render(
    <MhdSales.Provider value={value}>
      <table>
        <thead>
          <tr>
            <SoldHeader />
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <MhdName id={7} name="Joggers" />
            </td>
            <SoldCell id={7} />
            <SoldCell id={9} />
          </tr>
        </tbody>
      </table>
    </MhdSales.Provider>
  );
  expect(screen.getByText("8*")).toBeTruthy();
  fireEvent.mouseEnter(screen.getByText("Joggers"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
    "Beirut FactoryStock in hand (BL)",
    "Qty Sold",
    "Avg Selling Price",
    "Lowest Selling Price",
    "Highest Selling Price",
  ]);
  expect(screen.getByText("10")).toBeTruthy();
  expect(screen.getAllByRole("cell").map((cell) => cell.textContent)).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/35[.,]00/),
      expect.stringMatching(/20[.,]00/),
      expect.stringMatching(/50[.,]00/),
    ])
  );
});
