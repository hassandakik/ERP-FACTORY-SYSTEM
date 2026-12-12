import { screen, within } from "@testing-library/react";
import { renderWithTestUsdCurrency as render } from "./testCurrencyProvider";
import { describe, expect, it, vi } from "vitest";
import { PurchaseVoucherEntries } from "@/pages/daybook/voucherdetailsdialog/PurchaseVoucherEntries";
import type { ViewVoucherEntry } from "@/pages/daybook/types";

const entries: ViewVoucherEntry[] = [
  {
    id: 11,
    accountName: "LUBUMBASHI CREDIT",
    ledgerAccountId: 4729,
    debitAmount: "50625.25",
    creditAmount: "0",
    narration: null,
  },
  { id: 12, accountName: "AL ZAYDAAN", supplierId: 71, debitAmount: "0", creditAmount: "50625.25", narration: null },
  {
    id: 11,
    accountName: "MJS ADULT ANORAK",
    stockItemId: 8,
    isPurchaseItem: true,
    isStockItem: true,
    debitAmount: "50625.25",
    creditAmount: "0",
    narration: null,
    quantity: "8",
    rate: "20",
    totalAmount: "160",
  },
];

function show(
  options: { isPOSUser?: boolean; showAccountingEntries?: boolean; entryBalances?: Record<number, string> } = {}
) {
  return render(
    <PurchaseVoucherEntries
      viewVoucherEntries={entries}
      purchaseOrderData={{
        id: 42,
        supplierName: "AL ZAYDAAN",
        supplierId: 71,
        containerId: 99,
        containerNumber: "MRSU5529610",
      }}
      poSupplierBalance="553393"
      isPOSUser={false}
      showAccountingEntries
      entryBalances={{ 11: "1000", 12: "553393" }}
      formatAmount={(amount) => String(amount)}
      onOpenChange={vi.fn()}
      navigate={vi.fn()}
      {...options}
    />
  );
}

describe("Properties purchase accounting details", () => {
  it("shows actual debit and credit lines, current balances and exact totals without double-counting invoice items", () => {
    show();
    const posting = within(screen.getByTestId("purchase-accounting-entries"));
    const debit = within(posting.getByTestId("purchase-accounting-row-11"));
    const credit = within(posting.getByTestId("purchase-accounting-row-12"));
    expect(debit.getByText("LUBUMBASHI CREDIT")).toBeTruthy();
    expect(debit.getByText("$1,000.00")).toBeTruthy();
    expect(credit.getByText("AL ZAYDAAN")).toBeTruthy();
    expect(credit.getByText("$553,393.00")).toBeTruthy();
    expect(
      debit
        .getAllByRole("cell")
        .slice(1)
        .map((cell) => cell.textContent)
    ).toEqual(["$50,625.25", "—"]);
    expect(
      credit
        .getAllByRole("cell")
        .slice(1)
        .map((cell) => cell.textContent)
    ).toEqual(["—", "$50,625.25"]);
    expect(posting.getAllByText("$50,625.25")).toHaveLength(4);
    expect(posting.queryByText("MJS ADULT ANORAK")).toBeNull();
    expect(screen.getByText("MJS ADULT ANORAK")).toBeTruthy();
  });

  it("never substitutes a zero balance when the balance lookup is unavailable", () => {
    show({ entryBalances: {} });
    const posting = within(screen.getByTestId("purchase-accounting-entries"));
    expect(posting.queryByText(/Current balance/)).toBeNull();
  });

  it("does not expose accounting entries to POS users", () => {
    show({ isPOSUser: true });
    expect(screen.queryByTestId("purchase-accounting-entries")).toBeNull();
  });

  it("preserves the existing purchase layout outside the enabled Properties view", () => {
    show({ showAccountingEntries: false });
    expect(screen.queryByTestId("purchase-accounting-entries")).toBeNull();
    expect(screen.getByText("MJS ADULT ANORAK")).toBeTruthy();
  });
});
