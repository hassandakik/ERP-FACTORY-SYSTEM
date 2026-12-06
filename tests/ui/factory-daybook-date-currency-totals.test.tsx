import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FactoryDaybookTable } from "@/pages/factory/daybook/FactoryDaybookTable";
import type { CondensedRow, FactoryDaybookModel } from "@/pages/factory/daybook/useFactoryDaybookModel";

const date = "2026-12-06";
const group = (key: string, txType: string, currencyCode: string, totalAmountCurrency: number): CondensedRow => ({
  date,
  txType,
  currencyCode,
  count: 1,
  totalAmountCurrency,
  fxRateToUsd: "1",
  totalAmountUsd: totalAmountCurrency,
  key,
});

const usd40 = group("usd-40", "PAYMENT", "USD", 40);
const eur70 = group("eur-70", "RECEIPT", "EUR", 70);
const usd60 = group("usd-60", "PAYMENT", "USD", 60);
const fillers = Array.from({ length: 98 }, (_, index) => group(`f-${index}`, `TYPE_${index}`, "USD", 0));

function model(rows: CondensedRow[], showAmounts = true, txTypeFilter = ""): FactoryDaybookModel {
  return {
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    filteredEntries: [{}],
    condensedRows: rows,
    hasActiveFilters: false,
    showAmounts,
    periodFilter: { fromDate: "", toDate: "" },
    txTypeFilter,
    statusFilter: "",
    searchQuery: "",
    formatDisplayDate: () => "6 Dec 2026",
    clearFilters: vi.fn(),
    expandedRowKey: null,
    setExpandedRowKey: vi.fn(),
    getEntriesForCondensedRow: () => [],
  } as unknown as FactoryDaybookModel;
}

describe("Factory Daybook date currency totals", () => {
  it("uses every filtered group across pages and keeps currencies separate", async () => {
    const user = userEvent.setup();
    const view = render(<FactoryDaybookTable model={model([usd40, eur70, ...fillers, usd60])} />);
    let separator = screen.getByTestId(`row-date-${date}`);
    expect(separator).toHaveTextContent("$100");
    expect(separator).toHaveTextContent("€70EUR");

    await user.click(screen.getByRole("button", { name: "Next page" }));
    separator = screen.getByTestId(`row-date-${date}`);
    expect(separator).toHaveTextContent("$100");
    expect(separator).toHaveTextContent("€70EUR");

    view.rerender(<FactoryDaybookTable model={model([usd40, usd60], true, "PAYMENT")} />);
    separator = screen.getByTestId(`row-date-${date}`);
    expect(separator).toHaveTextContent("$100");
    expect(separator).not.toHaveTextContent("€70EUR");
  });

  it("does not expose date amounts when the role hides amounts", () => {
    render(<FactoryDaybookTable model={model([usd40, eur70, usd60], false)} />);
    const separator = screen.getByTestId(`row-date-${date}`);
    expect(separator).not.toHaveTextContent("$100");
    expect(separator).not.toHaveTextContent("€70EUR");
  });
});
