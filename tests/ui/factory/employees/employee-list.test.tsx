/** The factory employee directory: adding, editing, ending and restarting contracts, filters and exports. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactoryEmployees from "@/pages/factory/employees/FactoryEmployees";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, workbookRows } from "../downloads";

const PATH = "/api/factory/employees";
const employee = (id: number, firstName: string, extra: object = {}) => ({
  id,
  code: `E${id}`,
  firstName,
  lastName: "Doe",
  phone: "024",
  department: "Sorting",
  monthlySalary: "300.00",
  currentBalance: "0",
  totalDeposits: "0",
  totalWithdrawals: "0",
  active: true,
  joinDate: "2026-01-05",
  employeeType: "Employee",
  ...extra,
});
const STAFF = [
  employee(12, "Owed", { currentBalance: "50" }),
  employee(2, "Debtor", { currentBalance: "-20.5", department: "Loading" }),
  employee(3, "Clear", { code: null, department: null, phone: null }),
  employee(4, "Left", { active: false }),
];
const open = (options: RenderPageOptions = {}) =>
  renderPage(<FactoryEmployees />, {
    appMode: "factory",
    ...options,
    api: (api) => {
      api.get(PATH, respond(200, STAFF, { "X-Has-More": "false" }));
      api.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      options.api?.(api);
    },
  });
const rows = () => screen.queryAllByTestId(/^row-employee-/).map((row) => row.dataset.testid);

describe("Factory employees", () => {
  it("lists the employees behind the status card that was clicked", async () => {
    const page = open();
    await screen.findByTestId("row-employee-2");
    await page.user.click(screen.getByTestId("people-kpi-inactive"));
    await waitFor(() => expect(rows()).toEqual(["row-employee-4"]));
    await page.user.click(screen.getByTestId("people-kpi-total"));
    await waitFor(() => expect(rows()).toHaveLength(4));
    await page.user.click(screen.getByTestId("people-kpi-active"));
    await waitFor(() => expect(rows()).toHaveLength(3));
  });

  it("adds an employee who joins today by default", async () => {
    let answer: object = respond(409, { message: "Code already used" });
    const page = open({ api: (api) => api.post(PATH, () => answer) });
    await screen.findByTestId("row-employee-2");
    await page.user.click(screen.getByTestId("button-create-employee"));
    const dialog = within(await screen.findByTestId("dialog-employee-form"));
    const [first, last] = dialog.getAllByRole("textbox");
    await page.user.type(first, "New");
    await page.user.type(last, "Person");
    await page.user.click(dialog.getByTestId("button-save"));
    expect(await screen.findByText("Code already used")).toBeInTheDocument();
    answer = employee(9, "New");
    await page.user.click(dialog.getByTestId("button-save"));
    expect(await screen.findByText("Employee created")).toBeInTheDocument();
    const now = new Date();
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0"));
    expect(page.sent("POST", PATH).at(-1)).toMatchObject({
      firstName: "New",
      lastName: "Person",
      joinDate: today.join("-"),
    });
  });

  it("edits an employee, and says when that is refused", async () => {
    let answer: object = respond(400, { message: "Salary is invalid" });
    const page = open({ api: (api) => api.patch(`${PATH}/3`, () => answer) });
    await page.user.click(await screen.findByTestId("button-edit-employee-3"));
    const dialog = within(await screen.findByTestId("dialog-employee-form"));
    fireEvent.change(dialog.getByDisplayValue("Clear"), { target: { value: "Clara" } });
    await page.user.click(dialog.getByTestId("button-save"));
    expect(await screen.findByText("Salary is invalid")).toBeInTheDocument();
    answer = employee(3, "Clara");
    await page.user.click(dialog.getByTestId("button-save"));
    expect(await screen.findByText("Employee updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${PATH}/3`).at(-1)).toMatchObject({ firstName: "Clara", department: "" });
  });

  it("shows what is owed before ending a contract", async () => {
    let answer: object = respond(500, { message: "Server busy" });
    const page = open({ api: (api) => api.patch(`${PATH}/12`, () => answer) });
    await screen.findByTestId("row-employee-2");
    for (const [id, notice] of [
      [2, /Employee owes: \$20\.50/],
      [3, /Balance is clear/],
      [12, /Outstanding balance: \$50\.00/],
    ] as const) {
      await page.user.click(screen.getByTestId(`button-end-contract-${id}`));
      const dialog = within(await screen.findByRole("dialog", { name: "End Contract" }));
      expect(dialog.getByText(notice)).toBeInTheDocument();
      if (id === 12) break;
      await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    }
    await page.user.click(screen.getByTestId("button-confirm-end-contract"));
    expect(await screen.findByText("Server busy")).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-confirm-end-contract"));
    expect(await screen.findByText("Employee has been deactivated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${PATH}/12`).at(-1)).toEqual({ active: false });
  });

  it("restarts a contract from the inactive list", async () => {
    let answer: object = respond(500, { message: "Server busy" });
    const page = open({ api: (api) => api.patch(`${PATH}/4`, () => answer) });
    await screen.findByTestId("row-employee-2");
    expect(rows()).toEqual(["row-employee-2", "row-employee-12", "row-employee-3"]);
    await page.user.click(screen.getByTestId("select-employee-status"));
    await page.user.click(await screen.findByRole("option", { name: "Inactive" }));
    await page.user.click(screen.getByTestId("button-reactivate-4"));
    expect(await screen.findByText("Server busy")).toBeInTheDocument();
    answer = {};
    await page.user.click(screen.getByTestId("button-reactivate-4"));
    expect(await screen.findByText("Employee reactivated")).toBeInTheDocument();
  });

  it("narrows by department and name, exports what is shown, and opens a person", async () => {
    const saved = captureDownloads();
    const page = open();
    await screen.findByTestId("row-employee-2");
    await page.user.click(screen.getByTestId("button-toggle-filters"));
    await page.user.click(screen.getByTestId("select-employee-department"));
    await page.user.click(await screen.findByRole("option", { name: "Loading" }));
    expect(rows()).toEqual(["row-employee-2"]);
    for (const format of ["excel", "pdf"]) {
      const before = saved.length;
      await page.user.click(screen.getByTestId("button-people-export"));
      await page.user.click(await screen.findByTestId(`button-export-employees-${format}`));
      await waitFor(() => expect(saved).toHaveLength(before + 1), { timeout: 15_000 });
    }
    expect((await workbookRows(saved[0])).flat()).toContain("Total Employees: 1");
    await page.user.click(screen.getByTestId("button-clear-filters"));
    await page.user.type(screen.getByTestId("input-employee-search"), "zzz");
    expect(await screen.findByText("Try adjusting your search or filters")).toBeInTheDocument();
    await page.user.clear(screen.getByTestId("input-employee-search"));
    await page.user.click(screen.getByTestId("row-employee-2"));
    expect(page.path()).toBe("/factory/employees/2");
  }, 60_000);

  it("offers a retry when the list could not be loaded", async () => {
    let answer: object = respond(500, {});
    const page = open({ api: (api) => api.get(PATH, () => answer) });
    const retry = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    answer = respond(200, STAFF, { "X-Has-More": "false" });
    await page.user.click(retry);
    expect(await screen.findByTestId("row-employee-2")).toBeInTheDocument();
  });
});
