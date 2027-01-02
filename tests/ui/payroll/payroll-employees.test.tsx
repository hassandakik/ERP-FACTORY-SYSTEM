/** ERP Payroll, Employees tab: the list, employee records, groups and the bonus settings of each person. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { answer, choose, fill, menu, optionsOf } from "../pageControls";
import { respond, type RenderedPage } from "../pageHarness";
import { openEmployees, openPayroll, PEOPLE } from "./payrollPage";

const card = (id: number) => screen.getByTestId(`card-employee-${id}`);

describe("the employee list", () => {
  it("shows salaries, balances and totals, and leaves inactive people out until asked", async () => {
    const page = await openEmployees();
    expect(card(1)).toHaveTextContent(/Alice Adams.*ALI.*Office.*Active/);
    expect(card(1)).toHaveTextContent("$ 1,000");
    expect(card(1)).toHaveTextContent("$ 900");
    expect(card(2)).toHaveTextContent("No department".replace("No department", "BEN"));
    // Active employees only: 1,000 + 0, not Cal's 100.
    expect(screen.getByText("Monthly payroll").parentElement).toHaveTextContent("$ 1,000");
    expect(screen.queryByTestId("card-employee-3")).toBeNull();
    await page.user.click(screen.getByTestId("button-emp-filter-inactive"));
    expect(card(3)).toHaveTextContent("Inactive");
    expect(screen.queryByTestId("card-employee-1")).toBeNull();
    await page.user.click(screen.getByTestId("button-emp-filter-all"));
    fill("input-employee-search", "ben");
    expect(card(2)).toBeInTheDocument();
    expect(screen.queryByTestId("card-employee-1")).toBeNull();
    fill("input-employee-search", "nobody");
    expect(screen.getByText("No matching employees")).toBeInTheDocument();
  });

  it("says so when there are no employees, and offers no payroll actions", async () => {
    openPayroll("employees", { api: (api) => api.get("/api/employees", []) });
    expect(await screen.findByText("No employees yet")).toBeInTheDocument();
    expect(screen.queryByTestId("button-open-payroll-actions")).toBeNull();
  });

  it("gives a view-only user no way to change anyone", async () => {
    await openEmployees({ role: "View Only" });
    for (const id of ["button-actions-1", "button-edit-1", "button-delete-1", "button-create-employee"])
      expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.queryByTestId("button-open-payroll-actions")).toBeNull();
  });
});

describe("creating an employee", () => {
  async function fillNew(page: RenderedPage) {
    await page.user.click(await screen.findByTestId("button-create-employee"));
    fill("input-first-name", "Dina");
    fill("input-last-name", "Dorr");
    fill("input-monthly-salary", "450");
    fill("input-join-date", "2026-02-01");
    fill("input-opening-balance", "-25");
    fill("input-sales-bonus-pct-create", "0.2");
  }

  it("sends the details and puts the person in the chosen group", async () => {
    const page = await openEmployees({ api: (api) => api.post("/api/employees", respond(201, { id: 90 })) });
    await fillNew(page);
    await choose(page, "select-employee-group", "Office staff");
    await page.user.click(screen.getByTestId("button-submit-create"));
    expect(await screen.findByText("Employee created")).toBeInTheDocument();
    expect(page.sent("POST", "/api/employees")).toEqual([
      {
        firstName: "Dina",
        lastName: "Dorr",
        monthlySalary: "450",
        joinDate: "2026-02-01",
        openingBalance: "-25",
        salesBonusPct: "0.2",
        employeeGroupId: "7",
        companyId: 1,
        employeeType: "Employee",
      },
    ]);
    expect(page.api.callsTo("POST", "/api/employee-groups/7/members/90")).toHaveLength(1);
    expect(screen.queryByTestId("dialog-create-employee")).toBeNull();
  });

  it("closes the form when only the group was refused, so nobody is created twice", async () => {
    const page = await openEmployees({
      api: (api) => {
        api.post("/api/employees", respond(201, { id: 90 }));
        api.post("/api/employee-groups/7/members/90", respond(403, { message: "Not allowed to change groups" }));
      },
    });
    await fillNew(page);
    await choose(page, "select-employee-group", "Office staff");
    await page.user.click(screen.getByTestId("button-submit-create"));
    expect(await screen.findByText("Not allowed to change groups")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("dialog-create-employee")).toBeNull());
  });

  it("keeps the form open with the server's reason when the code is taken", async () => {
    const page = await openEmployees({
      api: (api) => api.post("/api/employees", respond(400, { message: "Employee code already exists" })),
    });
    await fillNew(page);
    await page.user.click(screen.getByTestId("button-submit-create"));
    expect(await screen.findByText("Employee code already exists")).toBeInTheDocument();
    expect(screen.getByTestId("input-first-name")).toHaveValue("Dina");
    await page.user.click(screen.getByTestId("button-cancel-create"));
    expect(screen.queryByTestId("dialog-create-employee")).toBeNull();
  });
});

describe("editing an employee", () => {
  async function edit(page: RenderedPage) {
    await page.user.click(screen.getByTestId("button-edit-1"));
    await screen.findByTestId("dialog-edit-employee");
  }
  const loaded = async () => {
    await waitFor(() => expect(screen.getByTestId("input-bale-rate-0")).toHaveValue("1.5"));
    await waitFor(() => expect(screen.getByTestId("input-bale-pct-rate-0")).toHaveValue("0.2"));
    await waitFor(() => expect(screen.getByTestId("select-edit-employee-group")).toHaveTextContent("Office staff"));
  };

  it("saves the changed details with every rate and the group the person already had", async () => {
    const page = await openEmployees();
    await edit(page);
    await loaded();
    fill("input-edit-first-name", "Alicia");
    fill("input-edit-monthly-salary", "1100");
    fill("input-edit-department", "Accounts");
    fill("input-edit-join-date", "2025-03-01");
    fill("input-edit-code", "AL2");
    fill("input-edit-last-name", "Adam");
    await choose(page, "select-edit-active", "Inactive");
    await page.user.click(screen.getByTestId("button-save-employee"));
    expect(await screen.findByText("Employee updated")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/employees/1")).toEqual([
      {
        firstName: "Alicia",
        lastName: "Adam",
        code: "AL2",
        monthlySalary: "1100",
        salaryCurrency: "USD",
        department: "Accounts",
        joinDate: "2025-03-01",
        active: false,
        salesBonusPct: "0.5",
        salesBonusPctLocationId: "21",
        salesBonusPctSourceCompanyId: "2",
      },
    ]);
    expect(page.sent("PUT", "/api/employees/1/bale-rates")).toEqual([
      { rates: [{ locationId: 11, rate: 1.5, sourceCompanyId: null }] },
    ]);
    expect(page.sent("PUT", "/api/employees/1/bale-pct-rates")).toEqual([
      { rates: [{ locationId: 21, pct: 0.2, sourceCompanyId: 2 }] },
    ]);
    expect(page.api.callsTo("POST", "/api/employee-groups/7/members/1")).toHaveLength(1);
  });

  it("adds, changes and removes location rules, offering each company its own locations", async () => {
    const page = await openEmployees();
    await edit(page);
    await loaded();
    await page.user.click(screen.getByTestId("button-add-bale-rate"));
    expect(await optionsOf(page, "select-bale-rate-location-1")).toEqual(["Main shop"]);
    await choose(page, "select-bale-rate-company-1", "Partner");
    await choose(page, "select-bale-rate-location-1", "Partner shop");
    fill("input-bale-rate-1", "3");
    await page.user.click(screen.getByTestId("button-remove-bale-rate-0"));
    await page.user.click(screen.getByTestId("button-remove-bale-pct-rate-0"));
    await page.user.click(screen.getByTestId("button-add-bale-pct-rate"));
    await choose(page, "select-bale-pct-rate-company-0", "Partner");
    await choose(page, "select-bale-pct-rate-company-0", "Test Co");
    await choose(page, "select-bale-pct-rate-location-0", "Main shop");
    fill("input-bale-pct-rate-0", "0.75");
    // A row without a location is not a rule.
    await page.user.click(screen.getByTestId("button-add-bale-pct-rate"));
    await choose(page, "select-edit-employee-group", "No Group");
    await page.user.click(screen.getByTestId("button-save-employee"));
    await screen.findByText("Employee updated");
    expect(page.sent("PUT", "/api/employees/1/bale-rates")).toEqual([
      { rates: [{ locationId: 21, rate: 3, sourceCompanyId: 2 }] },
    ]);
    expect(page.sent("PUT", "/api/employees/1/bale-pct-rates")).toEqual([
      { rates: [{ locationId: 11, pct: 0.75, sourceCompanyId: null }] },
    ]);
    expect(page.api.callsTo("DELETE", "/api/employee-groups/7/members/1")).toHaveLength(1);
    expect(page.api.callsTo("POST", "/api/employee-groups/7/members/1")).toHaveLength(0);
  });

  it("offers the sales bonus the locations of the company its sales are read from", async () => {
    const page = await openEmployees();
    await edit(page);
    await loaded();
    expect(await optionsOf(page, "select-edit-bonus-pct-location")).toEqual(["Partner shop"]);
    await choose(page, "select-edit-bonus-pct-source-company", "Test Co");
    await choose(page, "select-edit-bonus-pct-location", "Main shop");
    fill("input-edit-sales-bonus-pct", "1.25");
    await page.user.click(screen.getByTestId("button-save-employee"));
    await screen.findByText("Employee updated");
    expect(page.sent("PATCH", "/api/employees/1")[0]).toMatchObject({
      salesBonusPct: "1.25",
      salesBonusPctLocationId: "11",
      salesBonusPctSourceCompanyId: "",
    });
  });

  it.each(["/api/employees/1/bale-rates", "/api/employees/1/bale-pct-rates", "/api/employee-groups/7/members"])(
    "never wipes saved settings when %s could not be loaded",
    async (path) => {
      const page = await openEmployees({ api: (api) => api.get(path, respond(500, { message: "down" })) });
      await page.user.click(screen.getByTestId("button-edit-1"));
      expect(await screen.findByText("Load failed")).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByTestId("dialog-edit-employee")).toBeNull());
      expect(page.writes()).toEqual([]);
    }
  );

  it("cannot be saved before the saved rates have arrived", async () => {
    let release: (rows: object) => void = () => undefined;
    const page = await openEmployees({
      api: (api) => api.get("/api/employees/1/bale-rates", () => new Promise<object>((resolve) => (release = resolve))),
    });
    await edit(page);
    expect(screen.getByTestId("button-save-employee")).toBeDisabled();
    release([]);
    await waitFor(() => expect(screen.getByTestId("button-save-employee")).toBeEnabled());
  });

  it("does not report success when only the details were accepted", async () => {
    const page = await openEmployees({
      api: (api) => api.put("/api/employees/1/bale-rates", respond(500, { message: "Rates not saved" })),
    });
    await edit(page);
    await loaded();
    await page.user.click(screen.getByTestId("button-save-employee"));
    expect(await screen.findByText("Rates not saved")).toBeInTheDocument();
    expect(screen.getByTestId("dialog-edit-employee")).toBeInTheDocument();
    await page.user.click(within(screen.getByTestId("dialog-edit-employee")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByTestId("dialog-edit-employee")).toBeNull();
  });
});

describe("deleting an employee", () => {
  async function remove(page: RenderedPage) {
    await page.user.click(screen.getByTestId("button-delete-1"));
    await answer(page, "Delete");
    await screen.findByText("Are you sure you want to delete Alice?");
    await answer(page, /confirm/i);
  }

  it("deletes after confirmation", async () => {
    const page = await openEmployees();
    await remove(page);
    expect(await screen.findByText("Employee deleted")).toBeInTheDocument();
    expect(page.writes().map((write) => `${write.method} ${write.path}`)).toEqual(["DELETE /api/employees/1"]);
  });

  it("shows the balances and asks again when the person is still owed money", async () => {
    const page = await openEmployees({
      api: (api) =>
        api.delete("/api/employees/1", ({ query }) =>
          query.get("forceDelete") === "true"
            ? { message: "ok" }
            : respond(409, {
                message: "Has balance",
                employeeBalance: 250,
                ledgerBalance: 249.5,
                requiresConfirmation: true,
              })
        ),
    });
    await remove(page);
    const warning = await screen.findByTestId("dialog-delete-conflict");
    expect(warning).toHaveTextContent("Employee Balance: $ 250");
    expect(warning).toHaveTextContent("Ledger Balance: $ 249.50");
    expect(page.api.callsTo("DELETE", "/api/employees/1")).toHaveLength(1);
    await page.user.click(screen.getByTestId("button-confirm-force-delete"));
    expect(await screen.findByText("Employee force-deleted")).toBeInTheDocument();
    expect(screen.queryByTestId("dialog-delete-conflict")).toBeNull();
  });

  it("only explains a refusal that cannot be overridden", async () => {
    const page = await openEmployees({
      api: (api) => api.delete("/api/employees/1", respond(400, { message: "Has salary advances" })),
    });
    await remove(page);
    expect(await screen.findByText("Has salary advances")).toBeInTheDocument();
    expect(screen.queryByTestId("dialog-delete-conflict")).toBeNull();
  });
});

describe("employee groups", () => {
  it("creates a group", async () => {
    const page = await openEmployees();
    await menu(page, "button-employee-groups", "button-create-employee-group");
    expect(screen.getByTestId("button-submit-group")).toBeDisabled();
    fill("input-group-name", "Drivers");
    fill("input-group-description", "Night");
    await waitFor(() => expect(screen.getByTestId("button-submit-group")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-submit-group"));
    expect(await screen.findByText("Group created")).toBeInTheDocument();
    expect(page.sent("POST", "/api/employee-groups")).toEqual([
      { name: "Drivers", description: "Night", companyId: 1 },
    ]);
  });

  it("ticks the current members, and adds and removes the person whose box is clicked", async () => {
    const page = await openEmployees();
    await menu(page, "button-employee-groups", "button-manage-employee-group-7");
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Alice Adams" })).toBeChecked());
    expect(screen.getByRole("checkbox", { name: "Ben Boro" })).not.toBeChecked();
    await page.user.click(screen.getByRole("checkbox", { name: "Alice Adams" }));
    await page.user.click(screen.getByRole("checkbox", { name: "Ben Boro" }));
    await waitFor(() => expect(page.writes()).toHaveLength(2));
    expect(page.writes().map((write) => `${write.method} ${write.path}`)).toEqual([
      "DELETE /api/employee-groups/7/members/1",
      "POST /api/employee-groups/7/members/2",
    ]);
    await page.user.click(screen.getByTestId("button-close-members-dialog"));
    expect(screen.queryByTestId("dialog-manage-group-members")).toBeNull();
  });
});

it("holds a Kwacha salary fixed and sends the rate it was entered at", async () => {
  const kwacha = PEOPLE.map((row) => (row.id === 1 ? { ...row, monthlySalaryZmw: "2500.00" } : row));
  const page = await openEmployees({
    currency: { base: "USD", display: "ZMW", rate: 25 },
    api: (api) => api.get("/api/employees", kwacha),
  });
  await page.user.click(screen.getByTestId("button-edit-1"));
  expect(await screen.findByLabelText("Monthly Salary (ZMW)")).toHaveValue("2500.00");
  expect(screen.getByText(/1 USD = 25 ZMW · Equivalent: \$100\.00/)).toBeInTheDocument();
  await choose(page, "select-monthly-salary-currency", "USD — US Dollar");
  expect(screen.getByLabelText("Monthly Salary (USD)")).toHaveValue("100.00");
  await choose(page, "select-monthly-salary-currency", "ZMW — Kwacha");
  await waitFor(() => expect(screen.getByTestId("button-save-employee")).toBeEnabled());
  await page.user.click(screen.getByTestId("button-save-employee"));
  await screen.findByText("Employee updated");
  expect(page.sent("PATCH", "/api/employees/1")[0]).toMatchObject({
    salaryCurrency: "ZMW",
    monthlySalary: "2500.00",
    salaryExchangeRate: "25",
  });
});
