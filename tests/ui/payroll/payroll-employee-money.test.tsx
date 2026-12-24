/** ERP Payroll, Employees tab: every action that posts money, with the exact request it sends. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { choose, fill, menu, optionsOf } from "../pageControls";
import { respond, type RenderedPage } from "../pageHarness";
import { openEmployees } from "./payrollPage";

/** Money posts carry an id of their own, so a retried request cannot post twice. */
const clientRequestId = expect.any(String);
const today = new Date();
const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
const lastDay = String(new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate());

describe("one employee's salary deposit", () => {
  it("starts from the monthly salary and posts what was typed", async () => {
    const page = await openEmployees();
    await menu(page, "button-actions-1", "button-deposit-1");
    expect(screen.getByTestId("input-deposit-amount")).toHaveValue("1000.00");
    fill("input-deposit-amount", "750.25");
    fill("input-deposit-date", "2026-03-31");
    fill("input-deposit-notes", "March");
    await page.user.click(screen.getByTestId("button-submit-deposit"));
    expect(await screen.findByText("Deposit recorded successfully")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      {
        method: "POST",
        path: "/api/payroll/deposit-employee",
        body: { clientRequestId, employeeId: 1, amount: "750.25", date: "2026-03-31", notes: "March" },
      },
    ]);
  });

  it("tells the user when the server refuses it", async () => {
    const page = await openEmployees({
      api: (api) => api.post("/api/payroll/deposit-employee", respond(400, { message: "The period is closed" })),
    });
    await menu(page, "button-actions-1", "button-deposit-1");
    await page.user.click(screen.getByTestId("button-submit-deposit"));
    expect(await screen.findByText("The period is closed")).toBeInTheDocument();
    expect(screen.getByTestId("dialog-deposit")).toBeInTheDocument();
  });
});

describe("one employee's withdrawal", () => {
  async function fillWithdrawal(page: RenderedPage) {
    await menu(page, "button-actions-1", "button-withdraw-1");
    fill("input-withdrawal-amount", "120");
    fill("input-withdrawal-date", "2026-03-31");
  }

  it("needs an account, then pays from the chosen one", async () => {
    const page = await openEmployees();
    await fillWithdrawal(page);
    await page.user.click(screen.getByTestId("button-submit-withdrawal"));
    expect(await screen.findByText("Payment account is required")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    // Only cash accounts are offered for cash, only banks for a bank payment.
    expect(await optionsOf(page, "select-withdrawal-account")).toEqual(["Till"]);
    await choose(page, "select-withdrawal-account-type", "Bank Account");
    await choose(page, "select-withdrawal-account", "Main Bank");
    fill("input-withdrawal-notes", "Rent help");
    await page.user.click(screen.getByTestId("button-submit-withdrawal"));
    expect(await screen.findByText("Withdrawal recorded successfully")).toBeInTheDocument();
    expect(page.sent("POST", "/api/payroll/withdraw-employee")).toEqual([
      {
        clientRequestId,
        employeeId: 1,
        amount: "120",
        currency: "USD",
        paymentAccountType: "bank",
        paymentAccountId: "30",
        date: "2026-03-31",
        notes: "Rent help",
      },
    ]);
  });

  it("tells the user when the server refuses it", async () => {
    const page = await openEmployees({
      api: (api) => api.post("/api/payroll/withdraw-employee", respond(400, { message: "Not enough cash" })),
    });
    await fillWithdrawal(page);
    await choose(page, "select-withdrawal-account", "Till");
    await page.user.click(screen.getByTestId("button-submit-withdrawal"));
    expect(await screen.findByText("Not enough cash")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-withdrawal"));
    expect(screen.queryByTestId("dialog-withdrawal")).toBeNull();
  });

  it("pays Kwacha at the approved rate of the payment date, and not without one", async () => {
    let rate: object = { rate: "25" };
    const page = await openEmployees({
      currency: { base: "USD", display: "ZMW", rate: 20 },
      api: (api) => api.get("/api/exchange-rates/latest", ({ query }) => (query.get("asOf") ? rate : { rate: 20 })),
    });
    await fillWithdrawal(page);
    await choose(page, "select-withdrawal-account", "Till");
    await choose(page, "select-payroll-currency", "ZMW — Kwacha");
    expect(await screen.findByText("1 USD = 25 ZMW · USD equivalent: $4.80")).toBeInTheDocument();
    rate = respond(404, { message: "none" });
    fill("input-withdrawal-date", "2026-03-30");
    expect(await screen.findByText("Approved exchange rate unavailable for this date.")).toBeInTheDocument();
    expect(screen.getByTestId("button-submit-withdrawal")).toBeDisabled();
    rate = { rate: "24" };
    fill("input-withdrawal-date", "2026-03-29");
    await screen.findByText(/1 USD = 24 ZMW/);
    await page.user.click(screen.getByTestId("button-submit-withdrawal"));
    await screen.findByText("Withdrawal recorded successfully");
    expect(page.sent("POST", "/api/payroll/withdraw-employee")[0]).toMatchObject({
      amount: "120",
      currency: "ZMW",
      exchangeRate: "24",
      date: "2026-03-29",
    });
  });
});

describe("bulk salary deposit", () => {
  async function open(page: RenderedPage) {
    await menu(page, "button-open-payroll-actions", "button-open-bulk-deposit");
    return screen.findByTestId("dialog-bulk-deposit");
  }

  it("selects a person from the box or the row, and posts the edited amounts", async () => {
    const page = await openEmployees();
    const dialog = await open(page);
    expect(screen.getByTestId("button-confirm-bulk-deposit")).toBeDisabled();
    await page.user.click(screen.getByTestId("checkbox-deposit-employee-1"));
    expect(screen.getByTestId("checkbox-deposit-employee-1")).toBeChecked();
    fill("input-bulk-deposit-amount-1", "900");
    // Ben has no default salary, so he only counts once an amount is typed.
    await page.user.click(within(dialog).getByText("Ben Boro"));
    expect(screen.getByTestId("button-confirm-bulk-deposit")).toHaveTextContent("Deposit 1 Employee");
    fill("input-bulk-deposit-amount-2", "50.5");
    expect(within(dialog).getByText("$ 950.50")).toBeInTheDocument();
    fill("input-bulk-deposit-date", "2026-03-31");
    fill("input-bulk-deposit-notes", "March");
    await page.user.click(screen.getByTestId("button-confirm-bulk-deposit"));
    expect(await screen.findByText("Deposited salary for 2 employees")).toBeInTheDocument();
    expect(page.sent("POST", "/api/payroll/bulk-deposit-employees")).toEqual([
      {
        clientRequestId,
        deposits: [
          { employeeId: 1, amount: "900" },
          { employeeId: 2, amount: "50.5" },
        ],
        date: "2026-03-31",
        notes: "March",
      },
    ]);
  });

  it("selects and clears everyone, and stays open when refused", async () => {
    const page = await openEmployees({
      api: (api) => api.post("/api/payroll/bulk-deposit-employees", respond(500, { message: "Nothing was posted" })),
    });
    await open(page);
    await page.user.click(screen.getByTestId("checkbox-select-all-employees"));
    expect(screen.getByTestId("button-confirm-bulk-deposit")).toHaveTextContent("Deposit 2 Employees");
    await page.user.click(screen.getByTestId("checkbox-select-all-employees"));
    expect(screen.getByTestId("button-confirm-bulk-deposit")).toBeDisabled();
    await page.user.click(screen.getByTestId("checkbox-select-all-employees"));
    await page.user.click(screen.getByTestId("button-confirm-bulk-deposit"));
    expect(await screen.findByText("Nothing was posted")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-bulk-deposit"));
    expect(screen.queryByTestId("dialog-bulk-deposit")).toBeNull();
  });
});

it("withdraws for several people from one account and skips the blanks", async () => {
  const page = await openEmployees();
  await menu(page, "button-open-payroll-actions", "button-open-bulk-withdrawal");
  const confirm = await screen.findByTestId("button-confirm-bulk-withdrawal");
  fill("input-withdrawal-1", "100");
  fill("input-withdrawal-2", "20.5");
  fill("input-withdrawal-3", "0");
  expect(confirm).toBeDisabled();
  await choose(page, "select-withdrawal-account", "Till");
  // Changing the account type drops the account: a cash id is not a bank id.
  await choose(page, "select-withdrawal-account-type", "Bank Account");
  expect(confirm).toBeDisabled();
  await choose(page, "select-withdrawal-account", "Main Bank");
  fill("input-bulk-withdrawal-date", "2026-03-31");
  fill("input-bulk-withdrawal-notes", "March");
  expect(screen.getByTestId("dialog-bulk-withdrawal")).toHaveTextContent("Total Withdrawal: 120.50 USD(2 employees)");
  await page.user.click(confirm);
  expect(await screen.findByText("Processed withdrawals for 2 employees")).toBeInTheDocument();
  expect(page.sent("POST", "/api/payroll/bulk-withdraw-employees")).toEqual([
    {
      clientRequestId,
      withdrawals: [
        { employeeId: 1, amount: "100" },
        { employeeId: 2, amount: "20.5" },
      ],
      currency: "USD",
      date: "2026-03-31",
      notes: "March",
      paymentAccountType: "bank",
      paymentAccountId: "30",
    },
  ]);
});

describe("an employee's bonus", () => {
  const sales = { totalSalesAmount: "40000", totalQuantity: "120", locationName: "Partner shop" };
  async function open(summary: object = sales) {
    const page = await openEmployees({ api: (api) => api.get("/api/payroll/sales-summary", summary) });
    await menu(page, "button-actions-1", "button-bonus-1");
    await screen.findByTestId("dialog-bonus");
    return page;
  }

  it("is the saved percentage of the sales of the saved company and location", async () => {
    const page = await open();
    expect(screen.getByTestId("select-sales-location")).toHaveTextContent("Partner shop (Partner)");
    expect(screen.getByTestId("button-submit-bonus")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-calculate-sales"));
    expect(await screen.findByText("Give Now $ 200")).toBeInTheDocument();
    const [read] = page.api.callsTo("GET", "/api/payroll/sales-summary");
    expect(Object.fromEntries(read.query)).toEqual({
      locationId: "21",
      sourceCompanyId: "2",
      startDate: `${month}-01`,
      endDate: `${month}-${lastDay}`,
    });
    fill("input-bonus-date", "2026-03-31");
    fill("input-bonus-notes", "Good month");
    await page.user.click(screen.getByTestId("button-submit-bonus"));
    expect(await screen.findByText("Bonus recorded successfully")).toBeInTheDocument();
    expect(page.sent("POST", "/api/payroll/bonus-employee")).toEqual([
      { clientRequestId, employeeId: 1, amount: "200.00", date: "2026-03-31", notes: "Good month" },
    ]);
  });

  it("has to be calculated again after the rate, place or period changes", async () => {
    const page = await open();
    const recalculate = async () => {
      expect(screen.getByTestId("button-submit-bonus")).toBeDisabled();
      await page.user.click(screen.getByTestId("button-calculate-sales"));
      await waitFor(() => expect(screen.getByTestId("button-submit-bonus")).toBeEnabled());
    };
    await recalculate();
    fill("input-sales-bonus-pct", "1");
    await recalculate();
    expect(screen.getByTestId("button-submit-bonus")).toHaveTextContent("$ 400");
    await choose(page, "select-sales-location", "Main shop");
    await page.user.click(screen.getByTestId("button-sales-custom-period"));
    fill("input-sales-start", "2026-01-01");
    fill("input-sales-end", "2026-01-31");
    await recalculate();
    const last = page.api.callsTo("GET", "/api/payroll/sales-summary").at(-1);
    expect(Object.fromEntries(last?.query ?? [])).toEqual({
      locationId: "11",
      sourceCompanyId: "1",
      startDate: "2026-01-01",
      endDate: "2026-01-31",
    });
    await page.user.click(screen.getByTestId("button-sales-this-month"));
    expect(screen.getByTestId("button-submit-bonus")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-cancel-bonus"));
    expect(page.writes()).toEqual([]);
  });

  it("adds up bales by shop, reading quantities or taking typed ones", async () => {
    const page = await open();
    await page.user.click(screen.getByTestId("tab-bales-bonus"));
    await choose(page, "select-bales-location-0", "Partner shop (Partner)");
    await page.user.click(screen.getByTestId("button-fetch-qty-0"));
    await waitFor(() => expect(screen.getByTestId("input-bales-qty-0")).toHaveValue("120"));
    await page.user.click(screen.getByTestId("button-add-bales-row"));
    await choose(page, "select-bales-location-1", "Main shop");
    fill("input-bales-qty-1", "10");
    fill("input-bales-rate-1", "2.5");
    // 120 × the saved rate of 2, plus 10 × 2.50.
    expect(screen.getByTestId("button-submit-bonus")).toHaveTextContent("Give Now $ 265");
    await page.user.click(screen.getByTestId("button-remove-bales-row-1"));
    await page.user.click(screen.getByTestId("button-bales-custom-period"));
    fill("input-bales-start", "2026-01-01");
    fill("input-bales-end", "2026-01-31");
    await page.user.click(screen.getByTestId("button-bales-this-month"));
    await page.user.click(screen.getByTestId("button-submit-bonus"));
    await screen.findByText("Bonus recorded successfully");
    expect(page.sent("POST", "/api/payroll/bonus-employee")[0]).toMatchObject({ employeeId: 1, amount: "240.00" });
  });

  it("explains failed sales reads", async () => {
    const page = await open(respond(500, "Sales are unavailable"));
    await page.user.click(screen.getByTestId("button-calculate-sales"));
    expect(await screen.findByText("Load failed")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("tab-bales-bonus"));
    await choose(page, "select-bales-location-0", "Main shop");
    await page.user.click(screen.getByTestId("button-fetch-qty-0"));
    expect(await screen.findByText("Error fetching qty")).toBeInTheDocument();
    expect(screen.getByTestId("input-bales-qty-0")).toHaveValue("");
  });

  it("can wait for the bulk bonus, which starts with it and posts everyone together", async () => {
    const page = await open();
    await page.user.click(screen.getByTestId("button-calculate-sales"));
    await screen.findByText("Give Now $ 200");
    await page.user.click(screen.getByTestId("button-save-bonus-to-bulk"));
    expect(await screen.findByText("Bonus of 200.00 saved for Alice")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await menu(page, "button-open-payroll-actions", "button-open-bulk-bonus");
    expect(await screen.findByTestId("input-bonus-1")).toHaveValue("200.00");
    fill("input-bonus-2", "30");
    fill("input-bulk-bonus-date", "2026-03-31");
    fill("input-bulk-bonus-notes", "Q1");
    await page.user.click(screen.getByTestId("button-preview-bulk-bonus"));
    const review = screen.getByTestId("dialog-bulk-bonus");
    expect(review).toHaveTextContent("Sales bonus 0.5% on Partner shop");
    expect(review).toHaveTextContent("Total: $ 230(2 employees)· 2026-03-31");
    await page.user.click(screen.getByTestId("button-back-bulk-bonus"));
    await page.user.click(screen.getByTestId("button-preview-bulk-bonus"));
    await page.user.click(screen.getByTestId("button-confirm-bulk-bonus"));
    expect(await screen.findByText("Bonus deposited for 2 employees")).toBeInTheDocument();
    expect(page.sent("POST", "/api/payroll/bulk-bonus-employees")).toEqual([
      {
        clientRequestId,
        bonuses: [
          { employeeId: 1, amount: "200.00" },
          { employeeId: 2, amount: "30" },
        ],
        date: "2026-03-31",
        notes: "Q1",
      },
    ]);
    // Nothing is left waiting for the next bulk bonus.
    await menu(page, "button-open-payroll-actions", "button-open-bulk-bonus");
    expect(await screen.findByTestId("input-bonus-1")).toHaveValue("");
  });
});

describe("automatic bonuses", () => {
  const results = [
    { employeeId: 1, amount: "75.00", breakdown: ["50 bales × 1.50"] },
    { employeeId: 2, amount: "0", breakdown: [] },
  ];
  async function open(reply: object) {
    const page = await openEmployees({ api: (api) => api.post("/api/payroll/auto-calculate-bonuses", reply) });
    await menu(page, "button-open-payroll-actions", "button-open-bulk-bonus");
    await screen.findByTestId("dialog-bulk-bonus");
    return page;
  }

  it("fills the amounts from the saved rates for the chosen period and sales location", async () => {
    const page = await open({ results });
    await choose(page, "select-bulk-bonus-pct-location", "Partner shop (Partner)");
    await page.user.click(screen.getByRole("button", { name: "Custom" }));
    fill(screen.getByLabelText("Start date"), "2026-01-01");
    fill(screen.getByLabelText("End date"), "2026-01-31");
    await page.user.click(screen.getByTestId("button-auto-calculate-bonuses"));
    expect(await screen.findByText("Bonuses calculated for 1 employee")).toBeInTheDocument();
    expect(page.sent("POST", "/api/payroll/auto-calculate-bonuses")).toEqual([
      { startDate: "2026-01-01", endDate: "2026-01-31", pctLocationId: "21", pctSourceCompanyId: "2" },
    ]);
    expect(screen.getByTestId("input-bonus-1")).toHaveValue("75.00");
    expect(screen.getByText("50 bales × 1.50")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    await page.user.click(screen.getByRole("button", { name: "This Month" }));
    await page.user.click(screen.getByTestId("button-auto-calculate-bonuses"));
    await waitFor(() =>
      expect(page.sent("POST", "/api/payroll/auto-calculate-bonuses")[1]).toEqual({
        startDate: `${month}-01`,
        endDate: `${month}-${lastDay}`,
        pctLocationId: null,
        pctSourceCompanyId: null,
      })
    );
    await page.user.click(screen.getByTestId("button-cancel-bulk-bonus"));
    expect(screen.queryByTestId("dialog-bulk-bonus")).toBeNull();
  });

  it("says when there was nothing to calculate", async () => {
    const page = await open({ results: [] });
    await page.user.click(screen.getByTestId("button-auto-calculate-bonuses"));
    expect(await screen.findByText("Nothing calculated")).toBeInTheDocument();
  });

  it("says when the calculation failed", async () => {
    const page = await open(respond(500, { message: "Try later" }));
    await page.user.click(screen.getByTestId("button-auto-calculate-bonuses"));
    expect(await screen.findByText("Try later")).toBeInTheDocument();
  });
});
