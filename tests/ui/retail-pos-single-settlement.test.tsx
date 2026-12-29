import { defined } from "@shared/defined";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildRetailCheckoutPayment, type RetailPaymentAccounts } from "@/pages/pos/RetailPaymentAccountSelect";
import { RetailPOSPosCheckoutPanel } from "@/pages/pos/RetailPOSPosCheckoutPanel";
import { RetailSaleTitle } from "@/pages/pos/RetailSaleExtras";
import type { RetailCustomerSummary } from "@/pages/pos/retailTypes";

const accounts: RetailPaymentAccounts = {
  ledgers: [
    { id: 11, code: "C-01", name: "Main Cash", accountType: "Cash" },
    { id: 12, code: "B-01", name: "Bank Ledger", accountType: "Bank" },
  ],
  banks: [{ id: 21, code: "B-02", name: "Bank Current" }],
};
const customer: RetailCustomerSummary = { id: 9, legalName: "Customer A", code: "C9", phone: null, active: true };

vi.mock("@/pages/pos/RetailCustomerPicker", () => ({
  RetailCustomerPicker: ({
    customer: selected,
    onSelect,
  }: {
    customer: RetailCustomerSummary | null;
    onSelect: (value: RetailCustomerSummary | null) => void;
  }) =>
    selected ? (
      <button type="button" onClick={() => onSelect(null)}>
        Clear customer
      </button>
    ) : (
      <button type="button" onClick={() => onSelect(customer)}>
        Choose test customer
      </button>
    ),
}));

function HeaderHarness({ total }: { total: number }) {
  const [selection, setSelection] = useState("");
  const [selectedCustomer, setCustomer] = useState<RetailCustomerSummary | null>(null);
  const payment = buildRetailCheckoutPayment(selection, total, accounts, selectedCustomer?.id);
  return (
    <>
      <RetailPOSPosCheckoutPanel
        customer={selectedCustomer}
        isPosRole={false}
        locations={[]}
        selectedLocation={null}
        setSelectedLocation={() => undefined}
        paymentAccounts={accounts}
        settlementAccount={selection}
        setSettlementAccount={setSelection}
        t={(key) => key}
      />
      <RetailSaleTitle
        units={1}
        creditAmount={selection === "credit" ? total : 0}
        customer={selectedCustomer}
        hasCreditTender={selection === "credit"}
        selectCustomer={setCustomer}
      />
      <button type="button" disabled={!payment}>
        Complete Sale
      </button>
      <output data-testid="settlement">{JSON.stringify(payment)}</output>
    </>
  );
}

describe("retail POS single settlement", () => {
  it("allocates the whole current sale total to exactly the selected cash, bank or customer destination", () => {
    expect(buildRetailCheckoutPayment("ledger:11", 135, accounts, null)).toEqual({
      method: "cash",
      ledgerAccountId: 11,
      amount: 135,
      tenderedAmount: 135,
    });
    expect(buildRetailCheckoutPayment("bank:21", 84.75, accounts, null)).toEqual({
      method: "bank",
      bankAccountId: 21,
      amount: 84.75,
      tenderedAmount: null,
    });
    expect(buildRetailCheckoutPayment("ledger:12", 84.75, accounts, null)).toEqual({
      method: "bank",
      ledgerAccountId: 12,
      amount: 84.75,
      tenderedAmount: null,
    });
    expect(buildRetailCheckoutPayment("credit", 135, accounts, 9)).toEqual({
      method: "credit",
      amount: 135,
      tenderedAmount: null,
    });
    expect(buildRetailCheckoutPayment("ledger:11", 50, accounts, 9)?.method).toBe("cash");
  });

  it("never falls back to cash when the account or customer is missing or invalid", () => {
    expect(buildRetailCheckoutPayment("", 135, accounts, 9)).toBeNull();
    expect(buildRetailCheckoutPayment("credit", 135, accounts, null)).toBeNull();
    expect(buildRetailCheckoutPayment("ledger:999", 135, accounts, null)).toBeNull();
    expect(buildRetailCheckoutPayment("ledger:11", 135, undefined, null)).toBeNull();
    expect(buildRetailCheckoutPayment("ledger:11", 0, accounts, null)).toBeNull();
    expect(buildRetailCheckoutPayment("ledger:11", NaN, accounts, null)).toBeNull();
  });

  it("chooses credit in the header, requires a customer, and reprices automatically without a second payment form", () => {
    const { rerender } = render(<HeaderHarness total={135} />);
    const submit = screen.getByRole("button", { name: "Complete Sale" }) as HTMLButtonElement;
    const account = screen.getByTestId("retail-pos-account");
    expect(submit.disabled).toBe(true);
    fireEvent.click(account);
    fireEvent.click(screen.getByRole("option", { name: "Customer credit" }));
    expect(submit.disabled).toBe(true);
    expect(screen.getByText("Choose a customer to post credit")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Choose test customer" }));
    expect(submit.disabled).toBe(false);
    expect(
      JSON.parse(defined(screen.getByTestId("settlement").textContent, "getByTestId('settlement').textContent"))
    ).toEqual({
      method: "credit",
      amount: 135,
      tenderedAmount: null,
    });
    rerender(<HeaderHarness total={95} />);
    expect(
      JSON.parse(defined(screen.getByTestId("settlement").textContent, "getByTestId('settlement').textContent")).amount
    ).toBe(95);
    fireEvent.click(screen.getByRole("button", { name: "Clear customer" }));
    expect(submit.disabled).toBe(true);
    fireEvent.click(account);
    fireEvent.click(screen.getByRole("option", { name: "Main Cash" }));
    expect(submit.disabled).toBe(false);
    expect(
      JSON.parse(defined(screen.getByTestId("settlement").textContent, "getByTestId('settlement').textContent"))
    ).toEqual({
      method: "cash",
      amount: 95,
      tenderedAmount: 95,
      ledgerAccountId: 11,
    });
  });
});
