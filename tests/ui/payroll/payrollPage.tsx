/** The whole ERP Payroll page (/payroll) with two employees, two workers and a second company. */
import React from "react";
import { afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { CompanyContext, useCompany } from "@/contexts/CompanyContext";
import Payroll from "@/pages/payroll/Payroll";
import type { Company } from "@/contexts/useCompanySelectionState";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

// The open tab lives in the real window location, not the router.
afterEach(() => window.history.replaceState(null, "", "/"));

function person(id: number, type: "Employee" | "Worker", fields: Record<string, unknown>) {
  return {
    id,
    companyId: 1,
    code: `P${id}`,
    firstName: "Person",
    lastName: String(id),
    email: null,
    phone: null,
    department: null,
    employeeType: type,
    joinDate: "2025-01-15",
    monthlySalary: "100.00",
    monthlySalaryZmw: null,
    active: true,
    currentBalance: "0.00",
    calculatedBalance: "0.00",
    totalDeposits: "0.00",
    totalWithdrawals: "0.00",
    salesBonusPct: null,
    salesBonusPctLocationId: null,
    salesBonusPctSourceCompanyId: null,
    balesBonusRate: null,
    ...fields,
  };
}

/** Rows as GET /api/employees returns them. */
export const PEOPLE = [
  person(1, "Employee", {
    code: "ALI",
    firstName: "Alice",
    lastName: "Adams",
    department: "Office",
    monthlySalary: "1000.00",
    calculatedBalance: "250.00",
    currentBalance: "250.00",
    totalDeposits: "900.00",
    totalWithdrawals: "650.00",
    salesBonusPct: "0.5",
    salesBonusPctLocationId: 21,
    salesBonusPctSourceCompanyId: 2,
    balesBonusRate: "2",
  }),
  person(2, "Employee", {
    code: "BEN",
    firstName: "Ben",
    lastName: "Boro",
    monthlySalary: "0",
    calculatedBalance: "-40.00",
  }),
  person(3, "Employee", { code: "CAL", firstName: "Cal", lastName: "Cole", active: false }),
  person(4, "Worker", { code: "WIL", firstName: "Will", lastName: "Wade", department: "Yard", monthlySalary: "60.00" }),
  person(5, "Worker", { code: "ZOE", firstName: "Zoe", lastName: "Zulu", monthlySalary: "80.50" }),
  person(6, "Worker", { code: "OLD", firstName: "Otto", lastName: "Old", active: false, monthlySalary: "10.00" }),
];

const PARTNER: Company = { id: 2, code: "P", name: "Partner", active: true, role: "Admin", companyType: "erp" };

function SecondCompany({ children }: { children: React.ReactNode }) {
  const company = useCompany();
  const value = React.useMemo(() => ({ ...company, companies: [...company.companies, PARTNER] }), [company]);
  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

export function openPayroll(section = "employees", options: RenderPageOptions = {}): RenderedPage {
  window.history.replaceState(null, "", `/payroll?section=${section}`);
  return renderPage(
    <SecondCompany>
      <Payroll />
    </SecondCompany>,
    {
      route: `/payroll?section=${section}`,
      confirmHost: true,
      ...options,
      api: (api) => {
        api.get("/api/employees", PEOPLE);
        api.get("/api/payroll/employees-with-balances", PEOPLE);
        api.get("/api/bank-accounts", [{ id: 30, companyId: 1, code: "B1", name: "Main Bank", bankName: "RawBank" }]);
        api.get("/api/ledger-accounts", [
          { id: 40, code: "1001", name: "Till", accountType: "Cash", subType: null, parentId: null },
          { id: 41, code: "5001", name: "Rent", accountType: "Expense", subType: null, parentId: null },
        ]);
        api.get("/api/employee-groups", [
          { id: 7, companyId: 1, name: "Office staff", description: null, groupType: "Employee" },
          { id: 8, companyId: 1, name: "Yard", description: null, groupType: "Worker" },
        ]);
        // The row id is the membership's, not the employee's.
        api.get("/api/employee-groups/7/members", [
          {
            id: 501,
            employeeId: 1,
            employeeCode: "ALI",
            firstName: "Alice",
            lastName: "Adams",
            email: null,
            department: "Office",
          },
        ]);
        api.get("/api/worker-groups/with-members", [
          { id: 8, companyId: 1, name: "Yard", description: null, groupType: "Worker", members: [PEOPLE[3]] },
        ]);
        api.get("/api/payroll/bonus-locations", {
          locations: [
            { id: 11, name: "Main shop", companyId: 1, companyName: "Test Co", hasSales: true },
            { id: 21, name: "Partner shop", companyId: 2, companyName: "Partner", hasSales: true },
          ],
        });
        api.get("/api/payroll/worker-payments-summary", { totalPaid: "0" });
        api.get("/api/employees/1/bale-rates", [
          { id: 1, employeeId: 1, locationId: 11, rate: "1.5", sourceCompanyId: null },
        ]);
        api.get("/api/employees/1/bale-pct-rates", [
          { id: 2, employeeId: 1, locationId: 21, pct: "0.2", sourceCompanyId: 2 },
        ]);
        options.api?.(api);
      },
    }
  );
}

export async function openEmployees(options: RenderPageOptions = {}): Promise<RenderedPage> {
  const page = openPayroll("employees", options);
  await screen.findByTestId("card-employee-1");
  return page;
}

export async function openWorkers(options: RenderPageOptions = {}): Promise<RenderedPage> {
  const page = openPayroll("workers", options);
  await screen.findByTestId("card-worker-4");
  return page;
}

/** Leaving a dialog with typed amounts asks first. */
export async function cancelAndDiscard(page: RenderedPage, cancelTestId: string) {
  await page.user.click(screen.getByTestId(cancelTestId));
  await page.user.click(await screen.findByRole("button", { name: "Discard" }));
}
