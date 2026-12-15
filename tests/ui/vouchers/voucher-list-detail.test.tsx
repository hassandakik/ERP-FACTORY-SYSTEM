/**
 * Voucher detail (client/src/pages/voucher-detail/VoucherDetail.tsx): one posted voucher, read
 * only, with its stock lines or its ledger entries and their totals, and any
 * intercompany notification it raised.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, within } from "@testing-library/react";
import VoucherDetail from "@/pages/voucher-detail/VoucherDetail";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const DETAIL = "/api/voucher-detail/:id";
const IC_STATUS = "/api/vouchers/:id/intercompany-status";

function journal(overrides: Record<string, unknown> = {}) {
  return {
    id: 77,
    voucherNumber: "JV-77",
    voucherType: "Journal",
    date: "2026-11-15",
    partyName: null,
    purchaseLedger: null,
    locationName: null,
    narration: "Month-end accrual",
    supplierInvoiceNo: null,
    items: [],
    entries: [
      {
        id: 1,
        ledgerAccountId: 31,
        ledgerAccountName: "Rent Expense",
        debitAmount: 900,
        creditAmount: 0,
        narration: null,
      },
      {
        id: 2,
        ledgerAccountId: 32,
        ledgerAccountName: "Accrued Rent",
        debitAmount: 0,
        creditAmount: 900,
        narration: null,
      },
    ],
    totals: { quantity: 0, amount: 0, debit: 900, credit: 900 },
    ...overrides,
  };
}

function purchase() {
  return journal({
    id: 78,
    voucherNumber: "PV-78",
    voucherType: "Purchase",
    partyName: "Delta Mills",
    purchaseLedger: "Purchases",
    locationName: "Main Depot",
    supplierInvoiceNo: "INV-552",
    narration: null,
    items: [
      {
        id: 1,
        stockItemId: 9,
        stockItemName: "Rice 25kg",
        stockItemCode: "RICE25",
        quantity: 20,
        unit: "BAG",
        rate: 5,
        amount: 100,
      },
      {
        id: 2,
        stockItemId: 10,
        stockItemName: "Sugar 50kg",
        stockItemCode: "SUG50",
        quantity: 4,
        unit: "BAG",
        rate: 12.5,
        amount: 50,
      },
    ],
    totals: { quantity: 24, amount: 150, debit: 150, credit: 150 },
  });
}

function openDetail(options: RenderPageOptions = {}, voucher: object = journal()) {
  return renderPage(<VoucherDetail />, {
    route: "/voucher-detail/77",
    ...options,
    api: (api) => {
      api.get(DETAIL, voucher);
      api.get(IC_STATUS, []);
      options.api?.(api);
    },
  });
}

const cells = (row: HTMLElement) =>
  within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent?.trim());

describe("Voucher detail", () => {
  it("shows a journal's ledger entries with balanced totals", async () => {
    const page = openDetail();
    expect(await screen.findByRole("heading", { name: "No. JV-77" })).toBeInTheDocument();
    expect(page.api.callsTo("GET", DETAIL)[0].path).toBe("/api/voucher-detail/77");
    expect(screen.getByTestId("badge-voucher-type")).toHaveTextContent("Journal");
    expect(
      cells(defined(screen.getByText("Rent Expense").closest("tr"), "getByText('Rent Expense').closest('tr')"))
    ).toEqual(["Rent Expense", "$ 900", ""]);
    expect(cells(defined(screen.getByText("Total").closest("tr"), "getByText('Total').closest('tr')"))).toEqual([
      "Total",
      "$ 900",
      "$ 900",
    ]);
    expect(screen.getByText("Month-end accrual")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("shows a purchase's stock lines, party and total quantity and amount", async () => {
    openDetail({ route: "/voucher-detail/78" }, purchase());
    expect(await screen.findByText("Delta Mills")).toBeInTheDocument();
    expect(screen.getByText("INV-552")).toBeInTheDocument();
    expect(screen.getByText("Main Depot")).toBeInTheDocument();
    const rice = cells(screen.getByTestId("row-item-0"));
    expect(rice).toContain("$ 100");
    expect(rice.join(" ")).toMatch(/Rice 25kg/);
    const totals = screen
      .getAllByRole("row")
      .find((row) => /24/.test(row.textContent ?? "") && /150/.test(row.textContent ?? ""));
    expect(totals).toHaveTextContent(/24(\.00)? BAG/);
    expect(screen.queryByText("Rent Expense")).toBeNull();
  });

  it("filters a purchase's lines by item while the document totals stay whole", async () => {
    const page = openDetail({ route: "/voucher-detail/78" }, purchase());
    await screen.findByTestId("row-item-1");
    expect(screen.queryByTestId("voucher-items-desktop-rate")).toBeNull();
    expect(screen.queryByTestId("voucher-items-desktop-amount")).toBeNull();

    await page.user.click(screen.getByTestId("voucher-items-desktop-item"));
    const filter = await screen.findByRole("dialog", { name: "Name of Item column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(filter).getByRole("checkbox", { name: "Sugar 50kg" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply" }));

    expect(screen.queryByText("Rice 25kg")).toBeNull();
    expect(screen.getByText("Sugar 50kg")).toBeInTheDocument();
    const totals = screen
      .getAllByRole("row")
      .find((row) => /24/.test(row.textContent ?? "") && /150/.test(row.textContent ?? ""));
    expect(totals).toHaveTextContent(/24(\.00)? BAG/);
    expect(screen.getByTestId("voucher-items-filtered")).toHaveTextContent(/1.*2/);
  });

  it("shows an intercompany notification raised by the voucher", async () => {
    openDetail({
      api: (api) =>
        api.get(IC_STATUS, [
          {
            id: 4,
            status: "pending",
            destCompanyName: "Harbour Trading",
            amount: "900.00",
            approvedByUsername: null,
            approvedAt: null,
            destVoucherId: null,
            dismissNote: null,
          },
        ]),
    });
    expect(await screen.findByText("Intercompany Notifications")).toBeInTheDocument();
    expect(screen.getByText("Harbour Trading")).toBeInTheDocument();
    expect(screen.getByText("Pending approval")).toBeInTheDocument();
  });

  it("explains a voucher that cannot load and offers a way back", async () => {
    const page = openDetail({ api: (api) => api.get(DETAIL, respond(404, { message: "Not found" })) });
    expect(await screen.findByText("Failed to load voucher details.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-back-error"));
    expect(page.path()).toBe("/vouchers");
  });

  it("refuses an address without a voucher number", async () => {
    const page = openDetail({ route: "/voucher-detail/abc" });
    expect(await screen.findByText("Invalid voucher ID")).toBeInTheDocument();
    expect(page.api.callsTo("GET", DETAIL)).toHaveLength(0);
  });

  it("shows the header while the voucher loads", async () => {
    openDetail({ api: (api) => api.get(DETAIL, () => new Promise<object>(() => undefined)) });
    expect(await screen.findByTestId("badge-voucher-type")).toHaveTextContent("Voucher");
    expect(screen.queryByText("Rent Expense")).toBeNull();
  });
});
