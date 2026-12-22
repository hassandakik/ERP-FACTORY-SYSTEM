/**
 * The retail thermal receipt's money lines: how each discount type, tax, a
 * return, a refund, account credit and change are printed for the customer.
 */
import { render, renderHook, screen, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RetailReceipt, useRetailReceiptPrinter } from "@/pages/pos/retailReceipt";
import type { RetailPayment, RetailSale, SaleItem } from "@/pages/pos/retailPosTypes";

afterEach(() => vi.restoreAllMocks());

const item = (id: number, extra: Partial<SaleItem> = {}): SaleItem => ({
  id,
  variantId: id,
  quantity: 1,
  returnedQuantity: 0,
  unitPrice: 10,
  name: `Item ${id}`,
  code: `C${id}`,
  color: "Blue",
  size: "M",
  barcode: `B${id}`,
  sku: null,
  imageUrls: [],
  brand: "Zara",
  ...extra,
});
const payment = (id: number, extra: Partial<RetailPayment>): RetailPayment => ({
  id,
  method: "cash",
  paymentType: "payment",
  amount: 0,
  tenderedAmount: null,
  changeAmount: 0,
  reference: null,
  shiftId: null,
  ...extra,
});
const sale = (extra: Partial<RetailSale> = {}): RetailSale => ({
  id: 71,
  locationId: 4,
  status: "completed",
  totalAmount: 10,
  createdAt: "2026-11-18T09:00:00Z",
  items: [item(1)],
  ...extra,
});
/** Each printed money line as "label|value". */
const lines = (container: HTMLElement) =>
  [...container.querySelectorAll(".rr-line")].map((line) =>
    [...line.children].map((child) => child.textContent).join("|")
  );

describe("Retail receipt", () => {
  it("prints a plain walk-in sale without discount, tax or payment lines", () => {
    const { container } = render(<RetailReceipt sale={sale()} />);
    expect(screen.getByText("Receipt")).toBeInTheDocument();
    expect(screen.getByText("Customer: Walk-in")).toBeInTheDocument();
    expect(lines(container)).toEqual(["1 × 10.00|10.00", "Subtotal|10.00", "TOTAL|10.00"]);
  });

  it("names each kind of line discount and shows the list price", () => {
    const discounted = (id: number, lineDiscountType: string | null, lineDiscountValue?: number) =>
      item(id, { originalUnitPrice: 12, lineDiscountAmount: 2, lineDiscountType, lineDiscountValue });
    const { container } = render(
      <RetailReceipt
        sale={sale({
          items: [
            discounted(1, "percent", 15),
            discounted(2, "promotion"),
            discounted(3, "override"),
            discounted(4, null),
          ],
          listSubtotal: 48,
          discountTotal: 8,
          totalAmount: 40,
          approvedByName: "Mona",
        })}
      />
    );
    expect(lines(container)).toEqual([
      "1 × 10.00 (was 12.00)|10.00",
      "Discount 15%|-2.00",
      "1 × 10.00 (was 12.00)|10.00",
      "Discount (promotion)|-2.00",
      "1 × 10.00 (was 12.00)|10.00",
      "Discount (override)|-2.00",
      "1 × 10.00 (was 12.00)|10.00",
      "Discount|-2.00",
      "Subtotal|48.00",
      "Discount|-8.00",
      "TOTAL|40.00",
    ]);
    expect(screen.getByText("Discount approved by Mona")).toBeInTheDocument();
  });

  it("prints tax, returned units, and splits refunds from money collected and owed", () => {
    const { container } = render(
      <RetailReceipt
        sale={sale({
          status: "partially_returned",
          customerName: "Lina",
          taxEnabled: true,
          taxLabel: "VAT",
          taxRate: 0.16,
          taxAmount: 3.2,
          totalAmount: 23.2,
          items: [item(1, { quantity: 2, returnedQuantity: 1, grossUnitPrice: 11.6, lineTotal: 23.2, taxAmount: 3.2 })],
          payments: [
            payment(1, { amount: 15, tenderedAmount: 20, changeAmount: 5 }),
            payment(2, { method: "credit", amount: 8.2 }),
            payment(3, { method: "credit", paymentType: "refund", amount: 3 }),
            payment(4, { paymentType: "refund", amount: 4 }),
            payment(5, { method: "store_credit", paymentType: "refund", amount: 4.6 }),
          ],
        })}
      />
    );
    expect(lines(container)).toEqual([
      "2 × 11.60|23.20",
      "VAT|3.20",
      "Returned 1|-11.60",
      "Subtotal|23.20",
      "VAT (16%)|3.20",
      "TOTAL|23.20",
      "CASH|15.00",
      "ON ACCOUNT|8.20",
      "REVERSED CREDIT|-3.00",
      "REFUND CASH|-4.00",
      "CREDIT TO CUSTOMER ACCOUNT|-4.60",
      "CUSTOMER CREDIT ISSUED|4.60",
      "NET COLLECTED|11.00",
      "UNPAID ON ACCOUNT|5.20",
      "CHANGE|5.00",
    ]);
    expect(screen.getByText("*** PARTIALLY_RETURNED ***")).toBeInTheDocument();
  });

  it("still changes paper width when the browser blocks saved settings", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = renderHook(() => useRetailReceiptPrinter("Downtown"));
    expect(result.current.paperWidth).toBe(80);
    act(() => result.current.setPaperWidth(58));
    expect(result.current.paperWidth).toBe(58);
  });
});
