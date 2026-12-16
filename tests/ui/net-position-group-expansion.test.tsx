import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { SidePanel } from "@/pages/netprofitdetails/NetPositionSidePanel";

const company: Company = { id: 12, code: "SHOP", name: "Shop", active: true, companyType: "erp" };

function renderPanel(panel: ReactElement) {
  return render(
    <CompanyContext.Provider
      value={{
        selectedCompany: company,
        companies: [company],
        isLoading: false,
        isCheckingCompanySession: false,
        error: null,
        selectCompany: async () => false,
      }}
    >
      {panel}
    </CompanyContext.Provider>
  );
}

const accounts = [
  { id: 1, code: "CASH-1", category: "Cash", name: "Shop cash", value: 470 },
  { id: 2, code: "STOCK_OTW", category: "Stock OTW", name: "Stock On The Way", value: 130 },
];
const view = () => (
  <SidePanel
    id="assets"
    title="What We Have"
    side="asset"
    total={600}
    accounts={accounts}
    formatAmount={(n) => n.toFixed(2)}
  />
);

describe("Net Position group expansion", () => {
  it("opens the supplier statement for the active company", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    try {
      const supplier = {
        code: "SUP",
        category: "Suppliers",
        name: "Example supplier",
        value: 40,
        partyKind: "supplier",
        partyId: 9,
      };
      renderPanel(
        <SidePanel
          id="debts"
          title="What We Owe"
          side="liability"
          total={40}
          accounts={[supplier]}
          formatAmount={String}
        />
      );
      fireEvent.click(screen.getByTestId("button-category-suppliers"));
      fireEvent.click(screen.getByText(supplier.name));
      expect(open).toHaveBeenCalledWith(
        "/parties?tab=suppliers&statementId=9&statementCompany=12",
        "_blank",
        "noopener"
      );
    } finally {
      open.mockRestore();
    }
  });

  it("shows balances while keeping groups closed, and toggles each group separately", () => {
    const { unmount } = renderPanel(view());
    const cash = () => screen.getByTestId("button-category-cash");
    const stock = () => screen.getByTestId("button-category-stock-otw");
    expect(screen.getByText("Total Assets")).toBeVisible();
    expect(within(cash()).getByText("470.00")).toBeVisible();
    expect(within(stock()).getByText("130.00")).toBeVisible();
    expect(screen.queryByText("Shop cash")).not.toBeInTheDocument();
    expect(screen.queryByText("Stock On The Way")).not.toBeInTheDocument();
    expect(cash()).toHaveAttribute("aria-expanded", "false");
    expect(stock()).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(cash());
    expect(cash()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Shop cash")).toBeVisible();
    expect(screen.queryByText("Stock On The Way")).not.toBeInTheDocument();
    fireEvent.click(stock());
    expect(screen.getByText("Stock On The Way")).toBeVisible();
    fireEvent.click(cash());
    expect(screen.queryByText("Shop cash")).not.toBeInTheDocument();
    expect(screen.getByText("Stock On The Way")).toBeVisible();
    unmount();
    renderPanel(view());
    expect(stock()).toHaveAttribute("aria-expanded", "false");
  });
});
