/**
 * Factory invoice detail charges on a finalized invoice: add (all fields
 * required, nothing sent until then), edit an amount, link a ledger account,
 * delete after confirmation and relink missing ledger entries, each with one
 * exact request.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { openDetail } from "./invoiceDetailPage";

const CHARGES = "/api/factory/customer-orders/77/charges";

describe("Factory invoice detail charges", () => {
  it("adds a charge once name, amount and ledger account are given", async () => {
    const page = openDetail({ api: (api) => api.post(CHARGES, { id: 13 }) });
    await page.user.click(await screen.findByTestId("button-add-charge"));
    const save = screen.getByTestId("button-save-new-charge");
    expect(save).toBeDisabled();
    await page.user.type(screen.getByTestId("input-new-charge-name"), " Port fees ");
    await page.user.type(screen.getByTestId("input-new-charge-amount"), "75.25");
    expect(save).toBeDisabled();
    await page.user.click(screen.getByTestId("select-new-charge-type"));
    await page.user.click(await screen.findByRole("option", { name: "Clearance" }));
    await page.user.click(screen.getByTestId("select-new-charge-ledger"));
    await page.user.click(await screen.findByRole("option", { name: "Clearance Expense" }));
    await page.user.click(save);
    expect(await screen.findByText("Accounting voucher posted.")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      {
        method: "POST",
        path: CHARGES,
        body: { name: "Port fees", amount: 75.25, chargeType: "CLEARANCE", ledgerAccountId: 10 },
      },
    ]);
    await waitFor(() => expect(screen.queryByTestId("input-new-charge-name")).toBeNull());
  });

  it("sends nothing for a zero amount and closes the form on cancel", async () => {
    const page = openDetail();
    await page.user.click(await screen.findByTestId("button-add-charge"));
    await page.user.type(screen.getByTestId("input-new-charge-name"), "Port fees");
    await page.user.type(screen.getByTestId("input-new-charge-amount"), "0");
    await page.user.click(screen.getByTestId("select-new-charge-ledger"));
    await page.user.click(await screen.findByRole("option", { name: "Freight Expense" }));
    await page.user.click(screen.getByTestId("button-save-new-charge"));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-cancel-new-charge"));
    expect(screen.getByTestId("button-add-charge")).toBeInTheDocument();
  });

  it("shows the server's reason when a charge cannot be added", async () => {
    const page = openDetail({ api: (api) => api.post(CHARGES, respond(400, { message: "Account is closed" })) });
    await page.user.click(await screen.findByTestId("button-add-charge"));
    await page.user.type(screen.getByTestId("input-new-charge-name"), "Port fees");
    await page.user.type(screen.getByTestId("input-new-charge-amount"), "10");
    await page.user.click(screen.getByTestId("select-new-charge-ledger"));
    await page.user.click(await screen.findByRole("option", { name: "Freight Expense" }));
    await page.user.click(screen.getByTestId("button-save-new-charge"));
    expect(await screen.findByText("Account is closed")).toBeInTheDocument();
  });

  it("edits a posted charge's amount", async () => {
    const page = openDetail({ api: (api) => api.patch(`${CHARGES}/:id`, { ok: true }) });
    await page.user.click(await screen.findByTestId("button-edit-charge-amount-11"));
    const input = screen.getByTestId("input-charge-amount-11");
    expect(input).toHaveValue("30");
    await page.user.clear(input);
    await page.user.type(input, "35.5");
    await page.user.click(screen.getByTestId("button-save-charge-amount-11"));
    expect(await screen.findByText("Charge amount updated")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "PATCH", path: `${CHARGES}/11`, body: { amount: 35.5 } }]);
  });

  it("cancels an amount edit with Escape", async () => {
    const page = openDetail();
    await page.user.click(await screen.findByTestId("button-edit-charge-amount-11"));
    await page.user.type(screen.getByTestId("input-charge-amount-11"), "9{Escape}");
    expect(screen.getByTestId("text-charge-amount-11")).toHaveTextContent("30");
    expect(page.writes()).toEqual([]);
  });

  it("links an unposted charge to a ledger account", async () => {
    const page = openDetail({ api: (api) => api.patch(`${CHARGES}/:id`, { ok: true }) });
    await page.user.click(await screen.findByTestId("button-edit-charge-ledger-12"));
    await page.user.click(screen.getByTestId("select-charge-ledger-12"));
    await page.user.click(await screen.findByRole("option", { name: "Clearance Expense" }));
    expect(await screen.findByText("Ledger account updated")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "PATCH", path: `${CHARGES}/12`, body: { ledgerAccountId: 10 } }]);
  });

  it("deletes a charge after confirmation", async () => {
    const page = openDetail({ api: (api) => api.delete(`${CHARGES}/:id`, { ok: true }) });
    await page.user.click(await screen.findByRole("button", { name: "Delete charge: Clearance" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Delete charge?");
    expect(confirm).toHaveTextContent("20.5");
    await page.user.click(within(confirm).getByRole("button", { name: "Delete charge" }));
    expect(await screen.findByText("Charge deleted")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "DELETE", path: `${CHARGES}/12`, body: undefined }]);
  });

  it("relinks charges that have no ledger entry", async () => {
    const page = openDetail({
      api: (api) => api.post(`${CHARGES}/relink-vouchers`, { linked: 0, message: "Nothing needed linking" }),
    });
    await page.user.click(await screen.findByTestId("button-relink-charge-vouchers"));
    expect(await screen.findByText("Nothing to relink")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "POST", path: `${CHARGES}/relink-vouchers`, body: {} }]);
  });
});
