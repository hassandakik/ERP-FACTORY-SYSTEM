import { defined } from "@shared/defined";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RetailOrderDiscountControl } from "@/pages/pos/RetailOrderDiscountControl";
import {
  EMPTY_RETAIL_ORDER_DISCOUNT,
  isRetailOrderDiscountReady,
  retailOrderDiscountPayload,
  type RetailOrderDiscountDraft,
} from "@/pages/pos/retailOrderDiscount";
import { buildRetailCheckoutPayment } from "@/pages/pos/RetailPaymentAccountSelect";

function DiscountHarness() {
  const [value, setValue] = useState<RetailOrderDiscountDraft>(EMPTY_RETAIL_ORDER_DISCOUNT);
  const [open, setOpen] = useState(false);
  return (
    <>
      <RetailOrderDiscountControl value={value} open={open} onChange={setValue} onOpenChange={setOpen} />
      <button type="button" disabled={!isRetailOrderDiscountReady(value)}>
        Complete Sale
      </button>
      <output data-testid="discount-payload">{JSON.stringify(retailOrderDiscountPayload(value))}</output>
    </>
  );
}

function selectDiscountType(name: string) {
  fireEvent.click(screen.getByTestId("retail-order-discount-type"));
  fireEvent.click(screen.getByRole("option", { name }));
}

describe("Retail POS whole-sale discount", () => {
  it("restores percentage and fixed discounts, requiring a reason and clearing old values when removed", () => {
    render(<DiscountHarness />);
    const complete = screen.getByRole("button", { name: "Complete Sale" }) as HTMLButtonElement;
    expect(complete.disabled).toBe(false);
    fireEvent.click(screen.getByTestId("retail-order-discount-toggle"));
    selectDiscountType("Percent");
    fireEvent.change(screen.getByTestId("retail-order-discount-value"), { target: { value: "10" } });
    expect(complete.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("retail-order-discount-reason"), { target: { value: " Loyalty " } });
    expect(complete.disabled).toBe(false);
    expect(
      JSON.parse(
        defined(screen.getByTestId("discount-payload").textContent, "...estId('discount-payload').textContent")
      )
    ).toEqual({
      type: "percent",
      value: 10,
      reason: "Loyalty",
    });
    selectDiscountType("Fixed amount");
    expect(complete.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("retail-order-discount-value"), { target: { value: "5" } });
    expect(complete.disabled).toBe(false);
    expect(
      JSON.parse(
        defined(screen.getByTestId("discount-payload").textContent, "...estId('discount-payload').textContent")
      )
    ).toEqual({
      type: "fixed",
      value: 5,
      reason: "Loyalty",
    });
    selectDiscountType("No discount");
    expect(screen.queryByTestId("retail-order-discount-value")).toBeNull();
    expect(screen.queryByTestId("retail-order-discount-reason")).toBeNull();
    expect(screen.getByTestId("discount-payload").textContent).toBe("null");
    expect(complete.disabled).toBe(false);
    selectDiscountType("Percent");
    expect((screen.getByTestId("retail-order-discount-reason") as HTMLInputElement).value).toBe("");
  });

  it("rejects invalid active discount values and missing reasons", () => {
    for (const value of [-1, 0, 101, Infinity, NaN]) {
      expect(isRetailOrderDiscountReady({ type: "percent", value, reason: "Test" })).toBe(false);
    }
    expect(isRetailOrderDiscountReady({ type: "fixed", value: 10, reason: " " })).toBe(false);
    expect(isRetailOrderDiscountReady({ type: "fixed", value: 10, reason: "Goodwill" })).toBe(true);
    expect(retailOrderDiscountPayload(EMPTY_RETAIL_ORDER_DISCOUNT)).toBeNull();
  });

  it("keeps single cash or customer settlement based on the discounted server total", () => {
    const accounts = {
      ledgers: [{ id: 11, code: "C-01", name: "Main Cash", accountType: "Cash" }],
      banks: [],
    };
    expect(buildRetailCheckoutPayment("ledger:11", 90, accounts, null)).toMatchObject({
      method: "cash",
      amount: 90,
      tenderedAmount: 90,
      ledgerAccountId: 11,
    });
    expect(buildRetailCheckoutPayment("credit", 90, accounts, 9)).toMatchObject({
      method: "credit",
      amount: 90,
    });
  });
});
