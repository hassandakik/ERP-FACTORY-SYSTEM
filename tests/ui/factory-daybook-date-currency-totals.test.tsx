import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FactoryDaybookTable } from "@/pages/factory/daybook/FactoryDaybookTable";
import type { CondensedRow, FactoryDaybookModel } from "@/pages/factory/daybook/useFactoryDaybookModel";
import { createUsdReportProjection } from "@/lib/usdReportProjection";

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
  entries: [],
});

const usd40 = group("usd-40", "PAYMENT", "USD", 40);
const eur70 = group("eur-70", "RECEIPT", "EUR", 70);
const usd60 = group("usd-60", "PAYMENT", "USD", 60);
const fillers = Array.from({ length: 98 }, (_, index) => group(`f-${index}`, `TYPE_${index}`, "USD", 0));

/** What the table reads; an unset status filter is the empty string. */
type TableModel = Partial<Omit<FactoryDaybookModel, "filteredEntries" | "periodFilter" | "statusFilter">> & {
  filteredEntries: object[];
  periodFilter: Pick<FactoryDaybookModel["periodFilter"], "fromDate" | "toDate">;
  statusFilter: string;
};

function model(rows: CondensedRow[], showAmounts = true, txTypeFilter = ""): FactoryDaybookModel {
  const state: TableModel = {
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
  };
  return state as FactoryDaybookModel;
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

  it("preserves native Kwacha and sums the selected-currency equivalents across different original currencies", () => {
    const zmw = { ...group("zmw", "PAYMENT", "ZMW", 2000), totalAmountUsd: 96.15 };
    const mixed = [usd40, zmw];
    const projection = createUsdReportProjection({
      selectedCurrency: "ZMW",
      baseCurrency: "USD",
      displayCurrency: "ZMW",
      exchangeRate: 21,
    });
    const withView = { ...model(mixed), exportProjection: projection };
    const { rerender } = render(<FactoryDaybookTable model={withView} />);
    const dateRow = screen.getByTestId(`row-date-${date}`);
    expect(dateRow).toHaveTextContent("K2,000.00");
    expect(dateRow).toHaveTextContent("K2,840.00");
    rerender(
      <FactoryDaybookTable
        model={{
          ...withView,
          exportProjection: createUsdReportProjection({
            selectedCurrency: "USD",
            baseCurrency: "USD",
            displayCurrency: "ZMW",
            exchangeRate: 21,
          }),
        }}
      />
    );
    expect(dateRow).toHaveTextContent("$136.15");
    expect(dateRow).toHaveTextContent("K2,000.00");
    rerender(<FactoryDaybookTable model={{ ...withView, showAmounts: false }} />);
    expect(dateRow).not.toHaveTextContent("2,840");
  });

  it("does not expose date amounts when the role hides amounts", () => {
    render(<FactoryDaybookTable model={model([usd40, eur70, usd60], false)} />);
    const separator = screen.getByTestId(`row-date-${date}`);
    expect(separator).not.toHaveTextContent("$100");
    expect(separator).not.toHaveTextContent("€70EUR");
  });
});
