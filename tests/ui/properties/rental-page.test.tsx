/** The unit directory itself: totals, notes, monthly runs, the linked-rental unlink, phones and the payments log. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import RentalPaymentsLog from "@/pages/properties/RentalPaymentsLog";
import { answer, fill } from "../pageControls";
import { renderPage, respond } from "../pageHarness";
import { emulateViewport } from "../viewport";
import { ERP, FACTORY, PROPERTIES, contract, openRentals, unit } from "./rentalPage";

describe("the unit directory", () => {
  it("explains a load failure and retries", async () => {
    const replies = [respond(500), [unit(1, "A1")]];
    const { page } = openRentals({ api: (api) => api.get(`${PROPERTIES}/units`, () => replies.shift()) });
    expect(await screen.findByText("Could not load rental units")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Tenant 1")).toBeInTheDocument();
  });

  it("invites the first unit", async () => {
    openRentals({ units: [] });
    expect(await screen.findByText(/No .*(units|warehouses)/i)).toBeInTheDocument();
  });

  it("edits a contract note in place", async () => {
    const { page } = openRentals({
      units: [unit(1, "A1", { contract: contract(1, { notes: "Old note" }) })],
      api: (api) => api.patch(`${PROPERTIES}/contracts/1/note`, respond(409, { message: "Contract ended" })),
    });
    await page.user.click(await screen.findByText("Old note"));
    const note = screen.getByPlaceholderText("Add a note…");
    fill(note, "New note");
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Contract ended")).toBeInTheDocument();
    page.api.patch(`${PROPERTIES}/contracts/1/note`, { ok: true });
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Note saved")).toBeInTheDocument();
    expect(page.sent("PATCH", `${PROPERTIES}/contracts/1/note`)[1]).toMatchObject({ notes: "New note" });
    await page.user.click(screen.getByText("Old note"));
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByPlaceholderText("Add a note…")).toBeNull();
  });

  it("runs the monthly update and says when it was refused", async () => {
    const { page } = openRentals({
      api: (api) => api.post(`${PROPERTIES}/run-monthly`, respond(500, { message: "Posting is locked" })),
    });
    const run = await screen.findByRole("button", { name: "Run Monthly Update" });
    await page.user.click(run);
    expect(await screen.findByText("Posting is locked")).toBeInTheDocument();
    page.api.post(`${PROPERTIES}/run-monthly`, { ok: true, asOf: "2026-03-01" });
    await page.user.click(run);
    expect(await screen.findByText("Monthly ledger updated")).toBeInTheDocument();
    expect(page.sent("POST", `${PROPERTIES}/run-monthly`)).toHaveLength(2);
  });

  it("selects every tenant from the phone menu", async () => {
    emulateViewport(390);
    const { page } = openRentals({ role: "Owner" });
    expect(await screen.findByTestId("card-unit-1")).toHaveTextContent("Tenant 1");
    const menu = async (item: string) => {
      await page.user.click(screen.getByTestId("button-properties-rental-warehouses-actions"));
      await page.user.click(await screen.findByRole("menuitem", { name: item }));
    };
    await menu("Select all");
    expect(await screen.findByRole("button", { name: "Pay Selected (1)" })).toBeInTheDocument();
    await menu("Clear selection");
    await waitFor(() => expect(screen.queryByRole("button", { name: /Pay Selected/ })).toBeNull());
    await menu("Run Monthly Update");
    expect(await screen.findByText("Monthly ledger updated")).toBeInTheDocument();
    page.api.post(`${PROPERTIES}/accruals/post-due`, {
      accrued: 3,
      scheduledPaymentsPosted: 1,
      scheduledPaymentsFailed: 1,
      skipped: [{}],
    });
    await menu("Post due accruals now");
    expect(await screen.findByText("Some scheduled rent payments failed")).toBeInTheDocument();
    expect(screen.getByText(/Rows accrued: 3; scheduled payments posted: 1; failed: 1/)).toBeInTheDocument();
  });

  it("puts each unit's balance on its phone card", async () => {
    emulateViewport(390);
    const { page } = openRentals({
      units: [
        unit(1, "A1", { outstanding: 120 }),
        unit(2, "A2", { outstanding: 0, prepaidCredit: 40 }),
        unit(3, "A3", { outstanding: 0 }),
        unit(4, "A4", { contract: null }),
      ],
      api: (api) => api.delete(`${PROPERTIES}/units/4`, respond(204)),
    });
    expect(await screen.findByTestId("card-unit-1")).toHaveTextContent(/To collect.*\$120/);
    expect(screen.getByTestId("card-unit-2")).toHaveTextContent(/Owed to tenant.*\$40/);
    expect(screen.getByTestId("card-unit-3")).toHaveTextContent(/Outstanding.*\$0/);
    await page.user.click(screen.getByRole("button", { name: "Delete unit A4" }));
    await answer(page, "Delete Unit");
    expect(await screen.findByText("Unit deleted")).toBeInTheDocument();
    await page.user.click(within(screen.getByTestId("card-unit-1")).getByRole("checkbox"));
    expect(await screen.findByRole("button", { name: "Pay Selected (1)" })).toBeInTheDocument();
  });

  it("shows the live ledger balances to Hassan Properties, not contract receipts", async () => {
    openRentals({
      role: "Developer",
      company: { id: 13, code: "HP", specialRules: { properties_rent_history: true } },
      api: (api) => {
        api.get(`${PROPERTIES}/payments`, ({ query }) =>
          query.get("view") === "warehouse-balance-summary" ? { rentAndCashBalance: 123400, depositBalance: 60000 } : []
        );
        api.get("/api/accounts/all-ledger", [
          { id: 969, code: "W", name: "Taken" },
          { id: 861, code: "D", name: "Deposits" },
          { id: 4134, code: "A", name: "Ali" },
        ]);
        api.get("/api/accounts/ledger/969/transactions", { transactions: [{ debitAmount: "100.00" }] });
        api.get("/api/accounts/ledger/861/transactions", { transactions: [{ creditAmount: "600.00" }] });
        api.get("/api/accounts/ledger/4134/transactions", { transactions: [{ debitAmount: "50.25" }] });
      },
    });
    expect(await screen.findByText("RENT + CASH BALANCES")).toBeInTheDocument();
    expect(await screen.findByText("$1,234")).toBeInTheDocument();
    const note = await screen.findByTestId("properties-rent-account-balance-explanation");
    expect(note).toHaveTextContent("$750.25");
  });

  it("pays ERP's Total Paid tile from the rent expense ledger", async () => {
    openRentals({
      module: "ERP",
      company: { id: 1, specialRules: { linked_shop_rent: true } },
      api: (api) => api.get("/api/reports/ledger-monthly-summary/1007", { grandTotal: { closingBalance: -4321 } }),
    });
    expect(await screen.findByText("$4,321")).toBeInTheDocument();
  });
});

describe("unlinking the shared shop rentals", () => {
  const rental = {
    contractId: 2,
    unitNumber: "S2",
    tenantName: "Hadi",
    monthlyRent: "100.00",
    expected: "300.00",
    paid: "250.00",
    outstanding: "50.00",
  };
  const CONTROL = `${ERP}/linked-rent-control`;
  const shared = [unit(2, "S2", { unitType: "SHOP", isShared: true })];

  it("sends the reviewed plan and re-reads it when refused", async () => {
    const replies = [respond(409, { message: "Statements changed" }), { ok: true }];
    let plan = 0;
    const { page } = openRentals({
      module: "ERP",
      company: { specialRules: { linked_shop_rent: true } },
      units: shared,
      api: (api) => {
        api.get(CONTROL, () => ({
          unlinkPreview: { canApply: true, planHash: `plan-${(plan += 1)}`, asOf: "2026-03-01", contracts: [rental] },
        }));
        api.post(`${CONTROL}/unlink`, () => replies.shift());
      },
    });
    await page.user.click(await screen.findByRole("button", { name: "Unlink & Keep History" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText("Statement date: 2026-03-01")).toBeInTheDocument();
    expect(dialog.getByText("$50.00")).toBeInTheDocument();
    const confirm = dialog.getByRole("button", { name: "Confirm Unlink & Keep History" });
    await page.user.click(confirm);
    expect(await screen.findByText("Statements changed")).toBeInTheDocument();
    await waitFor(() => expect(confirm).toBeEnabled());
    await page.user.click(confirm);
    expect(await screen.findByText("Rentals unlinked")).toBeInTheDocument();
    expect(page.sent("POST", `${CONTROL}/unlink`)).toEqual([
      expect.objectContaining({ confirm: true, planHash: "plan-1" }),
      expect.objectContaining({ confirm: true, planHash: "plan-2" }),
    ]);
  });

  it("cannot be confirmed when the evidence does not match", async () => {
    const { page } = openRentals({
      module: "ERP",
      company: { specialRules: { linked_shop_rent: true } },
      units: shared,
      api: (api) =>
        api.get(CONTROL, { unlinkPreview: { canApply: false, reason: "Vouchers do not match", contracts: [] } }),
    });
    await page.user.click(await screen.findByRole("button", { name: "Unlink & Keep History" }));
    expect(await screen.findByText("Vouchers do not match")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm Unlink & Keep History" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the payments log", () => {
  const row = {
    id: 5,
    paymentDate: "2026-02-05",
    amount: "200.00",
    forYear: 2026,
    forMonth: 2,
    notes: null,
    contractId: 1,
    unitId: 1,
    currency: "USD",
    cashAccountId: 3,
    voucherId: 900,
    tenantName: "Tenant 1",
    unitNumber: "S1",
    locationGroup: "Market",
    unitType: "SHOP",
  };

  it("deletes a payment once it is confirmed", async () => {
    const replies = [respond(409, { message: "Period is closed" }), { ok: true }];
    const page = renderPage(<RentalPaymentsLog rentalModule="FACTORY" testIdPrefix="t" />, {
      company: { companyType: "factory" },
      api: (api) => {
        api.get(`${FACTORY}/payments`, [row]);
        api.delete(`${FACTORY}/payments/5`, () => replies.shift());
      },
    });
    for (const outcome of ["Period is closed", "Payment deleted"]) {
      await page.user.click(await screen.findByRole("button", { name: /Delete/ }));
      await answer(page, "Yes, Delete Payment");
      expect(await screen.findByText(outcome)).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    }
    expect(page.sent("DELETE", `${FACTORY}/payments/5`)).toHaveLength(2);
  });

  it("shows no totals when the history could not be read", async () => {
    renderPage(<RentalPaymentsLog rentalModule="ERP" testIdPrefix="t" />, {
      company: { companyType: "erp" },
      api: (api) => api.get(`${ERP}/payments`, respond(500)),
    });
    expect(await screen.findByText(/Could not retrieve the complete payment history/)).toBeInTheDocument();
    expect(screen.getByTestId("stat-t-total-amount")).toHaveTextContent("Unavailable");
  });
});
