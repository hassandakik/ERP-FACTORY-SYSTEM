/**
 * POS Customers (client/src/pages/pos/POSCustomers.tsx): the customer list with
 * receivable totals, the create dialog and the statement dialog.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import POSCustomers from "@/pages/pos/POSCustomers";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const CUSTOMERS = [
  { id: 1, legalName: "Ahmed Traders", phone: "+260 97 111", balance: 150, balanceSide: "Dr" },
  { id: 2, legalName: "Bella Shop", phone: null, balance: 40.5, balanceSide: "Dr" },
  { id: 3, legalName: "Coast Kiosk", phone: null, balance: 20, balanceSide: "Cr" },
];

function openCustomers(options: RenderPageOptions = {}) {
  return renderPage(<POSCustomers />, {
    ...options,
    user: { canAccessCustomers: true, ...options.user },
    api: (api) => {
      api.get("/api/pos/customers", CUSTOMERS);
      options.api?.(api);
    },
  });
}

async function keepOnly(page: ReturnType<typeof openCustomers>, testId: string, dialogName: string, value: string) {
  await page.user.click(screen.getByTestId(testId));
  const picker = await screen.findByRole("dialog", { name: dialogName });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(picker).getByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

describe("POS customers", () => {
  it("lists customers and totals only debit balances as receivables", async () => {
    openCustomers();
    expect(await screen.findByTestId("row-customer-1")).toHaveTextContent("Ahmed Traders");
    expect(screen.getByTestId("text-total-customers")).toHaveTextContent("3");
    // 150 + 40.50 (Dr); the 20 credit balance is not a receivable.
    expect(screen.getByTestId("text-total-receivables")).toHaveTextContent("190.50");
    expect(screen.getByTestId("badge-balance-side-3")).toHaveTextContent("Cr");
  });

  it("shows skeletons while loading", () => {
    openCustomers({ api: (api) => api.get("/api/pos/customers", () => new Promise(() => undefined)) });
    expect(screen.queryByTestId("text-total-customers")).toBeNull();
    expect(screen.queryByTestId("row-customer-1")).toBeNull();
  });

  it("explains an empty list", async () => {
    openCustomers({ api: (api) => api.get("/api/pos/customers", []) });
    expect(await screen.findByText("No customers yet")).toBeInTheDocument();
    expect(screen.getByTestId("text-total-customers")).toHaveTextContent("0");
  });

  it("offers a retry when the list fails to load", async () => {
    const page = openCustomers({ api: (api) => api.get("/api/pos/customers", respond(500, { message: "down" })) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    page.api.get("/api/pos/customers", CUSTOMERS);
    await page.user.click(retry);
    expect(await screen.findByTestId("row-customer-2")).toBeInTheDocument();
  });

  it("filters by name and reports no matches", async () => {
    const page = openCustomers();
    await screen.findByTestId("row-customer-1");
    await page.user.type(screen.getByTestId("input-search-customers"), "bella");
    expect(screen.getByTestId("row-customer-2")).toBeInTheDocument();
    expect(screen.queryByTestId("row-customer-1")).toBeNull();
    await page.user.type(screen.getByTestId("input-search-customers"), "zzz");
    expect(screen.getByText("No customers found")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-reset-filters"));
    expect(screen.getByTestId("row-customer-3")).toBeInTheDocument();
  });

  it("filters the complete customer directory without changing company totals", async () => {
    const page = openCustomers();
    await screen.findByTestId("row-customer-1");
    expect(screen.getByTestId("pos-customers-mobile-name")).toBeInTheDocument();
    await keepOnly(page, "pos-customers-desktop-name", "Customer Name column filter", "Bella Shop");
    expect(screen.queryByTestId("row-customer-1")).toBeNull();
    expect(screen.getByTestId("row-customer-2")).toBeInTheDocument();
    expect(screen.getByTestId("text-total-customers")).toHaveTextContent("3");
    expect(screen.getByTestId("text-total-receivables")).toHaveTextContent("190.50");
  });

  it("creates a customer with an opening balance, sending the exact request", async () => {
    const page = openCustomers({ api: (api) => api.post("/api/pos/customers", respond(201, { id: 9 })) });
    await page.user.click(await screen.findByTestId("button-create-customer"));
    const dialog = await screen.findByRole("dialog", { name: "Add Customer" });
    await page.user.type(within(dialog).getByTestId("input-legal-name"), "Delta Stores");
    await page.user.type(within(dialog).getByTestId("input-phone"), "+260 96 222");
    await page.user.clear(within(dialog).getByTestId("input-opening-balance"));
    await page.user.type(within(dialog).getByTestId("input-opening-balance"), "75");
    await page.user.click(within(dialog).getByTestId("select-balance-side"));
    await page.user.click(await screen.findByRole("option", { name: "Cr (Credit)" }));
    await page.user.click(within(dialog).getByTestId("button-submit-customer"));

    await waitFor(() => expect(page.sent("POST", "/api/pos/customers")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/customers")[0]).toEqual({
      legalName: "Delta Stores",
      phone: "+260 96 222",
      openingBalance: "75",
      openingBalanceSide: "Cr",
    });
    expect(await screen.findByText("Customer created successfully")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("requires a name and sends nothing without one", async () => {
    const page = openCustomers();
    await page.user.click(await screen.findByTestId("button-create-customer"));
    const dialog = await screen.findByRole("dialog", { name: "Add Customer" });
    await page.user.click(within(dialog).getByTestId("input-legal-name"));
    await page.user.tab();
    expect(await within(dialog).findByText("Customer name is required")).toBeInTheDocument();
    expect(within(dialog).getByTestId("button-submit-customer")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("reports a refused create", async () => {
    const page = openCustomers({
      api: (api) => api.post("/api/pos/customers", respond(409, { message: "Customer already exists" })),
    });
    await page.user.click(await screen.findByTestId("button-create-customer"));
    const dialog = await screen.findByRole("dialog", { name: "Add Customer" });
    await page.user.type(within(dialog).getByTestId("input-legal-name"), "Ahmed Traders");
    await page.user.click(within(dialog).getByTestId("button-submit-customer"));
    expect(await screen.findByText("Customer already exists")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Add Customer" })).toBeInTheDocument();
  });

  it("hides opening balances from POS cashiers", async () => {
    const page = openCustomers({ role: "POS" });
    await page.user.click(await screen.findByTestId("button-create-customer"));
    const dialog = await screen.findByRole("dialog", { name: "Add Customer" });
    expect(within(dialog).queryByTestId("input-opening-balance")).toBeNull();
    expect(within(dialog).getByTestId("input-legal-name")).toBeInTheDocument();
  });

  it.each([
    ["View Only", {}],
    ["POS", { posViewOnly: true }],
    ["Normal User", { canAccessCustomers: false }],
  ])("does not offer New Customer to %s %o", async (role, user) => {
    openCustomers({ role, user });
    await screen.findByTestId("row-customer-1");
    expect(screen.queryByTestId("button-create-customer")).toBeNull();
  });

  it("opens a statement with opening, running and closing balances", async () => {
    const page = openCustomers({
      api: (api) =>
        api.get("/api/pos/customers/:id/transactions", [
          { id: 1, voucherDate: "2026-11-02", narration: "Sale SV-2", debitAmount: "100", creditAmount: "0" },
          { id: 2, voucherDate: "2026-11-01", narration: "Sale SV-1", debitAmount: "80", creditAmount: "0" },
          { id: 3, voucherDate: "2026-11-03", narration: "Receipt", debitAmount: "0", creditAmount: "60" },
        ]),
    });
    await page.user.click(await screen.findByTestId("row-customer-1"));
    const dialog = await screen.findByRole("dialog", { name: "Ahmed Traders" });
    // Closing 150 = opening + 180 − 60, so the opening balance is 30.
    const opening = await within(dialog).findByText("Opening Balance");
    expect(opening.closest("tr")).toHaveTextContent(/\$ 30$/);
    // Rows run oldest first: 30 + 80 = 110, + 100 = 210, − 60 = 150.
    expect(within(dialog).getByText("Sale SV-1").closest("tr")).toHaveTextContent(/\$ 110Dr$/);
    expect(within(dialog).getByText("Receipt").closest("tr")).toHaveTextContent(/\$ 150Dr$/);
    const totals = defined(within(dialog).getByText("Total").closest("tr"), "...log).getByText('Total').closest('tr')");
    expect(totals).toHaveTextContent(/Total\$ 180\$ 60\$ 150/);
    expect(page.api.callsTo("GET", "/api/pos/customers/1/transactions")).toHaveLength(1);
  });

  it("filters the on-screen statement after computing running balances and leaves the full print copy intact", async () => {
    const page = openCustomers({
      api: (api) =>
        api.get("/api/pos/customers/:id/transactions", [
          { entryId: 1, voucherDate: "2026-11-01", narration: "Sale SV-1", debitAmount: "80", creditAmount: "0" },
          { entryId: 2, voucherDate: "2026-11-02", narration: "Sale SV-2", debitAmount: "100", creditAmount: "0" },
          { entryId: 3, voucherDate: "2026-11-03", narration: "Receipt", debitAmount: "0", creditAmount: "60" },
        ]),
    });
    await page.user.click(await screen.findByTestId("row-customer-1"));
    const statement = await screen.findByRole("dialog", { name: "Ahmed Traders" });
    expect(within(statement).getByTestId("pos-customer-statement-mobile-description")).toBeInTheDocument();
    await keepOnly(page, "pos-customer-statement-desktop-description", "Description column filter", "Receipt");
    expect(within(statement).queryByText("Sale SV-1")).toBeNull();
    expect(within(statement).getByText("Receipt").closest("tr")).toHaveTextContent(/\$ 150Dr$/);
    expect(within(statement).getByText("Total").closest("tr")).toHaveTextContent(/Total\$ 180\$ 60\$ 150/);
    expect(screen.getAllByText("Sale SV-1")).toHaveLength(1);
  });

  it("marks a balance the shop owes as Cr and closes the statement", async () => {
    const page = openCustomers({
      api: (api) =>
        api.get("/api/pos/customers/:id/transactions", [
          { entryId: 1, voucherDate: "2026-11-01", voucherDescription: "Deposit", creditAmount: "50" },
          { entryId: 2, voucherDate: "2026-11-02", voucherType: "Sales", debitAmount: "30" },
          { entryId: 3, voucherDate: "", debitAmount: "0", creditAmount: "0" },
        ]),
    });
    await page.user.click(await screen.findByTestId("row-customer-3"));
    const statement = await screen.findByRole("dialog", { name: "Coast Kiosk" });
    // Closing 20 Cr = opening + 30 − 50, so there is no opening balance to show.
    expect((await within(statement).findByText("Deposit")).closest("tr")).toHaveTextContent(/\$ 50\$ 50Cr$/);
    expect(within(statement).getByText("Sales").closest("tr")).toHaveTextContent(/\$ 20Cr$/);
    expect(within(statement).queryByText("Opening Balance")).toBeNull();
    expect(within(statement).getByText("Total").closest("tr")).toHaveTextContent(/\$ 20Cr$/);
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
