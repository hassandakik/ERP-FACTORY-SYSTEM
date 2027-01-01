/** Transporters: adding one, its statement, charges, payments and deleted entries. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import FactoryTransporters from "@/pages/factory/transporters/FactoryTransporters";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const URL = "/api/factory/transporters";
const ROW = { id: 4, companyId: 1, name: "Rapid", phone: "70 111", totalCharged: 100, totalPaid: 30, outstanding: 70 };
const DETAIL = {
  ...ROW,
  transactions: [
    { id: 1, txType: "charge", amount: "100", txDate: "2026-01-02", description: "Offload", runningBalance: 100 },
    { id: 2, txType: "payment", amount: "130", txDate: "2026-01-09", runningBalance: -30 },
    { id: 3, txType: "charge", amount: "30", txDate: "2026-01-10", runningBalance: 0 },
  ],
};
const ACCOUNTS = [
  { id: 11, name: "Freight", accountType: "Direct Expense" },
  { id: 12, name: "Main Cash", accountType: "Cash" },
  { id: 13, name: "Sales", accountType: "Income" },
];
const open = (options: RenderPageOptions = {}) =>
  renderPage(<FactoryTransporters />, {
    appMode: "factory",
    ...options,
    api: (api) => {
      api.get(URL, [ROW]).get(`${URL}/4`, DETAIL).get("/api/factory/transporter-accounts", ACCOUNTS);
      options.api?.(api);
    },
  });
type Page = ReturnType<typeof open>;
const openStatement = async (page: Page) => page.user.click(await screen.findByTestId("row-transporter-4"));
async function pickAccount(page: Page, label: RegExp, options: string[]) {
  await page.user.click(screen.getByRole("combobox", { name: label }));
  const found = await screen.findAllByRole("option");
  expect(found.map((option) => option.textContent)).toEqual(options);
  await page.user.click(found[0]);
}

describe("Transporters", () => {
  it("adds a transporter, keeping the form when it is refused", async () => {
    let answer: object = respond(409, { message: "Name already used" });
    const page = open({ api: (api) => api.post(URL, () => answer) });
    await page.user.click(await screen.findByTestId("button-add-transporter"));
    await page.user.type(await screen.findByTestId("input-transporter-name"), "Swift");
    await page.user.type(screen.getByTestId("input-transporter-phone"), "71 222");
    await page.user.click(screen.getByTestId("button-create-transporter"));
    expect(await screen.findByText("Name already used")).toBeInTheDocument();
    answer = { id: 5 };
    await page.user.click(screen.getByTestId("button-create-transporter"));
    expect(await screen.findByText("Transporter created")).toBeInTheDocument();
    expect(page.sent("POST", URL).at(-1)).toEqual({ name: "Swift", phone: "71 222", notes: "" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.user.click(screen.getByTestId("button-add-transporter"));
    await page.user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("records a charge against an expense account and a payment from cash", async () => {
    let answer: object = respond(400, { message: "Period is closed" });
    const page = open({
      api: (api) => api.post(`${URL}/4/charges`, () => answer).post(`${URL}/4/payments`, () => answer),
    });
    await openStatement(page);
    await page.user.click(await screen.findByTestId("button-record-charge"));
    fireEvent.change(screen.getByLabelText("Amount ($)"), { target: { value: "55" } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-02-01" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "BL 9" } });
    expect(screen.getByTestId("button-save-charge")).toBeDisabled();
    await pickAccount(page, /expense account/i, ["Freight"]);
    await page.user.click(screen.getByTestId("button-save-charge"));
    expect(await screen.findByText("Period is closed")).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-save-charge"));
    expect(await screen.findByText("Charge recorded")).toBeInTheDocument();
    expect(page.sent("POST", `${URL}/4/charges`).at(-1)).toEqual({
      amount: "55",
      txDate: "2026-02-01",
      description: "BL 9",
      expenseAccountId: 11,
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    answer = respond(400, { message: "Not enough cash" });
    fireEvent.click(screen.getByTestId("button-record-payment"));
    fireEvent.change(await screen.findByLabelText("Amount ($)"), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-02-03" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "January" } });
    await pickAccount(page, /bank account/i, ["Main Cash"]);
    await page.user.click(screen.getByTestId("button-save-payment"));
    expect(await screen.findByText("Not enough cash")).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-save-payment"));
    expect(await screen.findByText("Payment recorded")).toBeInTheDocument();
    expect(page.sent("POST", `${URL}/4/payments`).at(-1)).toMatchObject({ amount: "20", cashAccountId: 12 });
  }, 20_000);

  it("deletes an entry only after confirming", async () => {
    let answer: object = respond(500, { message: "Voucher is locked" });
    const page = open({ api: (api) => api.delete(`${URL}/4/transactions/2`, () => answer) });
    await openStatement(page);
    const remove = await screen.findByTestId("button-delete-tx-2");
    await page.user.click(remove);
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(remove);
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /Delete/ }));
    expect(await screen.findByText("Voucher is locked")).toBeInTheDocument();
    answer = {};
    await page.user.click(remove);
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /Delete/ }));
    expect(await screen.findByText("Entry deleted")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-back-transporters"));
    expect(await screen.findByText("TOTAL TRANSPORTERS")).toBeInTheDocument();
  });

  it("offers a retry when a statement cannot be loaded, and only shows it to a viewer", async () => {
    let answer: object = respond(500, { message: "Database is down" });
    const page = open({ role: "View Only", api: (api) => api.get(`${URL}/4`, () => answer) });
    await openStatement(page);
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    answer = { ...DETAIL, phone: undefined, transactions: [], outstanding: 0 };
    await page.user.click(retry);
    expect(await screen.findByText(/No transactions yet/)).toBeInTheDocument();
    expect(screen.queryByTestId("button-record-charge")).toBeNull();
  });

  it("offers a retry when the directory cannot be loaded, and says when it is empty", async () => {
    let answer: object = respond(500, {});
    const page = open({ api: (api) => api.get(URL, () => answer) });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    answer = [];
    await page.user.click(retry);
    expect(await screen.findByText("No transporters yet")).toBeInTheDocument();
  });
});
