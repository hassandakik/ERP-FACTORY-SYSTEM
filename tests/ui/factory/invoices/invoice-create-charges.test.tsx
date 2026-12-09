/**
 * Factory Invoice Create charges: freight needs only an amount, other charges
 * need a name and a ledger account (nothing is sent until they are given), and
 * each add / remove / relink sends one exact request.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { FILLED, draft, openCreate, startDraft } from "./invoiceCreatePage";

const CHARGES = "/api/factory/customer-orders/55/charges";

describe("Factory invoice create charges", () => {
  it("adds a freight charge with only an amount", async () => {
    const page = openCreate({ api: (api) => api.post(CHARGES, { id: 33 }) });
    await startDraft(page);
    const add = screen.getByRole("button", { name: "Add Charge" });
    expect(add).toBeDisabled();
    await page.user.type(screen.getByTestId("input-charge-amount"), "250.75");
    await page.user.click(add);
    expect(await screen.findByText("Charge added")).toBeInTheDocument();
    expect(page.sent("POST", CHARGES)).toEqual([{ name: "Freight", amount: 250.75, chargeType: "FREIGHT" }]);
    await waitFor(() => expect(screen.getByTestId("input-charge-amount")).toHaveValue(null));
  });

  it("requires a ledger account and a name for other charges", async () => {
    const page = openCreate({ api: (api) => api.post(CHARGES, { id: 34, warning: "Ledger period closed" }) });
    await startDraft(page);
    await page.user.click(screen.getByRole("combobox", { name: "Type" }));
    await page.user.click(await screen.findByRole("option", { name: "Other" }));
    expect(screen.getByText("A ledger account is required so the charge posts to accounting.")).toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-charge-amount"), "40");
    const add = screen.getByRole("button", { name: "Add Charge" });
    expect(add).toBeDisabled();

    await page.user.click(screen.getByTestId("select-charge-ledger-account"));
    await page.user.click(await screen.findByRole("option", { name: "Clearance Income" }));
    expect(add).toBeEnabled();
    // A blank name sends nothing.
    await page.user.click(add);
    expect(page.sent("POST", CHARGES)).toEqual([]);

    await page.user.type(screen.getByTestId("input-charge-name"), " Clearance ");
    await page.user.click(add);
    expect(await screen.findByText("Charge added — ledger entry skipped")).toBeInTheDocument();
    expect(page.sent("POST", CHARGES)).toEqual([
      { name: "Clearance", amount: 40, chargeType: "OTHER", ledgerAccountId: 40 },
    ]);
  });

  it("removes a charge", async () => {
    const page = openCreate({
      detail: FILLED,
      confirmHost: true,
      api: (api) => api.delete(`${CHARGES}/:id`, { ok: true }),
    });
    await startDraft(page);
    await screen.findByTestId("row-charge-32");
    await page.user.click(screen.getByTestId("button-remove-charge-32"));
    expect(page.api.callsTo("DELETE", `${CHARGES}/:id`)).toHaveLength(0);
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    expect(await screen.findByText("Charge removed")).toBeInTheDocument();
    expect(page.writes().slice(1)).toEqual([{ method: "DELETE", path: `${CHARGES}/32`, body: undefined }]);
  });

  it("relinks ledger entries for charges of a finalized invoice", async () => {
    const page = openCreate({
      route: "/factory/sales/new?orderId=55",
      detail: draft({ ...FILLED, status: "FINALIZED" }),
      api: (api) => api.post(`${CHARGES}/relink-vouchers`, { linked: 1, message: "1 charge linked" }),
    });
    await page.user.click(await screen.findByTestId("button-relink-charge-vouchers"));
    expect(await screen.findByText("Ledger entries created")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "POST", path: `${CHARGES}/relink-vouchers`, body: {} }]);
  });

  it("cancels finalizing from the phone action bar without sending anything", async () => {
    const page = openCreate({ detail: FILLED });
    await startDraft(page);
    await page.user.click(await screen.findByTestId("button-finalize-mobile"));
    const dialog = await screen.findByRole("dialog", { name: "Finalize Invoice" });
    await page.user.click(within(dialog).getByTestId("button-cancel-finalize"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes().slice(1)).toEqual([]);
  });
});
