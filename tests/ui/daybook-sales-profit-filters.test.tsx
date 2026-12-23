import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ViewVoucherEntry } from "@/pages/daybook/types";
import { SalesVoucherEntries } from "@/pages/daybook/voucherdetailsdialog/SalesVoucherEntries";

const cash = { id: 1, accountName: "Till", debitAmount: "", creditAmount: "0", narration: null };
const stock = { ...cash, id: 2, stockItemId: 1, accountName: "Plain", totalSales: "16" };
const gain = {
  ...stock,
  id: 3,
  stockItemName: "Premium",
  quantity: "2",
  rate: "12",
  totalAmount: "24",
  profit: "6",
  costPrice: "9",
  hassansPrice: "19",
  hassansProfit: "4",
  hassansPercentage: "21.05",
};
const loss = { ...stock, id: 4, accountName: "Clearance", profit: "-2", hassansProfit: "-1" };

function show(viewProfitFilter: "gain" | "loss" | "even" | "all", viewVoucherEntries: ViewVoucherEntry[], pos = false) {
  render(
    <SalesVoucherEntries
      viewVoucherEntries={viewVoucherEntries}
      viewProfitFilter={viewProfitFilter}
      isPOSUser={pos}
      cashAccountBalance=""
      entryBalances={{ 1: "78" }}
      selectedDialogRow={null}
      setSelectedDialogRow={vi.fn()}
      formatAmount={(amount) => String(amount ?? "-")}
    />
  );
}

it.each([
  ["gain", "Premium"],
  ["loss", "Clearance"],
  ["even", "Plain"],
] as const)("filters sale lines by %s", (filter, expected) => {
  show(filter, [cash, stock, gain, loss]);
  for (const name of ["Premium", "Clearance", "Plain"]) {
    expect(Boolean(screen.queryByText(name))).toBe(name === expected);
  }
  expect(screen.getByText("Balance").parentElement).toHaveTextContent("78");
});

it("hides the payment balance and partner percentage from POS operators", () => {
  show("all", [cash, gain, stock], true);
  expect(screen.getByText("Premium")).toBeInTheDocument();
  expect(screen.queryByText("Balance")).toBeNull();
  expect(screen.queryByText(/%/)).toBeNull();
});

it("renders the empty state when no sale line matches", () => {
  show("gain", [loss, stock]);
  expect(screen.getByText("No items found for this voucher")).toBeInTheDocument();
});
