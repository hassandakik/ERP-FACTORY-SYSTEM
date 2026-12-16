import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import Daybook from "@/pages/daybook/Daybook";
import TransactionJournal from "@/pages/transactionjournal/TransactionJournal";
import { ADMIN, daybookApi, entry, ledgerBalances, page, voucher } from "./daybookFixtures";
import { journalApi, jv } from "./journalFixtures";

const stock = (over: Record<string, unknown> = {}) =>
  entry(91, "Bale A", "0", "100", {
    isStockItem: true,
    stockItemName: "Bale A",
    stockItemCode: "A01",
    quantity: "2",
    rate: "50",
    sellingPrice: "50",
    totalAmount: "100",
    totalSales: "100",
    costPrice: "40",
    profit: "20",
    ...over,
  });

const legs = [
  entry(11, "Customer Ledger", "100", "0", {
    ledgerAccountId: 2,
    transactionCurrency: "CFA",
    transactionDebitAmount: "60000",
  }),
  entry(12, "Cash Account", "0", "100", { ledgerAccountId: 3 }),
];

const po = {
  id: 40,
  poNumber: "PO-40",
  supplierId: 12,
  supplierName: "Supplier A",
  supplierCode: "SUP-A",
  containerId: 88,
  containerNumber: "MSKU1234567",
  currency: "USD",
  itemsTotal: "100",
  status: "received",
  freight: "20",
  documentCharges: "3",
  discount: "5",
};

const cases = [
  { type: "Payment", entries: legs, marker: "Paid from" },
  { type: "Receipt", entries: legs, marker: "Received into" },
  { type: "Journal", entries: legs, marker: "Customer Ledger" },
  { type: "Contra", entries: legs, marker: "Customer Ledger" },
  { type: "Credit Note", entries: legs, marker: "Customer Ledger" },
  { type: "Debit Note", entries: legs, marker: "Customer Ledger" },
  { type: "Sales", entries: [legs[0], stock()], marker: "Bale A" },
  { type: "POS", entries: [legs[0], stock()], marker: "Bale A" },
  { type: "Production", entries: [stock({ adjustmentType: "Production" })], marker: "Bale A" },
  { type: "Consumption", entries: [stock({ adjustmentType: "Consumption", quantity: "-2" })], marker: "Bale A" },
  { type: "Mixed", entries: [stock({ adjustmentType: "Production" })], marker: "Bale A" },
  { type: "Stock Transfer", entries: [stock()], marker: "Bale A" },
  { type: "Purchase", entries: [stock({ isPurchaseItem: true })], marker: "Bale A", purchaseOrder: po },
  { type: "Journal", entries: legs, marker: "Customer Ledger", optional: true },
];

function setup(
  type: string,
  journal: boolean,
  scenario: {
    entries: unknown[];
    purchaseOrder?: typeof po;
    optional?: boolean;
    missing?: boolean;
    linked?: boolean;
  }
) {
  const v = {
    ...jv(101, type, type === "Purchase" ? "118" : "100"),
    ...voucher(101, type, type === "Purchase" ? "118" : "100", { optional: !!scenario.optional }),
  };
  const extra: NonNullable<RenderPageOptions["api"]> = (api) => {
    api.get("/api/vouchers/:id", scenario.missing ? respond(404, { message: "gone" }) : v);
    api.get("/api/vouchers/:id/view-entries", {
      entries: scenario.entries,
      purchaseOrder: scenario.purchaseOrder,
    });
    api.get("/api/stock-transfers/by-voucher/:id/revisions", []);
    api.get("/api/suppliers/:id/balance", { balance: "500" });
    defined(ledgerBalances({ 2: "700", 3: "300" }), "ledgerBalances({ 2: '700', 3: '300' })")(api);
  };
  return renderPage(journal ? <TransactionJournal /> : <Daybook user={ADMIN} />, {
    route: journal
      ? "/transaction-journal"
      : scenario.linked
        ? "/daybook?tab=transactions&viewVoucherId=101&companyId=4"
        : "/daybook",
    company: { id: 4, name: "GC Lshi" },
    api: journal
      ? journalApi({ vouchers: [v], total: 1, page: 1, totalPages: 1, companies: [], summary: [] }, extra)
      : daybookApi(page([v]), extra),
  });
}

async function open(view: ReturnType<typeof setup>) {
  await view.user.click((await screen.findAllByTitle("View detail"))[0]);
  return screen.findByRole("dialog", { name: "Voucher Details" });
}

// Read the dialog afresh: the loading dialog is replaced by a new element once details arrive.
const dialogText = () => screen.getByRole("dialog", { name: "Voucher Details" }).textContent;

describe("All Daybook uses the standard voucher details", () => {
  beforeEach(() => {
    sessionStorage.clear();
    window.history.replaceState(null, "");
  });

  it.each(cases)("matches Daybook's displayed content for $type", async (scenario) => {
    const normal = setup(scenario.type, false, scenario);
    await open(normal);
    await waitFor(() => expect(dialogText()).toContain(scenario.marker));
    const expected = dialogText();
    normal.unmount();

    const journal = setup(scenario.type, true, scenario);
    await open(journal);
    await waitFor(() => expect(dialogText()).toContain(scenario.marker));
    await waitFor(() => expect(dialogText()).toBe(expected));
    expect(journal.writes()).toEqual([]);
    expect(journal.api.callsTo("GET", "/api/global/transactions/:id/view-entries")).toHaveLength(0);
  });

  it("opens and closes the linked voucher on the owning Daybook", async () => {
    const view = setup("Journal", false, { entries: legs, linked: true });
    await screen.findByText("Customer Ledger");
    const dialog = screen.getByRole("dialog", { name: "Voucher Details" });
    await view.user.click(within(dialog).getByTestId("button-close-view-dialog"));
    expect(view.path()).toBe("/daybook?tab=transactions");
    expect(screen.queryByRole("dialog", { name: "Voucher Details" })).not.toBeInTheDocument();
  });

  it("shows a readable error and no editor if the normal voucher request fails", async () => {
    const dialog = await open(setup("Journal", true, { entries: [], missing: true }));
    expect(await within(dialog).findByText("Could not load voucher details.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Edit" })).toBeNull();
  });
});
