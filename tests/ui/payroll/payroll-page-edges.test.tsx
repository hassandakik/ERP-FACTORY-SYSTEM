/** ERP Payroll: moving between tabs, statements, Kwacha salaries on new people, and rows with gaps in them. */
import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { choose, fill, menu } from "../pageControls";
import { openEmployees, openPayroll, openWorkers, PEOPLE } from "./payrollPage";

const kwacha = { base: "USD", display: "ZMW", rate: 25, selected: "ZMW" };

it("keeps the open tab in the address and shows each section", async () => {
  const page = await openEmployees();
  await page.user.click(screen.getByRole("tab", { name: "Workers" }));
  expect(await screen.findByTestId("card-worker-4")).toBeInTheDocument();
  expect(window.location.search).toBe("?section=workers");
  await page.user.click(screen.getByRole("tab", { name: "Advances + Deductions" }));
  expect(await screen.findByText("No outstanding advances")).toBeInTheDocument();
  await page.user.click(screen.getByRole("tab", { name: "Repayments" }));
  expect(window.location.search).toBe("?section=advances&tab=repayments");
});

describe("a person's statement", () => {
  it("opens from the name with the balance and every line's side", async () => {
    const page = await openEmployees({
      api: (api) =>
        api.get("/api/accounts/employee/1/transactions", ({ query }) =>
          query.has("complete") || query.has("history")
            ? []
            : [
                {
                  entryId: 1,
                  voucherId: 9,
                  debitAmount: "0",
                  creditAmount: "300",
                  voucherDate: "2026-01-02",
                  narration: "SAL-DEP-1 January pay",
                },
                {
                  entryId: 2,
                  voucherId: 10,
                  debitAmount: "50",
                  creditAmount: "0",
                  voucherDate: "2026-01-09",
                  narration: "Cash",
                },
              ]
        ),
    });
    await page.user.click(screen.getByTestId("link-employee-statement-1"));
    const dialog = await screen.findByRole("dialog", { name: /Alice Adams/ });
    expect(dialog).toHaveTextContent("Current Balance$ 250Owed to employee");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.user.click(screen.getByTestId("link-employee-statement-2"));
    const second = await screen.findByRole("dialog", { name: /Ben Boro/ });
    await waitFor(() => expect(second).toHaveTextContent("Advance taken"));
    expect(second).toHaveTextContent("No transactions found for this employee");
  });
});

describe("Kwacha salaries", () => {
  it("are kept in Kwacha for a new employee", async () => {
    const page = await openEmployees({ currency: kwacha });
    await page.user.click(screen.getByTestId("button-create-employee"));
    fill("input-first-name", "Dina");
    fill("input-last-name", "Dorr");
    fill("input-monthly-salary", "100");
    await choose(page, "select-monthly-salary-currency", "ZMW — Kwacha");
    // 100 dollars become 2,500 Kwacha.
    expect(screen.getByTestId("input-monthly-salary")).toHaveValue("2500.00");
    await choose(page, "select-employee-group", "No Group");
    await page.user.click(screen.getByTestId("button-submit-create"));
    await screen.findByText("Employee created");
    expect(page.writes()).toHaveLength(1);
    expect(page.writes()[0].body).toMatchObject({
      monthlySalary: "2500.00",
      salaryCurrency: "ZMW",
      salaryExchangeRate: "25",
    });
  });

  it("are kept in Kwacha for new and edited workers", async () => {
    const people = PEOPLE.map((row) => (row.id === 4 ? { ...row, monthlySalaryZmw: "1500.00" } : row));
    const page = await openWorkers({ currency: kwacha, api: (api) => api.get("/api/employees", people) });
    const card = screen.getByTestId("card-worker-4");
    expect(card).toHaveTextContent(/1,500/);
    await page.user.click(screen.getByTestId("button-create-worker"));
    fill("input-new-worker-firstname", "Nia");
    fill("input-new-worker-salary", "10");
    await choose(page, "select-monthly-salary-currency", "ZMW — Kwacha");
    await page.user.click(screen.getByTestId("button-submit-new-worker"));
    await screen.findByText("Worker created");
    expect(page.sent("POST", "/api/employees")[0]).toMatchObject({ monthlySalary: "250.00", salaryExchangeRate: "25" });

    await menu(page, within(card).getByTestId("button-actions-worker-4"), "button-edit-worker-4");
    expect(await screen.findByLabelText("Monthly Salary (ZMW)")).toHaveValue("1500.00");
    await choose(page, "select-monthly-salary-currency", "USD — US Dollar");
    await page.user.click(screen.getByTestId("button-submit-edit-worker"));
    await screen.findByText("Worker updated");
    const [body] = page.sent("PATCH", "/api/employees/4");
    expect(body).toMatchObject({ monthlySalary: "60.00", salaryCurrency: "USD" });
    expect(body).not.toHaveProperty("salaryExchangeRate");
  });

  it("show in Kwacha on the employee list", async () => {
    const people = PEOPLE.map((row) => (row.id === 1 ? { ...row, monthlySalaryZmw: "2500.00" } : row));
    await openEmployees({ currency: kwacha, api: (api) => api.get("/api/employees", people) });
    expect(screen.getByTestId("card-employee-1")).toHaveTextContent(/2,500/);
  });
});

it("copes with people whose optional details were never filled in", async () => {
  const gaps = PEOPLE.map((row) => ({
    ...row,
    code: null,
    department: null,
    joinDate: null,
    monthlySalary: null,
    calculatedBalance: null,
    totalDeposits: null,
    totalWithdrawals: null,
    active: null,
    salesBonusPct: null,
    salesBonusPctLocationId: null,
    balesBonusRate: null,
  }));
  const page = await openEmployees({ api: (api) => api.get("/api/employees", gaps) });
  expect(screen.getByTestId("card-employee-1")).toHaveTextContent("No department");
  await menu(page, "button-actions-1", "button-bonus-1");
  expect(await screen.findByText(/No sales bonus % configured/)).toBeInTheDocument();
  await page.user.click(screen.getByTestId("tab-bales-bonus"));
  await page.user.click(screen.getByTestId("button-add-bales-row"));
  expect(screen.getByTestId("input-bales-rate-1")).toHaveValue("");
  await page.user.click(screen.getByTestId("button-cancel-bonus"));
  await page.user.click(screen.getByTestId("button-edit-1"));
  await waitFor(() => expect(screen.getByTestId("button-save-employee")).toBeEnabled());
  await page.user.click(screen.getByTestId("button-save-employee"));
  await screen.findByText("Employee updated");
  expect(page.sent("PATCH", "/api/employees/1")[0]).toMatchObject({ code: "", joinDate: "", active: true });
  await page.user.click(screen.getByRole("tab", { name: "Workers" }));
  expect(await screen.findByTestId("card-worker-5")).toHaveTextContent("No code");
  await menu(
    page,
    within(screen.getByTestId("card-worker-5")).getByTestId("button-actions-worker-5"),
    "button-edit-worker-5"
  );
  await waitFor(() => expect(screen.getByTestId("input-edit-worker-firstname")).toHaveValue("Zoe"));
  await page.user.click(screen.getByTestId("button-cancel-edit-worker"));
  expect(screen.queryByTestId("dialog-edit-worker")).toBeNull();
});

it("works for a company with no other companies, groups, accounts or locations", async () => {
  const page = openPayroll("employees", {
    api: (api) => {
      api.get("/api/employee-groups", []);
      api.get("/api/worker-groups/with-members", []);
      api.get("/api/payroll/bonus-locations", { locations: [{ id: "bad" }, null] });
      api.get("/api/ledger-accounts", []);
      api.get("/api/bank-accounts", []);
    },
  });
  await screen.findByTestId("card-employee-1");
  await page.user.click(screen.getByTestId("button-employee-groups"));
  expect(await screen.findByTestId("button-create-employee-group")).toBeInTheDocument();
  await page.user.keyboard("{Escape}");
  await menu(page, "button-actions-1", "button-withdraw-1");
  await page.user.click(await screen.findByTestId("select-withdrawal-account"));
  expect(await screen.findByText("No matching accounts.")).toBeInTheDocument();
});

it("prints the reviewed bulk bonus list", async () => {
  // A real, empty window for the print view to write into.
  const frame = document.body.appendChild(document.createElement("iframe"));
  const popup = frame.contentWindow;
  if (!popup) throw new Error("jsdom gave the frame no window");
  const print = vi.spyOn(popup, "print").mockReturnValue(undefined);
  const open = vi.spyOn(window, "open").mockReturnValue(popup);
  const page = await openEmployees();
  await menu(page, "button-open-payroll-actions", "button-open-bulk-bonus");
  fill(await screen.findByTestId("input-bonus-1"), "12.5");
  fill("input-bulk-bonus-notes", "Q1");
  await page.user.click(screen.getByTestId("button-preview-bulk-bonus"));
  await page.user.click(screen.getByTestId("button-print-bulk-bonus"));
  expect(popup.document.body).toHaveTextContent("Alice Adams: $12.50");
  expect(popup.document.body).toHaveTextContent("Total: $12.50");
  await waitFor(() => expect(print).toHaveBeenCalled());
  open.mockReturnValue(null);
  await page.user.click(screen.getByTestId("button-print-bulk-bonus"));
  expect((await screen.findAllByText(/pop-?up/i))[0]).toBeInTheDocument();
  open.mockRestore();
  frame.remove();
});
