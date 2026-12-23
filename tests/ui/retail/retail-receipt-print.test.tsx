/**
 * The Retail receipt: how each kind of discount, refund and customer credit is
 * worded, and the print job that puts it on 58 mm or 80 mm paper.
 */
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { RetailReceipt, useRetailReceiptPrinter } from "@/pages/pos/retailReceipt";
import type { RetailPayment, RetailSale } from "@/pages/pos/retailPosTypes";

type Item = RetailSale["items"][number];

function item(id: number, extra: Partial<Item> = {}): Item {
  return {
    id,
    variantId: id,
    quantity: 1,
    returnedQuantity: 0,
    unitPrice: 20,
    originalUnitPrice: 20,
    grossUnitPrice: 15,
    lineDiscountAmount: 5,
    lineTotal: 15,
    brand: "Zara",
    name: `Item ${id}`,
    color: "Blue",
    size: "M",
    barcode: `ZR-${id}`,
    code: `C-${id}`,
    sku: null,
    imageUrls: [],
    ...extra,
  };
}

const payment = (id: number, extra: Partial<RetailPayment>): RetailPayment => ({
  id,
  method: "cash",
  paymentType: "payment",
  amount: 10,
  tenderedAmount: null,
  changeAmount: 0,
  reference: null,
  shiftId: null,
  ...extra,
});

const sale = (extra: Partial<RetailSale> = {}): RetailSale => ({
  id: 9,
  locationId: 4,
  status: "completed",
  totalAmount: 15,
  createdAt: "2026-11-30T10:00:00Z",
  items: [item(1)],
  ...extra,
});

const lines = (container: HTMLElement) => [...container.querySelectorAll(".rr-line")].map((line) => line.textContent);

describe("Retail receipt", () => {
  it("says why each line is discounted", () => {
    const { container } = render(
      <RetailReceipt
        sale={sale({
          items: [
            item(1, { lineDiscountType: "percent", lineDiscountValue: 25 }),
            item(2, { lineDiscountType: "promotion" }),
            item(3, { lineDiscountType: "override" }),
            item(4),
          ],
        })}
      />
    );
    expect(lines(container).filter((line) => line?.startsWith("Discount"))).toEqual([
      "Discount 25%-5.00",
      "Discount (promotion)-5.00",
      "Discount (override)-5.00",
      "Discount-5.00",
    ]);
  });

  it("takes refunds off what was collected and shows credit given to the customer", () => {
    const { container } = render(
      <RetailReceipt
        sale={sale({
          status: "partially_refunded",
          payments: [
            payment(1, { amount: 40, changeAmount: 5 }),
            payment(2, { method: "credit", amount: 30 }),
            payment(3, { method: "credit", paymentType: "refund", amount: 10 }),
            payment(4, { paymentType: "refund", amount: 8 }),
            payment(5, { method: "store_credit", paymentType: "refund", amount: 6 }),
          ],
        })}
      />
    );
    expect(lines(container).slice(-9)).toEqual([
      "CASH40.00",
      "ON ACCOUNT30.00",
      "REVERSED CREDIT-10.00",
      "REFUND CASH-8.00",
      "CREDIT TO CUSTOMER ACCOUNT-6.00",
      "CUSTOMER CREDIT ISSUED6.00",
      "NET COLLECTED32.00",
      "UNPAID ON ACCOUNT20.00",
      "CHANGE5.00",
    ]);
    expect(screen.getByText("*** PARTIALLY_REFUNDED ***")).toBeInTheDocument();
  });
});

describe("Retail receipt printing", () => {
  const printStyle = () => document.querySelector("style[data-retail-receipt-print]");
  let print: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    window.localStorage.clear();
    print = vi.spyOn(window, "print").mockImplementation(() => undefined);
  });
  afterEach(() => print.mockRestore());

  it("prints on the chosen paper width, remembers it, and cleans up afterwards", async () => {
    const { result } = renderHook(() => useRetailReceiptPrinter("Test Co", "Downtown Store"));
    expect(result.current.paperWidth).toBe(80);
    act(() => result.current.setPaperWidth(58));
    act(() => result.current.printReceipt(sale()));
    render(<>{result.current.portal}</>);
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Downtown Store")).toBeInTheDocument();
    expect(printStyle()?.textContent).toContain("@page { size: 58mm 45mm; margin: 0; }");
    act(() => void window.dispatchEvent(new Event("afterprint")));
    expect(result.current.portal).toBeNull();
    expect(printStyle()).toBeNull();
    expect(renderHook(() => useRetailReceiptPrinter()).result.current.paperWidth).toBe(58);
  });

  it("ends the job without printing when the receipt is no longer on the page", async () => {
    const { result } = renderHook(() => useRetailReceiptPrinter());
    act(() => result.current.printReceipt(sale()));
    await waitFor(() => expect(result.current.portal).toBeNull());
    expect(print).not.toHaveBeenCalled();
    expect(printStyle()).toBeNull();
  });
});
