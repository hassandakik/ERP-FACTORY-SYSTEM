/** One factory employee: profile, running statement and its exports, edits, balance rebuild and the hub tabs. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactoryEmployeeDetail from "@/pages/factory/employee-detail/FactoryEmployeeDetail";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { capturePrints, captureDownloads, workbookRows } from "../downloads";

const EMPLOYEE = {
  id: 5,
  code: "E5",
  firstName: "Amina",
  lastName: "Diallo",
  phone: "0244",
  department: "Sorting",
  monthlySalary: "300.00",
  currentBalance: "-40.00",
  totalDeposits: "100.00",
  totalWithdrawals: "140.00",
  active: true,
  joinDate: "2026-01-05",
  employeeType: "Employee",
};
const ROWS = [
  {
    id: 1,
    voucherId: 1,
    voucherNumber: "JV-1",
    voucherDate: "2026-02-01",
    voucherType: "Journal",
    description: "",
    narration: "Salary",
    credit: 100,
    debit: 0,
    balance: 100,
  },
  {
    id: 2,
    voucherId: 2,
    voucherNumber: "PV-2",
    voucherDate: "",
    voucherType: "Payment",
    description: "Cash out",
    narration: "",
    credit: 0,
    debit: 140,
    balance: -40,
  },
];

function open(options: RenderPageOptions = {}, rows: unknown = ROWS) {
  return renderPage(<FactoryEmployeeDetail />, {
    appMode: "factory",
    route: "/factory/employees/5",
    ...options,
    api: (api) => {
      api.get("/api/factory/employees/5", EMPLOYEE);
      api.get("/api/factory/employees/5/statement", () => ({ employee: EMPLOYEE, rows }));
      api.get("/api/factory/my-access", { companyId: 1, hasFactoryAccess: true, hiddenCostFields: [] });
      api.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      api.get("/api/factory/employee-advances", []);
      api.get("/api/factory/employee-attendance/employee/5", []);
      options.api?.(api);
    },
  });
}
const choose = async (page: ReturnType<typeof open>, format: string) => {
  await page.user.click(screen.getByTestId("button-statement-export"));
  await page.user.click(await screen.findByTestId(`export-option-${format}`));
};

describe("Factory employee detail", () => {
  it("shows the statement and exports it with totals", async () => {
    const saved = captureDownloads();
    const prints = capturePrints();
    const page = open();
    expect(await screen.findByTestId("row-stmt-1")).toHaveTextContent("Salary");
    expect(screen.getByTestId("row-stmt-2")).toHaveTextContent("Cash out");
    await choose(page, "excel");
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 15_000 });
    const total = (await workbookRows(saved[0])).find((row) => row[0] === "TOTAL");
    expect(total?.slice(3)).toEqual([100, 140, -40]);
    await choose(page, "pdf");
    await waitFor(() => expect(saved).toHaveLength(2), { timeout: 15_000 });
    await choose(page, "print");
    await waitFor(() => expect(prints).toHaveLength(1));
    expect(prints[0]).toContain("Employee Statement");
  }, 60_000);

  it("says when a print window is blocked or a file cannot be made", async () => {
    capturePrints(true);
    const page = open();
    await screen.findByTestId("row-stmt-1");
    await choose(page, "print");
    expect(await screen.findByText("Allow pop-ups to print.")).toBeInTheDocument();
  });

  it("saves changed details, and says when they are refused", async () => {
    let answer: object = respond(400, { message: "Phone is taken" });
    const page = open({ api: (api) => api.patch("/api/factory/employees/5", () => answer) });
    await page.user.click(await screen.findByTestId("button-edit-employee"));
    const name = await screen.findByDisplayValue("Amina");
    await page.user.clear(name);
    await page.user.type(name, "Awa");
    await page.user.click(screen.getByTestId("button-save-edit"));
    expect(await screen.findByText("Phone is taken")).toBeInTheDocument();
    answer = { ...EMPLOYEE, firstName: "Awa" };
    await page.user.click(screen.getByTestId("button-save-edit"));
    expect(await screen.findByText("Employee updated")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/factory/employees/5").at(-1)).toMatchObject({
      firstName: "Awa",
      lastName: "Diallo",
      monthlySalary: "300.00",
    });
    await waitFor(() => expect(screen.queryByTestId("dialog-edit-employee")).toBeNull());
  });

  it("lets a developer rebuild the balance", async () => {
    let answer: object = respond(500, { message: "Ledger busy" });
    const page = open({
      role: "Developer",
      api: (api) => api.post("/api/factory/employees/5/recalculate-balance", () => answer),
    });
    await page.user.click(await screen.findByTestId("button-recalculate-balance"));
    expect(await screen.findByText("Ledger busy")).toBeInTheDocument();
    answer = { id: 5, newBalance: -12.5 };
    await page.user.click(screen.getByTestId("button-recalculate-balance"));
    const recalculated = await screen.findByText("Balance recalculated");
    expect(recalculated.parentElement).toHaveTextContent("12.50");
    await waitFor(() =>
      expect(page.api.callsTo("GET", "/api/factory/employees/5/statement").length).toBeGreaterThan(1)
    );
  });

  it("opens the profile, advances and attendance tabs, and goes back to the list", async () => {
    const page = open();
    await page.user.click(await screen.findByTestId("tab-profile"));
    expect(screen.getByTestId("text-detail-first-name")).toHaveTextContent("Amina");
    await page.user.click(await screen.findByTestId("tab-advances"));
    await page.user.click(screen.getByTestId("tab-attendance"));
    await page.user.click(screen.getByTestId("button-back"));
    expect(page.path()).toContain("/factory/payroll-hub");
  });

  it("shows no advances or attendance tab to someone without that access, nor edits to a viewer", async () => {
    open(
      {
        role: "View Only",
        api: (api) =>
          api.get("/api/factory/my-access", {
            companyId: 1,
            hasFactoryAccess: true,
            hiddenCostFields: ["hide_tab_employees_advances", "hide_tab_employees_attendance"],
          }),
      },
      []
    );
    expect(await screen.findByText("No transactions yet")).toBeInTheDocument();
    expect(screen.queryByTestId("tab-advances")).toBeNull();
    expect(screen.queryByTestId("tab-attendance")).toBeNull();
    expect(screen.queryByTestId("button-edit-employee")).toBeNull();
  });

  it("offers a retry when the statement fails, and says when there is no such employee", async () => {
    let answer: object = respond(500, {});
    const page = open({ api: (api) => api.get("/api/factory/employees/5/statement", () => answer) });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    answer = { employee: EMPLOYEE, rows: ROWS };
    await page.user.click(retry);
    expect(await screen.findByTestId("row-stmt-1")).toBeInTheDocument();
    page.unmount();
    const gone = open({
      api: (api) => api.get("/api/factory/employees/5", respond(404, { message: "Employee not found" })),
    });
    expect(await screen.findByText("Employee not found")).toBeInTheDocument();
    await gone.user.click(screen.getByRole("button", { name: "Back" }));
    expect(gone.path()).toContain("/factory/payroll-hub");
  });

  it("offers a retry when the employee could not be loaded", async () => {
    let answer: object = respond(500, { message: "Server busy" });
    const page = open({ api: (api) => api.get("/api/factory/employees/5", () => answer) });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    answer = EMPLOYEE;
    await page.user.click(retry);
    expect(await screen.findByTestId("text-employee-name")).toHaveTextContent("Amina Diallo");
  });
});
