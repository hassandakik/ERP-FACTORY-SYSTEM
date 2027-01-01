/** Payroll hub, employees: advances, bonuses, withdrawals and the monthly payroll run. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import FactoryEmployeeAdvancesTab from "@/pages/factory/payroll-hub/FactoryEmployeeAdvancesTab";
import FactoryEmployeeBonusesTab from "@/pages/factory/payroll-hub/FactoryEmployeeBonusesTab";
import FactoryEmployeePayrollTab from "@/pages/factory/payroll-hub/FactoryEmployeePayrollTab";
import FactoryEmployeeWithdrawalsTab from "@/pages/factory/payroll-hub/FactoryEmployeeWithdrawalsTab";
import { bonusDate, bonusName, dateLabel } from "@/pages/factory/payroll-hub/useFactoryEmployeeBonusesTabState";
import { respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, textOf } from "../downloads";
import { pickOption, rowCells } from "../pickers";
import { click, directory, employees, fill, openTab } from "./employeeWorld";

describe("advances", () => {
  const PATH = "/api/factory/employee-advances";
  // The server answers with raw database rows.
  const row = (id: number, changes = {}) => ({
    id,
    company_id: 1,
    employee_id: 1,
    advance_date: "2026-05-04",
    amount: "200.00",
    remaining_balance: "150.00",
    cash_account_id: 4,
    cash_account_name: "Main cash",
    notes: "Rent",
    fully_paid: false,
    first_name: "Alice",
    last_name: "Uwase",
    employee_code: "E-1",
    ...changes,
  });
  const open = (options: RenderPageOptions = {}) =>
    openTab(<FactoryEmployeeAdvancesTab />, {
      ...options,
      api: (api) => {
        api.get(PATH, ({ query }) =>
          query.get("status") === "open" ? [row(1)] : [row(1), row(2, { fully_paid: true, notes: null })]
        );
        options.api?.(api);
      },
    });

  it("names the employee, the day and what is left of each advance", async () => {
    const page = open();
    await screen.findByTestId("row-advance-1");
    expect(rowCells("row-advance-1").slice(0, 6)).toEqual([
      "Alice Uwase",
      "2026-05-04",
      "$200.00",
      "$150.00",
      "Open",
      "Rent",
    ]);
    expect(screen.getByText("Outstanding").parentElement).toHaveTextContent("$150.00");
    await pickOption(page, "select-status-filter", "All");
    await screen.findByTestId("row-advance-2");
    expect(rowCells("row-advance-2").slice(3, 6)).toEqual(["—", "Paid", "—"]);
    expect(screen.queryByTestId("button-repay-2")).not.toBeInTheDocument();
    await pickOption(page, "select-emp-filter", "Bruno Uwase");
    await waitFor(() =>
      expect(Object.fromEntries(page.api.callsTo("GET", PATH).at(-1)?.query ?? [])).toEqual({ employeeId: "2" })
    );
  });

  it("records an advance and keeps the form when it is refused", async () => {
    const page = open({ api: (api) => api.post(PATH, respond(400, { message: "Invalid amount" })) });
    await click(page, "button-add-advance");
    const dialog = within(await screen.findByRole("dialog", { name: "Add Employee Advance" }));
    await page.user.click(dialog.getByRole("combobox", { name: /^Employee/ }));
    await page.user.click(await screen.findByRole("option", { name: /Alice/ }));
    await page.user.type(dialog.getByLabelText(/^Amount/), "80");
    // The money has to come from a cash account.
    expect(screen.getByTestId("button-confirm-add-advance")).toBeDisabled();
    await pickOption(page, "select-cash-account", "Main cash");
    await click(page, "button-confirm-add-advance");
    expect(await screen.findByText("Invalid amount")).toBeInTheDocument();
    page.api.post(PATH, respond(201, row(3)));
    await click(page, "button-confirm-add-advance");
    expect(await screen.findByText("Advance recorded")).toBeInTheDocument();
    expect(page.sent("POST", PATH).at(-1)).toEqual({
      employeeId: 1,
      advanceDate: "2026-06-15",
      amount: "80",
      cashAccountId: "4",
      notes: null,
    });
  });

  it("receives a repayment into a cash account", async () => {
    const REPAY = `${PATH}/1/repay`;
    const page = open({ api: (api) => api.post(REPAY, respond(409, { message: "More than what is left" })) });
    await click(page, "button-repay-1");
    expect(await screen.findByText("Advance of $200.00 — Remaining: $150.00")).toBeVisible();
    fill("input-repay-date", "2026-06-14");
    fill("input-repay-amount", "50");
    fill("input-repay-notes", "Cash");
    expect(screen.getByTestId("button-confirm-repay")).toBeDisabled();
    await pickOption(page, "select-repay-cash-account", "Bank");
    await click(page, "button-confirm-repay");
    expect(await screen.findByText("More than what is left")).toBeInTheDocument();
    page.api.post(REPAY, { message: "Repayment recorded", remaining: "100.00" });
    await click(page, "button-confirm-repay");
    expect(await screen.findByText("Repayment recorded")).toBeInTheDocument();
    expect(page.sent("POST", REPAY).at(-1)).toEqual({
      repaymentDate: "2026-06-14",
      amount: "50",
      cashAccountId: "5",
      notes: "Cash",
    });
  });

  it("deletes an advance after confirmation", async () => {
    const page = open({ api: (api) => api.delete(`${PATH}/1`, respond(404, { message: "Advance not found" })) });
    await click(page, "button-delete-advance-1");
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("the advance of $200.00 for Alice Uwase");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await click(page, "button-delete-advance-1");
    await click(page, "button-confirm-delete-advance");
    expect((await screen.findAllByText("Advance not found")).length).toBeGreaterThan(0);
    page.api.delete(`${PATH}/1`, { message: "Advance deleted" });
    await click(page, "button-confirm-delete-advance");
    expect(await screen.findByText("Advance deleted")).toBeInTheDocument();
  });

  it("offers to try again when the advances cannot be read", async () => {
    let up = false;
    const page = open({ api: (api) => api.get(PATH, () => (up ? [] : respond(500, { message: "Busy" }))) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    up = true;
    await page.user.click(retry);
    expect(await screen.findByText("No advances found")).toBeVisible();
  });
});

describe("bonuses", () => {
  const PATH = "/api/factory/employee-bonuses";
  const bonus = (id: number, changes = {}) => ({
    id,
    employeeId: 1,
    bonusDate: "2026-05-04",
    amount: "50.00",
    notes: "Good month",
    firstName: "Alice",
    lastName: "Uwase",
    employeeCode: "E-1",
    ...changes,
  });
  const open = (options: RenderPageOptions = {}) =>
    openTab(<FactoryEmployeeBonusesTab />, {
      ...options,
      api: (api) => {
        api.get(PATH, [
          bonus(1),
          bonus(2, { firstName: "Bruno", bonusDate: "2026-06-02", notes: "=1+1", amount: "30.00" }),
        ]);
        options.api?.(api);
      },
    });

  it("filters by text and employee, hides columns and exports what is left", async () => {
    const files = captureDownloads();
    const page = open();
    expect(await screen.findByTestId("bonus-total-banner")).toHaveTextContent("80.00");
    await click(page, "button-bonus-filters");
    await page.user.type(await screen.findByTestId("input-bonus-search"), "bruno");
    await waitFor(() => expect(screen.queryByTestId("row-bonus-1")).not.toBeInTheDocument());
    expect(screen.getByTestId("bonus-total-banner")).toHaveTextContent("30.00");
    await click(page, "button-bonus-export");
    expect(files[0].name).toMatch(/^employee-bonuses.*\.csv$/);
    // A note that looks like a formula must stay text in a spreadsheet.
    expect(await textOf(files[0])).toContain('"Bruno Uwase","2026-06-02","30.00","\'=1+1"');
    await click(page, "button-bonus-columns");
    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "Notes" }));
    await waitFor(() => expect(screen.queryByText("=1+1")).not.toBeInTheDocument());
    await page.user.keyboard("{Escape}");
    await pickOption(page, "select-bonus-emp-filter", "Alice Uwase");
    await waitFor(() => expect(page.api.callsTo("GET", PATH).at(-1)?.query.get("employeeId")).toBe("1"));
  });

  it("credits a bonus and reverses one, showing a refusal", async () => {
    const page = open({
      api: (api) =>
        api
          .post(PATH, respond(400, { message: "Invalid amount" }))
          .delete(`${PATH}/1`, respond(404, { message: "Bonus not found" })),
    });
    await click(page, "button-add-bonus");
    await pickOption(page, "select-bonus-employee", "Alice Uwase");
    fill("input-bonus-date", "2026-06-10");
    fill("input-bonus-amount", "25");
    await click(page, "button-confirm-add-bonus");
    expect(await screen.findByText("Invalid amount")).toBeInTheDocument();
    fill("input-bonus-notes", "Extra shift");
    page.api.post(PATH, respond(201, bonus(3)));
    await click(page, "button-confirm-add-bonus");
    expect(await screen.findByText("Bonus credited to employee account")).toBeInTheDocument();
    expect(page.sent("POST", PATH)).toEqual([
      { employeeId: 1, bonusDate: "2026-06-10", amount: "25", notes: null },
      { employeeId: 1, bonusDate: "2026-06-10", amount: "25", notes: "Extra shift" },
    ]);
    await click(page, "button-delete-bonus-1");
    await click(page, "button-confirm-delete-bonus");
    expect(await screen.findByText("Bonus not found")).toBeInTheDocument();
    page.api.delete(`${PATH}/1`, { message: "Bonus deleted" });
    await click(page, "button-confirm-delete-bonus");
    expect(await screen.findByText("Bonus reversed and deleted")).toBeInTheDocument();
  });

  it("names and dates older records from whatever they hold", () => {
    const old = { ...bonus(9), firstName: "", lastName: "", employeeCode: "", bonusDate: "", employeeId: 0 };
    expect(bonusName({ ...old, first_name: "Old", last_name: null })).toBe("Old");
    expect(bonusName({ ...old, employee_code: "E-9" })).toBe("E-9");
    expect(bonusName(old)).toBe("Employee #9");
    expect(bonusDate({ ...old, bonus_date: "2026-01-02" })).toBe("2026-01-02");
    expect(dateLabel("")).toBe("Date unavailable");
    expect(dateLabel("soon")).toBe("soon");
    expect(dateLabel("2026-02-31")).toBe("2026-02-31");
    expect(dateLabel("2026-02-03")).toBe("03/02/2026");
  });
});

describe("withdrawals", () => {
  const SINGLE = "/api/factory/employees/1/withdraw";
  const BULK = "/api/factory/employees/bulk-withdraw";

  it("pays one employee out of a cash account", async () => {
    const page = openTab(<FactoryEmployeeWithdrawalsTab />, {
      api: (api) => api.post(SINGLE, respond(400, { message: "The balance is too low" })),
    });
    await click(page, "button-withdraw-1");
    expect(await screen.findByText(/^Current balance:/)).toHaveTextContent("120.00");
    fill("input-withdraw-date", "2026-06-12");
    fill("input-withdraw-amount", "40");
    await pickOption(page, "select-cash-account", "Main cash");
    await click(page, "button-confirm-single-withdraw");
    expect(await screen.findByText("The balance is too low")).toBeInTheDocument();
    fill("input-withdraw-notes", "June");
    page.api.post(SINGLE, { success: true });
    await click(page, "button-confirm-single-withdraw");
    expect(await screen.findByText("Withdrawal recorded")).toBeInTheDocument();
    expect(page.sent("POST", SINGLE).at(-1)).toEqual({
      amount: "40",
      date: "2026-06-12",
      cashAccountId: "4",
      notes: "June",
    });
  });

  it("pays several employees at once, skipping those left blank", async () => {
    const page = openTab(<FactoryEmployeeWithdrawalsTab />, {
      api: (api) => api.post(BULK, respond(500, { message: "Try again" })),
    });
    await click(page, "button-withdraw-bulk");
    await pickOption(page, "select-bulk-cash-account", "Bank");
    expect(screen.getByTestId("button-confirm-bulk-withdraw")).toBeDisabled();
    fill("input-bulk-date", "2026-06-12");
    fill("input-bulk-amount-2", "15.5");
    fill("input-bulk-notes", "June");
    expect(screen.getByTestId("button-confirm-bulk-withdraw")).toHaveTextContent("Record 15.50 Withdrawal");
    await click(page, "button-confirm-bulk-withdraw");
    expect(await screen.findByText("Try again")).toBeInTheDocument();
    page.api.post(BULK, { results: [{ employeeId: 2 }], totalAmount: "15.50" });
    await click(page, "button-confirm-bulk-withdraw");
    expect(await screen.findByText("1 employees — Total: 15.50")).toBeInTheDocument();
    expect(page.sent("POST", BULK).at(-1)).toEqual({
      withdrawals: [{ employeeId: 2, amount: "15.5" }],
      date: "2026-06-12",
      cashAccountId: "5",
      notes: "June",
    });
  });

  it("only shows balances to a role that may not change records", async () => {
    openTab(<FactoryEmployeeWithdrawalsTab />, { role: "View Only" });
    expect(await screen.findByTestId("row-employee-1")).toHaveTextContent("120.00");
    expect(screen.queryByRole("button", { name: /Withdraw/ })).not.toBeInTheDocument();
  });

  it("offers to try again when the employees cannot be read", async () => {
    let up = false;
    const page = openTab(<FactoryEmployeeWithdrawalsTab />, {
      api: (api) => api.get("/api/factory/employees", () => (up ? directory([]) : respond(500, { message: "Busy" }))),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    up = true;
    await page.user.click(retry);
    expect(await screen.findByText("No active employees found.")).toBeVisible();
  });
});

describe("payroll run", () => {
  const RUN = "/api/factory/employees/bulk-payroll";
  const PREVIEW = "/api/factory/employee-payroll-preview";
  const line = (employeeId: number, calculatedPay: string, deduction: string) => ({
    employeeId,
    employeeName: "Alice Uwase",
    department: null,
    monthlySalary: "500.00",
    daysInMonth: 30,
    presentDays: 20,
    halfDays: 1,
    absentDays: 2,
    totalMarkedDays: 23,
    calculatedPay,
    outstandingAdvance: "150.00",
    deduction,
    netPay: "0.00",
  });

  it("groups employees by department and pays the previewed salaries less advances", async () => {
    const page = openTab(<FactoryEmployeePayrollTab />, {
      api: (api) =>
        api
          .get(PREVIEW, { preview: [line(1, "400.00", "50.00"), line(2, "0", "0")] })
          .post(RUN, respond(409, { message: "June was already paid" })),
    });
    await click(page, "button-toggle-dept-No Department");
    expect(rowCells("row-employee-2")).toEqual(["Bruno Uwase", "—", "$300.00", "$-20.00"]);
    await click(page, "button-run-payroll");
    expect(await screen.findByTestId("input-payroll-amount-1")).toHaveValue("400.00");
    expect(screen.getByTestId("input-payroll-deduction-1")).toHaveValue("50.00");
    fill("input-payroll-amount-2", "100");
    fill("input-payroll-deduction-2", "10");
    fill("input-payroll-date", "2026-06-30");
    fill("input-payroll-effective-date", "2026-06-29");
    fill("input-payroll-notes", "June");
    await click(page, "button-confirm-payroll");
    expect(await screen.findByText("June was already paid")).toBeInTheDocument();
    page.api.post(RUN, { success: true });
    await click(page, "button-confirm-payroll");
    expect(await screen.findByText("Total paid: 440.00")).toBeInTheDocument();
    expect(page.sent("POST", RUN).at(-1)).toEqual({
      deposits: [
        { employeeId: 1, amount: 400, deduction: 50 },
        { employeeId: 2, amount: 100, deduction: 10 },
      ],
      date: "2026-06-30",
      notes: "June",
      effectiveDate: "2026-06-29",
    });
  });

  it("recalculates for another period, and says when that fails", async () => {
    let up = true;
    const page = openTab(<FactoryEmployeePayrollTab />, {
      api: (api) =>
        api.get(PREVIEW, () => (up ? { preview: [line(1, "400.00", "0")] } : respond(500, { message: "Busy" }))),
    });
    await click(page, "button-run-payroll");
    await screen.findByTestId("input-payroll-amount-1");
    fill("input-payroll-start", "2026-05-01");
    fill("input-payroll-end", "2026-05-31");
    up = false;
    await click(page, "button-recalculate-payroll");
    expect(await screen.findByText("Preview failed")).toBeInTheDocument();
    // The general "could not be loaded" notice, shown after 300 ms, does not take its place.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(screen.getByText("Preview failed")).toBeInTheDocument();
    expect(screen.getByTestId("input-payroll-amount-1")).toHaveValue("400.00");
    expect(Object.fromEntries(page.api.callsTo("GET", PREVIEW).at(-1)?.query ?? [])).toEqual({
      startDate: "2026-05-01",
      endDate: "2026-05-31",
    });
  });

  it("offers to try again when the employees cannot be read, and hides the run from a viewer", async () => {
    let up = false;
    const page = openTab(<FactoryEmployeePayrollTab />, {
      role: "View Only",
      api: (api) =>
        api.get("/api/factory/employees", () => (up ? directory(employees) : respond(500, { message: "Busy" }))),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    up = true;
    await page.user.click(retry);
    expect(await screen.findByText(/active employees/)).toHaveTextContent("2 active employees");
    expect(screen.queryByTestId("button-run-payroll")).not.toBeInTheDocument();
  });
});
