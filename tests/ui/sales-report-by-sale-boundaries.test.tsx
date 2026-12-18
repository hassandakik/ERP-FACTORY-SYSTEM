import React, { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CompanyContext } from "@/contexts/CompanyContext";
import { SalesReportBySaleView } from "@/pages/salesreportdetail/components/SalesReportBySaleView";
import type { SalesReportItem, VoucherGroup } from "@/pages/salesreportdetail/types";

const item: SalesReportItem = {
  id: 1,
  voucherId: 7,
  voucherNumber: "S-7",
  voucherDate: "2026-12-18",
  locationId: null,
  locationName: "Warehouse",
  stockItemId: 2,
  stockItemCode: "B2",
  stockItemName: "Shirts",
  quantity: "2",
  actualSellingPrice: "30",
  configuredSellingPrice: "25",
  costPrice: "20",
  totalSales: "60",
  totalCost: "40",
  totalConfiguredCost: 50,
  costProfit: "20",
  costProfitPercentage: 50,
  configuredProfit: 10,
  configuredProfitPercentage: 20,
  createdAt: "2026-12-18",
};
const group: VoucherGroup = {
  voucherId: 7,
  voucherNumber: "S-7",
  voucherDate: "2026-12-18",
  createdAt: "2026-12-18",
  locationName: "Warehouse",
  totalQty: 2,
  totalSales: 60,
  totalCost: 40,
  totalConfiguredCost: 50,
  costProfit: 20,
  configuredProfit: 10,
  items: [item],
};
describe("sales report by voucher expansion", () => {
  it("expands and collapses from both layouts and only exposes stock-query links when supplied", () => {
    const client = new QueryClient();
    const company = {
      selectedCompany: null,
      companies: [],
      isLoading: false,
      isCheckingCompanySession: false,
      error: null,
      selectCompany: vi.fn(async () => false),
    };
    const href = (entry: SalesReportItem) => (entry.stockItemId === 2 ? "/stock-query/2" : undefined);
    const groups = [
      { ...group, items: [item, { ...item, id: 2, stockItemId: 3, stockItemName: "Trousers", quantity: "0" }] },
    ];
    function View() {
      const [expanded, setExpanded] = useState(new Set<number>());
      return (
        <SalesReportBySaleView
          voucherGroups={groups}
          stockQueryHref={href}
          expandedVouchers={expanded}
          toggleVoucher={(id) =>
            setExpanded((prev) => {
              const next = new Set(prev);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            })
          }
          col={() => true}
          plFilter="all"
          formatAmount={(amount) => "$" + String(amount ?? 0)}
        />
      );
    }
    render(
      <CompanyContext.Provider value={company}>
        <QueryClientProvider client={client}>
          <View />
        </QueryClientProvider>
      </CompanyContext.Provider>,
    );
    expect(screen.queryByTestId("row-vitem-1")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("row-voucher-7"));
    const first = within(screen.getByTestId("row-vitem-1"));
    expect(first.getByRole("link", { name: "Shirts" })).toHaveAttribute("href", "/stock-query/2");
    expect(first.getByText("$30")).toBeInTheDocument();
    const second = within(screen.getByTestId("row-vitem-2"));
    expect(second.getByText("Trousers")).toBeInTheDocument();
    expect(second.queryByRole("link")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("card-voucher-7"));
    expect(screen.queryByTestId("row-vitem-1")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("card-voucher-7"));
    expect(screen.getByTestId("row-vitem-1")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("row-voucher-7"));
    expect(screen.queryByTestId("row-vitem-1")).not.toBeInTheDocument();
  });
});
