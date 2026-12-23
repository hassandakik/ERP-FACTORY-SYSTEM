/**
 * The item table of a sales voucher: the gain / loss / even filter with totals
 * over the rows shown, the Hassan's columns, and what a POS user must not see.
 */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { SalesVoucherEntries } from "@/pages/daybook/voucherdetailsdialog/SalesVoucherEntries";
import type { ViewVoucherEntry } from "@/pages/daybook/types";

const entry = (id: number, extra: Partial<ViewVoucherEntry>): ViewVoucherEntry => ({
  id,
  accountName: `Account ${id}`,
  debitAmount: "0",
  creditAmount: "0",
  narration: null,
  ...extra,
});

const entries: ViewVoucherEntry[] = [
  entry(1, { accountName: "Cash USD", debitAmount: "95" }),
  entry(2, {
    stockItemId: 50,
    stockItemName: "Shirt",
    quantity: "2",
    rate: "30",
    totalAmount: "60",
    costPrice: "20",
    profit: "20",
    hassansPrice: "25",
    hassansProfit: "10",
    hassansPercentage: "20",
  }),
  entry(3, {
    isStockItem: true,
    stockItemName: "Skirt",
    quantity: "1",
    totalSales: "15",
    costPrice: "18",
    profit: "-3",
  }),
  entry(4, { isStockItem: true, accountName: "Gift bag" }),
];

function mount(props: Partial<ComponentProps<typeof SalesVoucherEntries>> = {}) {
  const setSelectedDialogRow = vi.fn();
  render(
    <SalesVoucherEntries
      viewVoucherEntries={entries}
      viewProfitFilter="all"
      isPOSUser={false}
      cashAccountBalance=""
      entryBalances={{ 1: "1500" }}
      selectedDialogRow={null}
      setSelectedDialogRow={setSelectedDialogRow}
      formatAmount={(amount) => Number(amount ?? 0).toFixed(2)}
      {...props}
    />
  );
  return setSelectedDialogRow;
}

const cells = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    );

describe("Sales voucher items", () => {
  it("lists cost, profit and Hassan's figures with totals, and dashes for what is missing", () => {
    mount();
    expect(screen.getByText("Cash USD")).toBeInTheDocument();
    expect(screen.getByText("$ 1,500")).toBeInTheDocument();
    expect(cells()).toEqual([
      ["Shirt", "2", "30.00", "20.00", "60.00", "20.00", "25.00", "10.00", "20.0%"],
      ["Skirt", "1", "-", "18.00", "15.00", "-3.00", "-", "-", "-"],
      ["Gift bag", "0", "-", "-", "0.00", "0.00", "-", "-", "-"],
      ["Total", "3", "", "58.00", "75.00", "17.00", "50.00", "10.00", "20.0%"],
    ]);
  });

  it.each([
    ["gain", "Shirt", ["Total", "2", "", "40.00", "60.00", "20.00", "50.00", "10.00", "20.0%"]],
    ["loss", "Skirt", ["Total", "1", "", "18.00", "15.00", "-3.00", "0.00", "0.00", "0.0%"]],
    ["even", "Gift bag", ["Total", "0", "", "0.00", "0.00", "0.00", "0.00", "0.00", "0.0%"]],
  ] as const)("totals only the rows left by the %s filter", (viewProfitFilter, name, total) => {
    mount({ viewProfitFilter });
    const rows = cells();
    expect(rows).toHaveLength(2);
    expect(rows[0][0]).toBe(name);
    expect(rows[1]).toEqual(total);
  });

  it("shows a POS user the items and quantities, and no price, cost, profit or balance", () => {
    mount({ isPOSUser: true });
    expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Item Name", "Qty"]);
    expect(cells()).toEqual([
      ["Shirt", "2"],
      ["Skirt", "1"],
      ["Gift bag", "0"],
    ]);
    expect(screen.queryByText("Balance")).toBeNull();
  });

  it("selects the row that is clicked, and says when there are no items", async () => {
    const select = mount();
    await userEvent.click(screen.getByText("Skirt"));
    expect(select).toHaveBeenCalledWith(1);
    mount({ viewVoucherEntries: [entries[0]] });
    expect(screen.getByText("No items found for this voucher")).toBeInTheDocument();
  });
});
