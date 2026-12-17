/**
 * Daybook voucher details for invoices: a purchase's supplier card, item lines
 * and charges; and a sale's lines with cost, profit and the profit filter.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage, type RenderPageOptions } from "../pageHarness";
import type { FakeHandler } from "../fakeApi";
import Daybook from "@/pages/daybook/Daybook";
import { ADMIN, daybookApi, ledgerBalances, page, voucher } from "./daybookFixtures";

const item = (
  id: number,
  stockItemName: string,
  quantity: string,
  rate: string,
  totalAmount: string,
  over: Record<string, unknown> = {}
) => ({
  id,
  accountName: "Stock",
  debitAmount: "0",
  creditAmount: "0",
  narration: null,
  stockItemName,
  quantity,
  rate,
  totalAmount,
  ...over,
});

async function openDetails(v: ReturnType<typeof voucher>, viewEntries: FakeHandler, extra?: RenderPageOptions["api"]) {
  const view = renderPage(<Daybook user={ADMIN} />, {
    route: "/daybook",
    api: daybookApi(page([v]), (api) => {
      api.get("/api/vouchers/:id/view-entries", viewEntries);
      extra?.(api);
    }),
  });
  await view.user.click(await screen.findByTitle("View detail"));
  return { view, dialog: await screen.findByRole("dialog", { name: "Voucher Details" }) };
}
const rowOf = (el: HTMLElement, text: string) =>
  defined(within(el).getByText(text).closest("tr"), "within(el).getByText(text).closest('tr')");

describe("Daybook invoice voucher details", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "");
  });

  it("shows a purchase's supplier, its lines A–Z and the non-zero charges, and opens the container", async () => {
    const { view, dialog } = await openDetails(
      voucher(7, "Purchase", "5150.00"),
      {
        entries: [
          item(71, "Shirts Grade B", "20", "100.00", "2000.00", { isPurchaseItem: true }),
          item(72, "Jeans Grade A", "30", "100.00", "3000.00", { isPurchaseItem: true }),
          { id: 73, accountName: "Supplier Payable", debitAmount: "0", creditAmount: "5150.00", narration: null },
        ],
        purchaseOrder: {
          id: 40,
          poNumber: "PO-40",
          supplierId: 12,
          supplierName: "Guangzhou Textiles",
          supplierCode: "GZ",
          containerId: 88,
          containerNumber: "MSKU1234567",
          currency: "USD",
          itemsTotal: "5000.00",
          status: "received",
          freight: "200.00",
          fumigation: "0",
          surcharge: null,
          documentCharges: null,
          otherCharges: null,
          discount: "-50.00",
        },
      },
      (api) => api.get("/api/suppliers/:id/balance", { balance: "12500.4" })
    );
    expect(await within(dialog).findByText("Guangzhou Textiles")).toBeInTheDocument();
    expect(await within(dialog).findByText(/12,500/)).toBeInTheDocument();
    expect(within(dialog).getByText("Container: MSKU1234567")).toBeInTheDocument();

    const names = within(dialog)
      .getAllByRole("row")
      .map((r) => r.querySelector("td")?.textContent)
      .filter(Boolean);
    expect(names).toEqual(["Jeans Grade A", "Shirts Grade B"]);
    expect(rowOf(dialog, "Jeans Grade A")).toHaveTextContent("$ 3,000");
    expect(within(dialog).queryByText("Supplier Payable")).toBeNull();

    const summary = (label: string) =>
      defined(within(dialog).getByText(label).parentElement, "...ialog).getByText(label).parentElement");
    expect(summary("Total Qty")).toHaveTextContent("50");
    expect(summary("Items Total")).toHaveTextContent("$ 5,000");
    expect(summary("Freight")).toHaveTextContent("$ 200");
    expect(summary("Discount")).toHaveTextContent("$ -50");
    expect(within(dialog).queryByText("Fumigation")).toBeNull();

    await view.user.click(within(dialog).getByRole("button", { name: "Open" }));
    expect(view.path()).toBe("/containers/88");
    expect(screen.queryByRole("dialog", { name: "Voucher Details" })).toBeNull();
  });

  it("shows a sale's cost and profit per line, totals the filtered lines, and filters by profit", async () => {
    const { view, dialog } = await openDetails(
      voucher(8, "Sales", "410.00"),
      [
        {
          id: 80,
          accountName: "Cash Till",
          debitAmount: "410.00",
          creditAmount: "0",
          narration: null,
          ledgerAccountId: 2,
        },
        item(81, "Linen Shirt", "4", "60.00", "240.00", { isStockItem: true, costPrice: "40.00", profit: "80.00" }),
        item(82, "Slim Jeans", "2", "50.00", "100.00", { isStockItem: true, costPrice: "55.00", profit: "-10.00" }),
        item(83, "Canvas Belt", "1", "70.00", "70.00", { isStockItem: true, costPrice: "70.00", profit: "0" }),
      ],
      ledgerBalances({ 2: "2310.75" })
    );
    expect(await within(dialog).findByText("$ 2,311")).toBeInTheDocument(); // till balance, whole dollars
    const shirt = rowOf(dialog, "Linen Shirt");
    expect(
      within(shirt)
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["Linen Shirt", "4", "$ 60", "$ 40", "$ 240", "$ 80"]);
    // Cost total is cost × qty: 160 + 110 + 70; profit 80 − 10 + 0.
    expect(
      within(defined(within(dialog).getAllByRole("row").at(-1), "...in(dialog).getAllByRole('row').at(-1)"))
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["Total", "7", "", "$ 340", "$ 410", "$ 70"]);

    await view.user.click(within(dialog).getByRole("button", { name: "loss" }));
    expect(within(dialog).queryByText("Linen Shirt")).toBeNull();
    expect(
      within(defined(within(dialog).getAllByRole("row").at(-1), "...in(dialog).getAllByRole('row').at(-1)"))
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["Total", "2", "", "$ 110", "$ 100", "$ -10"]);
    await view.user.click(within(dialog).getByRole("button", { name: "even" }));
    expect(within(dialog).getByText("Canvas Belt")).toBeInTheDocument();
    expect(within(dialog).queryByText("Slim Jeans")).toBeNull();
    expect(view.writes()).toEqual([]);
  });
});
