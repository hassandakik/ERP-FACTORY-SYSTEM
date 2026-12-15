import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithTestUsdCurrency as render } from "./testCurrencyProvider";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  findLinkedRetailSale,
  RetailSaleVoucherDetails,
  retailSaleIdFromVoucher,
} from "../../client/src/pages/daybook/voucherdetailsdialog/RetailSaleVoucherDetails";
import type { RetailSale } from "../../client/src/pages/pos/retailPosTypes";
import { SaleBreakdown } from "../../client/src/pages/retail/SaleBreakdown";

const search = vi.hoisted(() => vi.fn());
vi.mock("@/pages/pos/retailApi", () => ({ searchRetailSalesHistory: search }));

const sale: RetailSale = {
  id: 2,
  accountingVoucherId: 42,
  locationId: 1,
  status: "completed",
  customerName: "Walk-in",
  totalAmount: 75,
  createdAt: "2026-11-30T11:43:00Z",
  items: [
    {
      id: 10,
      variantId: 12,
      name: "Example shirt",
      brand: "Example brand",
      code: "SH-12",
      barcode: "123456",
      sku: null,
      color: "Black",
      size: "M",
      quantity: 3,
      returnedQuantity: 1,
      unitPrice: 25,
      lineTotal: 75,
      imageUrls: ["/api/retail/media/42"],
    },
  ],
};

function renderPanel(voucherId = 42) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <RetailSaleVoucherDetails companyId={1} voucherId={voucherId} saleId={2} currency="USD" />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  search.mockReset();
});
afterEach(cleanup);

describe("Retail Daybook sale details", () => {
  it("recognizes only original Retail sale journals", () => {
    expect(retailSaleIdFromVoucher({ voucherType: "Journal", voucherNumber: "RETAIL-SALE-2" })).toBe(2);
    for (const voucherNumber of ["RETAIL-REFUND-2", "RETAIL-SALE-2-REV", "RETAIL-SALE-0", "RETAIL-SALE-999999999999"]) {
      expect(retailSaleIdFromVoucher({ voucherType: "Journal", voucherNumber })).toBeNull();
    }
    expect(retailSaleIdFromVoucher({ voucherType: "Sales", voucherNumber: "RETAIL-SALE-2" })).toBeNull();
  });

  it("requires both the exact sale ID and persisted accounting voucher ID", () => {
    expect(findLinkedRetailSale([sale], 2, 42)).toBe(sale);
    expect(findLinkedRetailSale([sale], 2, 99)).toBeUndefined();
    expect(findLinkedRetailSale([sale], 3, 42)).toBeUndefined();
  });

  it("shows photos and original sold amounts without using journal totals", async () => {
    search.mockResolvedValue([sale]);
    renderPanel();
    const row = await screen.findByTestId("retail-sold-item");
    expect(search).toHaveBeenCalledWith({ receipt: "2", limit: 1 });
    expect(within(row).getByText("Example brand · Example shirt")).toBeTruthy();
    expect(within(row).getByText("Black · M")).toBeTruthy();
    expect(within(row).getByText("Returned: 1")).toBeTruthy();
    expect(within(row).getByRole("img").getAttribute("src")).toBe("/api/retail/media/42?v=2&size=thumb");
    expect(within(row).getByText("$25")).toBeTruthy();
    expect(within(row).getByText("$75")).toBeTruthy();
    fireEvent.click(within(row).getByRole("button", { name: "View all photos of Example brand · Example shirt" }));
    expect(await screen.findByTestId("retail-photo-gallery")).toBeTruthy();
  });

  it("does not show a different sale if the accounting link is missing", async () => {
    search.mockResolvedValue([sale]);
    renderPanel(99);
    expect(await screen.findByText("No retail sale linked to this voucher could be found.")).toBeTruthy();
    expect(screen.queryByTestId("retail-sold-item")).toBeNull();
  });

  it("renders a missing-photo placeholder and preserves an explicit zero line total", () => {
    render(<SaleBreakdown sale={{ ...sale, items: [{ ...sale.items[0], imageUrls: [], lineTotal: 0 }] }} />);
    const row = screen.getByTestId("retail-sold-item");
    expect(within(row).getByText("Example brand · Example shirt (photo unavailable)")).toBeTruthy();
    expect(within(row).getByText("0.00")).toBeTruthy();
  });

  it("provides a retry on failure and then displays the linked items", async () => {
    search.mockRejectedValue(new Error("Network error"));
    renderPanel();
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 4000 });
    search.mockResolvedValue([sale]);
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByTestId("retail-sold-item")).toBeTruthy());
  });
});
