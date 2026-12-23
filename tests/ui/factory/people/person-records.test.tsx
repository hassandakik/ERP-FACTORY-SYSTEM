/** What a worker's and an employee's page share: attendance history, its exports, and advances. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { EmployeeAdvancesCard } from "@/pages/factory/people/EmployeeAdvancesCard";
import { PersonAttendancePanel } from "@/pages/factory/people/PersonAttendancePanel";
import { exportPeopleTableExcel, exportPeopleTablePdf } from "@/pages/factory/people/peopleExport";
import { respond, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, capturePrints, workbookRows } from "../downloads";
import { rowCells } from "../pickers";
import { click, openTab } from "../payroll-hub/employeeWorld";

const day = (value: string) => value.slice(0, 10).split("-").reverse().join("/");

describe("attendance history", () => {
  const PATH = "/api/factory/attendance/worker/7";
  const records = [
    { id: 1, attendanceDate: "2026-06-01", status: "Present", notes: null },
    { id: 2, attendanceDate: "2026-06-02", status: "Holiday", notes: "Closed" },
  ];
  const open = (kind: "worker" | "employee", options: RenderPageOptions = {}) =>
    openTab(<PersonAttendancePanel endpoint={PATH} personName="Amina Dia" kind={kind} formatDate={day} />, {
      ...options,
      api: (api) => {
        api.get(PATH, records);
        options.api?.(api);
      },
    });

  it("reads this month, counts each status and exports the same rows", async () => {
    const files = captureDownloads();
    const prints = capturePrints();
    const page = open("worker");
    await screen.findByTestId("row-person-attendance-2");
    expect(rowCells("row-person-attendance-1")).toEqual(["01/06/2026", "Present", "—"]);
    expect(rowCells("row-person-attendance-2")).toEqual(["02/06/2026", "Holiday", "Closed"]);
    expect(within(screen.getByTestId("person-attendance-counts")).getByText("Present")).toHaveTextContent("Present1");
    expect(page.api.callsTo("GET", PATH)[0].query.get("startDate")).toBe("2026-06-01");
    for (const format of ["excel", "pdf", "print"]) {
      await waitFor(() => expect(screen.getByTestId("button-person-attendance-export")).toBeEnabled());
      await click(page, "button-person-attendance-export");
      await click(page, `export-option-${format}`);
    }
    await waitFor(() => expect(files).toHaveLength(2));
    expect(files.map(({ name }) => name.replace(/_.*\./, "."))).toEqual([
      "amina-dia-attendance.xlsx",
      "amina-dia-attendance.pdf",
    ]);
    expect((await workbookRows(files[0])).flat()).toContain("Closed");
    await waitFor(() => expect(prints).toHaveLength(1));
    expect(prints[0]).toContain("Worker Attendance");
  });

  it("says when an export or a print cannot be made", async () => {
    capturePrints(true);
    const page = open("employee", {
      api: (api) => api.get("/api/excel-export/appearance", respond(500, { message: "No appearance" })),
    });
    await screen.findByTestId("row-person-attendance-1");
    await click(page, "button-person-attendance-export");
    await click(page, "export-option-excel");
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    await click(page, "button-person-attendance-export");
    await click(page, "export-option-print");
    expect(await screen.findByText("Allow pop-ups to print.")).toBeInTheDocument();
  });

  it("offers to try again, and says when nothing was recorded", async () => {
    let up = false;
    const page = open("employee", { api: (api) => api.get(PATH, () => (up ? [] : respond(500, {}))) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    up = true;
    await page.user.click(retry);
    expect(await screen.findByText("No attendance recorded for this period")).toBeVisible();
    expect(screen.getByTestId("button-person-attendance-export")).toBeDisabled();
  });
});

describe("advances of an employee", () => {
  const PATH = "/api/factory/employee-advances";
  const row = (id: number, changes = {}) => ({
    id,
    employee_id: 1,
    advance_date: "2026-05-04",
    amount: "200.00",
    remaining_balance: "150.00",
    fully_paid: false,
    notes: "Rent",
    ...changes,
  });
  const open = (options: RenderPageOptions) =>
    openTab(<EmployeeAdvancesCard employeeId={1} formatDate={day} formatAmount={(value) => `$${value}`} />, options);

  it("shows what was given and what is left", async () => {
    const page = open({
      api: (api) => api.get(PATH, [row(1), row(2, { fully_paid: true, remaining_balance: "0.00", notes: null })]),
    });
    await screen.findByTestId("row-employee-advance-1");
    expect(rowCells("row-employee-advance-1")).toEqual(["04/05/2026", "$200.00", "$150.00", "Outstanding", "Rent"]);
    expect(rowCells("row-employee-advance-2")).toEqual(["04/05/2026", "$200.00", "$0.00", "Repaid", "—"]);
    expect(page.api.callsTo("GET", PATH)[0].query.get("employeeId")).toBe("1");
  });

  it("offers to try again, and says when none were given", async () => {
    let up = false;
    const page = open({ api: (api) => api.get(PATH, () => (up ? [] : respond(500, {}))) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    up = true;
    await page.user.click(retry);
    expect(await screen.findByText("No advances given")).toBeVisible();
  });
});

describe("people exports", () => {
  it("writes money as numbers with a total, on a landscape page when there are many columns", async () => {
    const files = captureDownloads();
    openTab(<p>People</p>);
    const text = (header: string) => ({ header, value: (row: { name: string }) => row.name });
    const spec = {
      title: "Factory Employees",
      fileStem: "factory employees",
      columns: [
        { header: "#", type: "integer" as const, value: (_row: { name: string }, index: number) => index + 1 },
        text("Name"),
        text("Position"),
        text("Code"),
        text("Phone"),
        text("Department"),
        { header: "Salary", type: "money" as const, value: (row: { pay: string | null }) => row.pay },
      ],
      rows: [
        { name: "Alice", pay: "1500" },
        { name: "Bruno", pay: null },
      ],
      footer: [null, "Total", null, null, null, null, 1500],
    };
    await exportPeopleTableExcel(spec);
    await exportPeopleTablePdf(spec);
    expect(files.map(({ name }) => name.slice(-5))).toEqual([".xlsx", "5.pdf"]);
    const rows = await workbookRows(files[0]);
    expect(rows.find((cells) => cells.includes("Alice"))).toContain(1500);
    expect(rows.find((cells) => cells.includes("Total"))).toContain(1500);
  });
});
