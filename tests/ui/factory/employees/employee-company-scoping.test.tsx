/**
 * Factory employee screens read only the selected company's records: every
 * employee read is cached under the selected company's id (URL first, so
 * prefix invalidation still works), nothing is requested until a company is
 * selected, and per-employee selections do not survive a company switch.
 *
 * Replaces the source-text checks formerly in
 * tests/factory-unification-employee-scoping.test.ts:
 *   - attendance tab: companyQueryKey(...) for employee-attendance, .../employee and the
 *     employees picker, `enabled: Boolean(selectedCompany?.id)`, PerEmployeeView keyed by
 *     company, and the save guard `if (!selectedCompany?.id || !data?.employees?.length)`
 *       -> "Employee attendance ..." describe
 *   - advances / bonuses / withdrawals: employees key carries the company, never the bare
 *     ["/api/factory/employees"] key, fetch gated on a company, and the advances / bonuses
 *     list keys carry company then filters      -> "Employee advances, bonuses and withdrawals ..."
 *   - FactoryEmployees list key, FactoryEmployeeDetail detail / statement / ledger picker keys,
 *     detail reads gated on company and employee id -> "Employee list and detail ..."
 *   - companyQueryKey URL prefix and distinct company identities -> last describe
 */
import React from "react";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { activateCompanyCacheScope, rememberVerifiedServerCompanyRevision } from "@/lib/companyCacheScope";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { queryClient } from "@/lib/queryClient";
import FactoryEmployeeAttendanceTab from "@/pages/factory/payroll-hub/FactoryEmployeeAttendanceTab";
import FactoryEmployeeAdvancesTab from "@/pages/factory/payroll-hub/FactoryEmployeeAdvancesTab";
import FactoryEmployeeBonusesTab from "@/pages/factory/payroll-hub/FactoryEmployeeBonusesTab";
import FactoryEmployeeWithdrawalsTab from "@/pages/factory/payroll-hub/FactoryEmployeeWithdrawalsTab";
import FactoryEmployees from "@/pages/factory/employees/FactoryEmployees";
import FactoryEmployeeDetail from "@/pages/factory/employee-detail/FactoryEmployeeDetail";
import { renderPage, respond, type RenderPageOptions, type RenderedPage } from "../../pageHarness";
import { buildSession } from "../../pageHarnessSession";
import { FACTORY_AXE } from "../invoices/factoryTestKit";

const COMPANY = 77;
const OTHER = 88;
const TODAY = "2026-06-15";

const employee = (id: number, firstName: string, lastName: string) => ({
  id,
  code: `E${id}`,
  firstName,
  lastName,
  phone: null,
  department: "Sorting",
  monthlySalary: "300.00",
  currentBalance: "40.00",
  totalDeposits: "100.00",
  totalWithdrawals: "60.00",
  active: true,
  joinDate: "2026-01-05",
  employeeType: "Permanent",
});
const AMINA = employee(5, "Amina", "Diallo");
const KOFI = employee(9, "Kofi", "Mensah");

const companyFor = (id: number | null): Company | null =>
  id === null ? null : buildSession({ company: { id, name: `Company ${id}`, companyType: "factory" } }).company;

let switchCompany: (id: number) => void = () => {};

/**
 * Overrides the harness's fixed company with one the test can switch, the way
 * CompanyProvider re-renders the workspace after a company change.
 */
function SwitchableCompany({ initial, children }: { initial: number | null; children: React.ReactNode }) {
  const [selectedCompany, setSelectedCompany] = React.useState(() => companyFor(initial));
  switchCompany = (id) => setSelectedCompany(companyFor(id));
  const value = {
    selectedCompany,
    companies: selectedCompany ? [selectedCompany] : [],
    isLoading: false,
    isCheckingCompanySession: false,
    error: null,
    selectCompany: async () => true,
  };
  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

function renderScreen(
  ui: React.ReactElement,
  company: number | null,
  options: Omit<RenderPageOptions, "company" | "appMode" | "axe"> = {}
): RenderedPage {
  return renderPage(<SwitchableCompany initial={company}>{ui}</SwitchableCompany>, {
    ...options,
    company: { id: company ?? COMPANY, companyType: "factory" },
    appMode: "factory",
    axe: FACTORY_AXE,
  });
}

function moveToCompany(id: number) {
  act(() => {
    activateCompanyCacheScope(id);
    rememberVerifiedServerCompanyRevision(id, "test-revision");
    switchCompany(id);
  });
}

const cachedKeys = (url: string) =>
  queryClient
    .getQueryCache()
    .getAll()
    .map((query) => query.queryKey)
    .filter((key) => key[0] === url);

async function expectKey(url: string, key: readonly unknown[]) {
  await waitFor(() => expect(cachedKeys(url)).toContainEqual(key));
}

/** Give enabled queries time to start before asserting that none did. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

afterEach(() => cleanup());

describe("Employee attendance is isolated to the selected company", () => {
  const attendanceApi = (page: { get: (path: string, body: unknown) => unknown }) => {
    page.get("/api/factory/employee-attendance", { employees: [AMINA, KOFI], attendance: [] });
    page.get("/api/factory/employees", [AMINA, KOFI]);
    page.get("/api/factory/employee-attendance/employee/:id", []);
  };

  it("caches the daily sheet, employee picker and per-employee records under the company", async () => {
    const page = renderScreen(<FactoryEmployeeAttendanceTab />, COMPANY, { api: attendanceApi });
    expect(await screen.findByTestId("row-employee-5")).toBeInTheDocument();
    await expectKey("/api/factory/employee-attendance", ["/api/factory/employee-attendance", COMPANY, TODAY]);

    await page.user.click(screen.getByTestId("button-mode-per-employee"));
    await expectKey("/api/factory/employees", companyQueryKey("/api/factory/employees", COMPANY));
    await page.user.click(screen.getByTestId("select-employee"));
    await page.user.click(await screen.findByRole("option", { name: /Amina Diallo/ }));
    await expectKey("/api/factory/employee-attendance/employee", [
      "/api/factory/employee-attendance/employee",
      COMPANY,
      5,
      TODAY,
      TODAY,
    ]);
    await waitFor(() =>
      expect(page.api.callsTo("GET", "/api/factory/employee-attendance/employee/5")).not.toHaveLength(0)
    );
  });

  it("requests no attendance, employee or per-employee records without a selected company", async () => {
    const page = renderScreen(<FactoryEmployeeAttendanceTab />, null, { api: attendanceApi });
    await page.user.click(screen.getByTestId("button-mode-per-employee"));
    await settle();
    expect(page.api.callsTo("GET", "/api/factory/employee-attendance")).toHaveLength(0);
    expect(page.api.callsTo("GET", "/api/factory/employees")).toHaveLength(0);
    expect(page.api.callsTo("GET", /^\/api\/factory\/employee-attendance\/employee\//)).toHaveLength(0);
    // No company: the picker has no employees to offer.
    await page.user.click(screen.getByTestId("select-employee"));
    expect(screen.queryAllByRole("option")).toHaveLength(0);
  });

  it("drops the per-employee selection when the company changes", async () => {
    const page = renderScreen(<FactoryEmployeeAttendanceTab />, COMPANY, { api: attendanceApi });
    await page.user.click(screen.getByTestId("button-mode-per-employee"));
    await page.user.click(screen.getByTestId("select-employee"));
    await page.user.click(await screen.findByRole("option", { name: /Amina Diallo/ }));
    expect(screen.getByTestId("select-employee")).toHaveTextContent("Amina Diallo");
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/employee-attendance/employee/5")).toHaveLength(1));

    moveToCompany(OTHER);
    expect(screen.getByTestId("select-employee")).toHaveTextContent("Select employee");
    await expectKey("/api/factory/employees", companyQueryKey("/api/factory/employees", OTHER));
    await settle();
    // Company 77's employee is not re-read under company 88.
    expect(page.api.callsTo("GET", "/api/factory/employee-attendance/employee/5")).toHaveLength(1);
  });

  it("saves the daily sheet only once the company's employees have loaded", async () => {
    const page = renderScreen(<FactoryEmployeeAttendanceTab />, COMPANY, {
      api: (api) => {
        api.get("/api/factory/employee-attendance", ({ query }) =>
          query.get("date") === TODAY ? { employees: [AMINA], attendance: [] } : { employees: [], attendance: [] }
        );
        api.post("/api/factory/employee-attendance/bulk", { ok: true });
      },
    });
    const save = await screen.findByTestId("button-save-attendance");
    await waitFor(() => expect(save).toBeEnabled());
    await page.user.click(save);
    await waitFor(() => expect(page.sent("POST", "/api/factory/employee-attendance/bulk")).toHaveLength(1));
    expect(page.sent("POST", "/api/factory/employee-attendance/bulk")[0]).toMatchObject({
      records: [{ employeeId: 5, attendanceDate: TODAY, status: "Present" }],
    });

    // A day with no employees for this company offers nothing to save.
    await page.user.clear(screen.getByTestId("input-attendance-date"));
    await page.user.type(screen.getByTestId("input-attendance-date"), "2026-06-14");
    await waitFor(() => expect(within(document.body).queryByTestId("row-employee-5")).not.toBeInTheDocument());
    expect(screen.getByTestId("button-save-attendance")).toBeDisabled();
    expect(page.sent("POST", "/api/factory/employee-attendance/bulk")).toHaveLength(1);
  });
});

describe("Employee advances, bonuses and withdrawals are company-scoped", () => {
  const TABS: Array<[string, React.ComponentType]> = [
    ["FactoryEmployeeAdvancesTab", FactoryEmployeeAdvancesTab],
    ["FactoryEmployeeBonusesTab", FactoryEmployeeBonusesTab],
    ["FactoryEmployeeWithdrawalsTab", FactoryEmployeeWithdrawalsTab],
  ];

  // Withdrawals read the complete employee directory, cached under its own company-scoped key.
  const employeeListKey: Record<string, readonly unknown[]> = {
    FactoryEmployeeAdvancesTab: companyQueryKey("/api/factory/employees", COMPANY),
    FactoryEmployeeBonusesTab: companyQueryKey("/api/factory/employees", COMPANY),
    FactoryEmployeeWithdrawalsTab: companyQueryKey(
      "/api/factory/employees",
      COMPANY,
      "withdrawal-directory",
      companyFor(COMPANY)?.role
    ),
  };

  it.each(TABS)("%s keys the employee list to the company and never to the bare URL", async (name, Tab) => {
    renderScreen(<Tab />, COMPANY, { api: (api) => api.get("/api/factory/employees", [AMINA]) });
    await expectKey("/api/factory/employees", employeeListKey[name]);
    expect(cachedKeys("/api/factory/employees")).not.toContainEqual(["/api/factory/employees"]);
    for (const key of cachedKeys("/api/factory/employees")) expect(key[1]).toBe(COMPANY);
  });

  it.each(TABS)("%s requests no employees without a selected company", async (_name, Tab) => {
    const page = renderScreen(<Tab />, null);
    await settle();
    expect(page.api.callsTo("GET", "/api/factory/employees")).toHaveLength(0);
    expect(page.api.calls.filter((call) => call.path.startsWith("/api/factory/employee"))).toHaveLength(0);
  });

  it("keys advances by company, then status and employee filters", async () => {
    const page = renderScreen(<FactoryEmployeeAdvancesTab />, COMPANY);
    await expectKey(
      "/api/factory/employee-advances",
      companyQueryKey("/api/factory/employee-advances", COMPANY, "open", "all")
    );
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/employee-advances")).not.toHaveLength(0));
    expect(page.api.callsTo("GET", "/api/factory/employee-advances")[0].query.get("status")).toBe("open");
  });

  it("keys bonuses by company, then employee filter", async () => {
    const page = renderScreen(<FactoryEmployeeBonusesTab />, COMPANY);
    await expectKey("/api/factory/employee-bonuses", companyQueryKey("/api/factory/employee-bonuses", COMPANY, "all"));
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/employee-bonuses")).not.toHaveLength(0));
  });
});

describe("Employee list and detail are keyed to the company", () => {
  const detailApi = (api: Parameters<NonNullable<RenderPageOptions["api"]>>[0]) => {
    api.get("/api/factory/employees/12", { ...AMINA, id: 12 });
    api.get("/api/factory/employees/12/statement", { employee: { ...AMINA, id: 12 }, rows: [] });
    api.get("/api/ledger-accounts", [{ id: 3, name: "Cash", code: "1000", accountType: "Cash" }]);
  };

  it("caches the employee list under the company", async () => {
    renderScreen(<FactoryEmployees />, COMPANY, { api: (api) => api.get("/api/factory/employees", [AMINA]) });
    await expectKey(
      "/api/factory/employees",
      companyQueryKey("/api/factory/employees", COMPANY, "directory", companyFor(COMPANY)?.role ?? null)
    );
    for (const key of cachedKeys("/api/factory/employees")) expect(key[1]).toBe(COMPANY);
  });

  it("filters the confirmed complete directory without changing employee KPI totals", async () => {
    const page = renderScreen(<FactoryEmployees />, COMPANY, {
      api: (api) =>
        api.get(
          "/api/factory/employees",
          respond(200, [AMINA, { ...KOFI, department: "Loading" }], { "X-Has-More": "false" })
        ),
    });
    await screen.findByTestId("row-employee-5");
    const summary = screen.getByTestId("employees-summary").textContent;
    await page.user.click(screen.getByTestId("factory-employee-directory-desktop-department"));
    const picker = await screen.findByRole("dialog", { name: "Department column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Sorting" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply", exact: true }));
    expect(screen.getByTestId("row-employee-5")).toBeInTheDocument();
    expect(screen.queryByTestId("row-employee-9")).toBeNull();
    expect(screen.getByTestId("factory-employee-directory-filtered")).toHaveTextContent("Showing 1 of 2");
    expect(screen.getByTestId("employees-summary").textContent).toBe(summary);
    expect(screen.queryByTestId("factory-employee-directory-desktop-phone")).toBeNull();
    expect(screen.queryByTestId("factory-employee-directory-desktop-salary")).toBeNull();
    expect(screen.queryByTestId("factory-employee-directory-desktop-balance")).toBeNull();
    await page.user.click(within(screen.getByTestId("factory-employee-directory-filtered")).getByRole("button"));
    expect(screen.getByTestId("row-employee-9")).toBeInTheDocument();
  });

  it("does not expose partial employee directory facets", async () => {
    renderScreen(<FactoryEmployees />, COMPANY, {
      api: (api) => api.get("/api/factory/employees", respond(200, [AMINA], { "X-Has-More": "true" })),
    });
    expect(await screen.findByTestId("factory-employee-directory-incomplete")).toBeInTheDocument();
    expect(screen.getByTestId("row-employee-5")).toBeInTheDocument();
    expect(screen.queryByTestId("factory-employee-directory-filters")).toBeNull();
  });

  it("caches the employee, statement and ledger picker under the company", async () => {
    const page = renderScreen(<FactoryEmployeeDetail />, COMPANY, {
      route: "/factory/employees/12",
      api: detailApi,
    });
    await expectKey("/api/factory/employees", companyQueryKey("/api/factory/employees", COMPANY, 12));
    await expectKey("/api/factory/employees", companyQueryKey("/api/factory/employees", COMPANY, 12, "statement"));
    const picker = "/api/ledger-accounts?includeHidden=true&profile=picker";
    await expectKey(picker, companyQueryKey(picker, COMPANY));
    await waitFor(() => expect(page.api.callsTo("GET", "/api/factory/employees/12")).toHaveLength(1));
    expect(page.api.callsTo("GET", "/api/factory/employees/12/statement")).toHaveLength(1);
  });

  it("reads no employee, statement or picker without a selected company", async () => {
    const page = renderScreen(<FactoryEmployeeDetail />, null, { route: "/factory/employees/12", api: detailApi });
    await settle();
    expect(page.api.callsTo("GET", "/api/factory/employees/12")).toHaveLength(0);
    expect(page.api.callsTo("GET", "/api/factory/employees/12/statement")).toHaveLength(0);
    expect(page.api.callsTo("GET", "/api/ledger-accounts")).toHaveLength(0);
  });

  it("reads no employee or statement off an employee route without an id", async () => {
    const page = renderScreen(<FactoryEmployeeDetail />, COMPANY, { route: "/factory/employees", api: detailApi });
    await settle();
    expect(page.api.calls.filter((call) => /^\/api\/factory\/employees\/\d+/.test(call.path))).toHaveLength(0);
  });
});

describe("companyQueryKey", () => {
  it("preserves the URL prefix and gives each company its own cache identity", () => {
    const a = companyQueryKey("/api/factory/employees", 101);
    const b = companyQueryKey("/api/factory/employees", 202);
    expect(a[0]).toBe("/api/factory/employees");
    expect(a).not.toEqual(b);
  });
});
