/** Payroll hub, employees: Excel copies of the lists, the tabs a person may open, and records with gaps. */
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import FactoryEmployeeAdvancesTab from "@/pages/factory/payroll-hub/FactoryEmployeeAdvancesTab";
import FactoryEmployeeBonusesTab from "@/pages/factory/payroll-hub/FactoryEmployeeBonusesTab";
import FactoryEmployeePayrollTab from "@/pages/factory/payroll-hub/FactoryEmployeePayrollTab";
import FactoryEmployeesHub from "@/pages/factory/payroll-hub/FactoryEmployeesHub";
import FactoryEmployeeWithdrawalsTab from "@/pages/factory/payroll-hub/FactoryEmployeeWithdrawalsTab";
import FactoryInsurance from "@/pages/factory/payroll-hub/FactoryInsurance";
import { EmployeeFormFields } from "@/pages/factory/people/EmployeeFormFields";
import { respond } from "../../pageHarness";
import { captureDownloads, workbookRows } from "../downloads";
import { rowCells } from "../pickers";
import { click, employees, fill, openTab } from "./employeeWorld";

describe("Excel copies", () => {
  it("writes the advances with nothing left on a paid one", async () => {
    const files = captureDownloads();
    const row = { id: 1, employee_id: 1, advance_date: "2026-05-04", amount: "200.00", first_name: "Alice" };
    const page = openTab(<FactoryEmployeeAdvancesTab />, {
      api: (api) =>
        api.get("/api/factory/employee-advances", [
          { ...row, remaining_balance: "150.00", fully_paid: false, last_name: "Uwase", notes: "Rent" },
          { ...row, id: 2, remaining_balance: "0.00", fully_paid: true, last_name: null, notes: null },
        ]),
    });
    await screen.findByTestId("row-advance-1");
    await click(page, "button-export-employee-advances");
    await click(page, "export-option-excel");
    await waitFor(() => expect(files).toHaveLength(1));
    const rows = await workbookRows(files[0]);
    expect(rows.find((cells) => cells.includes("Rent"))).toEqual(
      expect.arrayContaining(["Alice Uwase", 200, 150, "Open"])
    );
    expect(rows.find((cells) => cells.includes("Paid"))).not.toContain(0);
  });

  it("writes the insurance members", async () => {
    const files = captureDownloads();
    const member = { companyId: 1, startDate: "2026-01-10", amount: "25.50", notes: null, ledgerAccountId: null };
    const bare = { nationality: null, positionWorking: null, insuranceNumber: null, dob: null };
    const page = openTab(<FactoryInsurance />, {
      api: (api) =>
        api.get("/api/insurance/members", [
          { ...member, ...bare, id: 1, name: "Samir", active: true, dob: "1990-02-03", nationality: "Indian" },
          { ...member, ...bare, id: 2, name: "Rita", active: false },
        ]),
    });
    expect(await screen.findByRole("button", { name: "Activate" })).toHaveAttribute("data-testid", "button-toggle-2");
    await click(page, "button-export-insurance-members");
    await click(page, "export-option-excel");
    await waitFor(() => expect(files).toHaveLength(1));
    const rows = await workbookRows(files[0]);
    expect(rows.find((cells) => cells.includes("Samir"))).toEqual(
      expect.arrayContaining(["Indian", "03/02/1990", 25.5, "Active"])
    );
    expect(rows.find((cells) => cells.includes("Rita"))).toContain("Inactive");
  });
});

describe("tabs", () => {
  const TABS = ["employees", "payroll", "attendance", "advances", "bonuses", "withdrawals"];
  const access = (hiddenCostFields: string[]) => ({ companyId: 1, hasFactoryAccess: true, hiddenCostFields });

  it("opens the first tab a person may see", async () => {
    const page = openTab(<FactoryEmployeesHub />, {
      api: (api) =>
        api
          .get("/api/factory/my-access", access(["hide_tab_employees_employees", "hide_tab_employees_payroll"]))
          .get("/api/factory/employee-attendance", { employees, attendance: [] }),
    });
    expect(await screen.findByTestId("row-employee-1")).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Attendance",
      "Advances",
      "Bonuses",
      "Withdrawals",
    ]);
    await page.user.click(screen.getByRole("tab", { name: "Bonuses" }));
    expect(await screen.findByTestId("button-add-bonus")).toBeInTheDocument();
  });

  it("says so when every tab is hidden", async () => {
    openTab(<FactoryEmployeesHub />, {
      api: (api) => api.get("/api/factory/my-access", access(TABS.map((tab) => `hide_tab_employees_${tab}`))),
    });
    expect(await screen.findByTestId("restricted-tabs-state")).toBeVisible();
  });
});

describe("records with gaps", () => {
  it("finds bonuses in a period, leaving out those without a date", async () => {
    const page = openTab(<FactoryEmployeeBonusesTab />, {
      api: (api) =>
        api.get("/api/factory/employee-bonuses", [
          {
            id: 1,
            employeeId: 1,
            bonusDate: "2026-06-02",
            amount: "30.00",
            notes: null,
            firstName: "Alice",
            lastName: "Uwase",
            employeeCode: "E-1",
          },
          {
            id: 2,
            employeeId: 9,
            bonusDate: null,
            amount: "5.00",
            notes: null,
            firstName: null,
            lastName: null,
            employeeCode: null,
          },
          {
            id: 3,
            employeeId: 1,
            bonusDate: "2026-04-02",
            amount: "7.00",
            notes: null,
            firstName: "Alice",
            lastName: "Uwase",
            employeeCode: "E-1",
          },
        ]),
    });
    expect(await screen.findByTestId("bonus-name-2")).toHaveTextContent("Employee #9");
    await click(page, "button-bonus-filters");
    await click(page, "bonus-period-filter");
    await page.user.click(await screen.findByText("This Month"));
    await waitFor(() => expect(screen.queryByTestId("row-bonus-2")).not.toBeInTheDocument());
    expect(screen.queryByTestId("row-bonus-3")).not.toBeInTheDocument();
    expect(screen.getByTestId("bonus-total-banner")).toHaveTextContent("30.00");
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(await screen.findByTestId("row-bonus-3")).toBeInTheDocument();
    await click(page, "button-bonus-columns");
    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "Amount" }));
    await waitFor(() => expect(screen.getByTestId("row-bonus-1")).not.toHaveTextContent("30.00"));
  });

  it("warns that a list without a confirmed end cannot be filtered", async () => {
    const partial = respond(200, [{ ...employees[0], monthlySalary: null }]);
    openTab(<FactoryEmployeePayrollTab />, { api: (api) => api.get("/api/factory/employees", partial) });
    expect(await screen.findByText(/^The complete employee directory is not confirmed/)).toBeVisible();
  });

  it("does so for withdrawals too, showing an unknown balance as zero", async () => {
    const partial = respond(200, [{ ...employees[0], currentBalance: null }]);
    openTab(<FactoryEmployeeWithdrawalsTab />, { api: (api) => api.get("/api/factory/employees", partial) });
    expect(await screen.findByText(/^The complete employee directory is not confirmed/)).toBeVisible();
    expect(rowCells("row-employee-1")).toEqual(expect.arrayContaining([expect.stringContaining("0.00")]));
  });
});

it("lets every employee detail be typed", async () => {
  function Form() {
    const [values, setValues] = useState({
      firstName: "",
      lastName: "",
      code: "",
      phone: "",
      department: "",
      joinDate: "",
      monthlySalary: "",
    });
    return (
      <>
        <EmployeeFormFields values={values} onChange={(key, value) => setValues((now) => ({ ...now, [key]: value }))} />
        <p data-testid="typed">{Object.values(values).join("|")}</p>
      </>
    );
  }
  openTab(<Form />);
  fill("input-first-name", "Alice");
  fill("input-last-name", "Uwase");
  fill("input-code", "E-7");
  fill("input-phone", "0788");
  fill("input-department", "Office");
  fill("input-join-date", "2026-06-01");
  fill("input-monthly-salary", "500");
  expect(screen.getByTestId("typed")).toHaveTextContent("Alice|Uwase|E-7|0788|Office|2026-06-01|500");
  expect(screen.getByLabelText("Join Date *")).toHaveValue("2026-06-01");
});
