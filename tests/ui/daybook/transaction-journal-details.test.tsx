/**
 * All Daybook voucher details: the panel chosen for each voucher type and the
 * totals it shows, and the Edit/Open actions that move into the owning company.
 */
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import TransactionJournal from "@/pages/TransactionJournal";
import { jv, journalApi } from "./journalFixtures";

const ledger = (
  id: number,
  accountName: string,
  debitAmount: string,
  creditAmount: string,
  over: Record<string, unknown> = {}
) => ({
  id,
  accountName,
  debitAmount,
  creditAmount,
  ledgerAccountId: id,
  customerId: null,
  narration: null,
  ...over,
});
const stock = (
  id: number,
  stockItemName: string,
  quantity: string,
  rate: string,
  totalAmount: string,
  over: Record<string, unknown> = {}
) => ({
  id,
  accountName: null,
  debitAmount: "0",
  creditAmount: "0",
  isStockItem: true,
  stockItemName,
  quantity,
  rate,
  totalAmount,
  ...over,
});

async function openDetail(voucher: ReturnType<typeof jv>, viewEntries: unknown, extra?: RenderPageOptions["api"]) {
  // Both endpoints read the same voucher_entries rows; balances are keyed by them.
  const rows = (Array.isArray(viewEntries) ? viewEntries : (viewEntries as { entries: unknown[] }).entries) as Array<{
    isStockItem?: boolean;
  }>;
  const list = { vouchers: [voucher], total: 1, page: 1, totalPages: 1, companies: [], summary: [] };
  const view = renderPage(<TransactionJournal />, {
    route: "/all-daybook",
    company: { id: 4, name: "GC Lshi" },
    api: journalApi(list, (api) => {
      api.get("/api/global/transactions/:id/detail", { voucher, entries: rows.filter((r) => !r.isStockItem) });
      api.get("/api/global/transactions/:id/view-entries", viewEntries as never);
      api.get("/api/accounts/ledger/:id/balance", ({ params }) => ({ balance: `${Number(params.id) * 100}` }));
      extra?.(api);
    }),
  });
  await view.user.click((await screen.findAllByTitle("Preview"))[0]);
  return { view, dialog: await screen.findByRole("dialog", { name: "Voucher Details" }) };
}
const rowOf = (el: HTMLElement, text: string) => within(el).getByText(text).closest("tr")!;
const cells = (row: HTMLElement) =>
  within(row)
    .getAllByRole("cell")
    .map((c) => c.textContent);

describe("All Daybook voucher details", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "");
  });

  it("shows a payment's source account with its balance and lists only what was paid", async () => {
    const { dialog } = await openDetail(jv(101, "Payment", "250"), [
      ledger(3, "Supplier X", "175", "0"),
      ledger(4, "Customs Broker", "75", "0"),
      ledger(2, "Cash", "0", "250"),
    ]);
    expect(within(dialog).getByText("Paid From").parentElement).toHaveTextContent("Cash");
    expect(await within(dialog).findByText("Balance: $ 200")).toBeInTheDocument();
    expect(within(dialog).getByText("Total Amount").parentElement).toHaveTextContent("$ 250");
    expect(cells(rowOf(dialog, "Supplier X"))[1]).toBe("$ 175");
    expect(within(dialog).getAllByText("Cash")).toHaveLength(1);
  });

  it("totals a sale's items and shows the till it was received in", async () => {
    const { dialog } = await openDetail(jv(103, "Sales", "410"), [
      ledger(2, "Cash Till", "410", "0"),
      stock(31, "Linen Shirt", "4", "60", "240", { totalSales: "240", costPrice: "40", profit: "80" }),
      stock(32, "Slim Jeans", "2", "85", "170", { totalSales: "170", costPrice: "90", profit: "-10" }),
    ]);
    expect(within(dialog).getByText("Received In").parentElement).toHaveTextContent("Cash Till");
    expect(within(dialog).getByText("Total Sales").parentElement).toHaveTextContent("$ 410");
    expect(cells(rowOf(dialog, "Linen Shirt"))).toEqual(["Linen Shirt", "4", "$ 60", "$ 40", "$ 240", "$ 80"]);
    expect(within(rowOf(dialog, "Slim Jeans")).getByText("$ -10")).toBeInTheDocument();
  });

  it("totals a transfer's quantities and value", async () => {
    const { dialog } = await openDetail(jv(104, "Stock Transfer", "0"), [
      stock(41, "Cotton Bale A", "12", "45.5", "546"),
      stock(42, "Cotton Bale B", "3", "40", "120"),
    ]);
    expect(within(dialog).getByText("Transfer Items")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("row").at(-1)).toHaveTextContent(/Total15.*\$ 666/);
  });

  it("values a Mixed adjustment as production minus consumption", async () => {
    const { dialog } = await openDetail(jv(105, "Mixed", "0"), [
      stock(51, "Yarn Spool", "40", "2.5", "100", { adjustmentType: "Production", stockItemCode: "YS-1" }),
      stock(52, "Raw Cotton", "-10", "4", "-40", { adjustmentType: "Consumption" }),
    ]);
    expect(within(rowOf(dialog, "Yarn Spool")).getByText("YS-1")).toBeInTheDocument();
    expect(cells(rowOf(dialog, "Raw Cotton"))).toEqual(["Raw Cotton", "Consumption", "10", "$ 4", "$ 40"]);
    expect(within(dialog).getAllByRole("row").at(-1)).toHaveTextContent(/Total50.*\$ 60/);
  });

  it("adds a purchase's charges to its items, takes off the discount, and opens its container", async () => {
    const po = {
      id: 40,
      poNumber: "PO-40",
      supplierId: 12,
      supplierName: "Guangzhou Textiles",
      containerId: 88,
      containerNumber: "MSKU1234567",
      currency: "USD",
      itemsTotal: "5000",
      status: "received",
      freight: "200",
      fumigation: "0",
      surcharge: null,
      documentCharges: "35",
      otherCharges: null,
      discount: "50",
    };
    const { view, dialog } = await openDetail(jv(106, "Purchase", "5185"), {
      entries: [ledger(7, "Supplier Payable", "0", "5185")],
      purchaseOrder: po,
      items: [stock(61, "Jeans Grade A", "30", "100", "3000"), stock(62, "Shirts Grade B", "20", "100", "2000")],
    });
    expect(within(dialog).getByText("PO-40")).toBeInTheDocument();
    expect(within(dialog).getByText("Guangzhou Textiles")).toBeInTheDocument();
    expect(cells(rowOf(dialog, "Items Subtotal")).at(-1)).toBe("$ 5,000");
    expect(cells(rowOf(dialog, "Freight")).at(-1)).toBe("$ 200");
    expect(cells(rowOf(dialog, "Document Charges")).at(-1)).toBe("$ 35");
    expect(within(dialog).queryByText("Fumigation")).toBeNull();
    expect(cells(rowOf(dialog, "Discount")).at(-1)).toBe("- $ 50");
    expect(cells(rowOf(dialog, "Grand Total")).at(-1)).toBe("$ 5,185"); // 5000 + 200 + 35 − 50

    await view.user.click(within(dialog).getByRole("button", { name: "Edit" }));
    expect(view.path()).toBe("/containers/88");
  });

  it("falls back to the ledger entries for other types and opens the voucher's editor", async () => {
    const { view, dialog } = await openDetail(
      jv(107, "Journal", "300", 4, { description: null, narration: "Accrual reversal" }),
      [
        ledger(8, "Accrued Expenses", "300", "0", { narration: "Reverse November accrual" }),
        ledger(9, "Utilities", "0", "300"),
      ]
    );
    expect(within(dialog).getByText("Accrual reversal")).toBeInTheDocument();
    expect(await within(rowOf(dialog, "Accrued Expenses")).findByText("Balance: $ 800")).toBeInTheDocument();
    expect(cells(rowOf(dialog, "Utilities"))[1]).toBe("$ 300Cr");
    // A balanced journal is worth one side of it: $300, as in the list, not debits + credits.
    expect(cells(within(dialog).getAllByRole("row").at(-1)!)).toEqual(["Total", "$ 300"]);
    await view.user.click(within(dialog).getByRole("button", { name: "Edit" }));
    expect(view.path()).toMatch(/^\/(vouchers|daybook)/);
    expect(screen.queryByRole("dialog", { name: "Voucher Details" })).toBeNull();
  });

  it("says when a voucher's details cannot be loaded", async () => {
    const { dialog } = await openDetail(jv(108, "Journal", "1"), [], (api) =>
      api.get("/api/global/transactions/:id/detail", respond(404, { message: "gone" }))
    );
    expect(await within(dialog).findByText("Could not load voucher details.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Edit" })).toBeNull();
  });
});
