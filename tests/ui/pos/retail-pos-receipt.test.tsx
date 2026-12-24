/**
 * Retail POS receipt: after a sale the screen summarises it and prints a thermal
 * receipt at the chosen paper width, with the money lines a customer checks.
 */
import { defined } from "@shared/defined";
import { RetailReceipt } from "@/pages/pos/retailReceipt";
import { render, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { RetailSale } from "@/pages/pos/retailPosTypes";
import { returnableSale } from "./retailPosFixtures";
import { addToSale, chooseTender, openPos, saveSale } from "./retailPosPage";

const RECEIPT_SALE: RetailSale = {
  ...returnableSale({ id: 915, customerName: "Amina Diallo", totalAmount: 81 }),
  listSubtotal: 90,
  discountTotal: 9,
  payments: [
    {
      id: 1,
      method: "cash",
      paymentType: "payment",
      amount: 50,
      tenderedAmount: 60,
      changeAmount: 10,
      reference: null,
      shiftId: null,
    },
    {
      id: 2,
      method: "credit",
      paymentType: "payment",
      amount: 31,
      tenderedAmount: null,
      changeAmount: 0,
      reference: null,
      shiftId: null,
    },
  ],
};

async function completeSale() {
  const page = openPos({ api: (api) => api.post("/api/pos/retail/sales", { replayed: false, sale: RECEIPT_SALE }) });
  await addToSale(page, /Add Linen Shirt/);
  await chooseTender(page, "Till Cash");
  await saveSale(page);
  await screen.findByText("Sale #915");
  return page;
}

describe("Retail POS receipt", () => {
  beforeEach(() => {
    vi.spyOn(window, "print").mockImplementation(() => undefined);
  });

  it("summarises the completed sale with its tenders", async () => {
    await completeSale();
    const summary = defined(
      defined(screen.getByText("Sale #915").closest("div"), "getByText('Sale #915').closest('div')").parentElement,
      "... #915').closest('div')!.parentElement"
    );
    expect(summary).toHaveTextContent(/81\.00/);
    expect(summary).toHaveTextContent("2 × Linen Shirt · Blue · M");
    expect(summary).toHaveTextContent(/On account \(unpaid\).*31\.00/);
  });

  it("prints a receipt with totals, discount, change and the unpaid balance", async () => {
    const page = await completeSale();
    await page.user.click(screen.getByRole("button", { name: "Print receipt" }));
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));

    const receipt = defined(document.getElementById("retail-receipt-print-root"), "#retail-receipt-print-root");
    expect(receipt.style.getPropertyValue("--rr-paper-width")).toBe("80mm");
    const text = within(receipt);
    expect(text.getByText("Receipt #915")).toBeInTheDocument();
    expect(text.getByText("Customer: Amina Diallo")).toBeInTheDocument();
    const line = (label: string) =>
      defined(text.getByText(label).closest(".rr-line"), "....getByText(label).closest('.rr-line')").textContent;
    expect(line("Subtotal")).toMatch(/90\.00/);
    expect(line("TOTAL")).toMatch(/81\.00/);
    expect(line("CHANGE")).toMatch(/10\.00/);
    expect(line("NET COLLECTED")).toMatch(/50\.00/);
    expect(line("UNPAID ON ACCOUNT")).toMatch(/31\.00/);

    // The receipt leaves the page once the browser has printed it.
    fireEvent(window, new Event("afterprint"));
    await waitFor(() => expect(document.getElementById("retail-receipt-print-root")).toBeNull());
  });

  it("remembers a 58 mm paper width for the next receipt", async () => {
    const page = await completeSale();
    await page.user.click(screen.getByRole("combobox", { name: "Thermal receipt paper width" }));
    await page.user.click(await screen.findByRole("option", { name: "58 mm" }));
    await page.user.click(screen.getByRole("button", { name: "Print receipt" }));
    await waitFor(() => expect(window.print).toHaveBeenCalled());
    expect(
      defined(
        document.getElementById("retail-receipt-print-root"),
        "#retail-receipt-print-root"
      ).style.getPropertyValue("--rr-paper-width")
    ).toBe("58mm");
    expect(window.localStorage.getItem("retail-pos-receipt-width")).toBe("58");
  });
});

it("prints discount reasons and distinguishes refunds from issued store credit", () => {
  const item = defined(RECEIPT_SALE.items[0], "receipt item");
  const payment = defined(RECEIPT_SALE.payments?.[1], "credit payment");
  const sale: RetailSale = {
    ...RECEIPT_SALE,
    approvedByName: "Manager",
    items: ["percent", "promotion", "override"].map((lineDiscountType, id) => ({
      ...item,
      id,
      lineDiscountType,
      lineDiscountValue: 10,
      lineDiscountAmount: 3,
    })),
    payments: [
      { ...payment, id: 1, method: "store_credit", paymentType: "refund", amount: 8 },
      { ...payment, id: 2, method: "credit", paymentType: "refund", amount: 5 },
    ],
  };
  const { container } = render(<RetailReceipt sale={sale} />);
  expect(container).toHaveTextContent("Discount 10%");
  expect(container).toHaveTextContent("Discount (promotion)");
  expect(container).toHaveTextContent("Discount (override)");
  expect(container).toHaveTextContent("CUSTOMER CREDIT ISSUED");
  expect(container).toHaveTextContent("REVERSED CREDIT");
});

it("prints tax, returned units and what an adjusted line was reduced from", () => {
  const item = defined(RECEIPT_SALE.items[0], "receipt item");
  const { container } = render(
    <RetailReceipt
      companyName="Coast Retail"
      locationName="Downtown Store"
      sale={{
        ...RECEIPT_SALE,
        customerName: null,
        status: "cancelled",
        taxEnabled: true,
        taxLabel: "VAT",
        taxRate: 0.16,
        taxAmount: 6.4,
        payments: [],
        items: [
          { ...item, originalUnitPrice: 25, grossUnitPrice: 20, lineTotal: 40, taxAmount: 6.4, returnedQuantity: 1 },
        ],
      }}
    />
  );
  expect(container).toHaveTextContent("Coast RetailDowntown StoreReceipt #915");
  expect(container).toHaveTextContent("Customer: Walk-in");
  expect(container).toHaveTextContent("2 × 20.00 (was 25.00)40.00");
  expect(container).toHaveTextContent("VAT6.40");
  expect(container).toHaveTextContent("Returned 1-20.00");
  expect(container).toHaveTextContent("VAT (16%)6.40");
  expect(container).toHaveTextContent("*** CANCELLED ***");
});

it("tells refunds, reversed credit and account credit apart in the sale summary", async () => {
  const [cash, credit] = RECEIPT_SALE.payments ?? [];
  const page = openPos({
    api: (api) =>
      api.post("/api/pos/retail/sales", {
        replayed: false,
        sale: {
          ...RECEIPT_SALE,
          items: [
            {
              ...RECEIPT_SALE.items[0],
              sackOrigin: { sacks: [{ sackId: 1, sackReference: "SACK-1", quantity: 1 }], legacyQuantity: 1 },
            },
          ],
          payments: [
            { ...cash, id: 1, paymentType: "refund" },
            { ...credit, id: 2, paymentType: "refund" },
            { ...credit, id: 3, method: "store_credit", paymentType: "refund" },
          ],
        },
      }),
  });
  await addToSale(page, /Add Linen Shirt/);
  await chooseTender(page, "Till Cash");
  await saveSale(page);
  const summary = await screen.findByTestId("last-sale");
  expect(summary).toHaveTextContent("Refund50.00");
  expect(summary).toHaveTextContent("Credit reversed31.00");
  expect(summary).toHaveTextContent("Customer account credited31.00");
  expect(summary).toHaveTextContent("SACK-1: 1 · Untracked: 1");
});
