import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SidePanel } from "@/pages/netprofitdetails/NetPositionSidePanel";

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
  it("preserves signed group changes in a dated report", () => {
    render(
      <SidePanel
        id="assets"
        title="What We Have"
        side="asset"
        total={-11800}
        accounts={[{ id: 1, code: "KDOUH", category: "Transporters", name: "KDOUH", value: -11800 }]}
        formatAmount={(n) => n.toFixed(2)}
        showSignedMovement
      />
    );
    const group = screen.getByTestId("button-category-transporters");
    expect(within(group).getByText("-11800.00")).toBeVisible();
    fireEvent.click(group);
    expect(within(screen.getByTestId("row-account-0")).getByText("-11800.00")).toBeVisible();
  });

  it("shows balances while keeping groups closed, and toggles each group separately", () => {
    const { unmount } = render(view());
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
    render(view());
    expect(stock()).toHaveAttribute("aria-expanded", "false");
  });
});
