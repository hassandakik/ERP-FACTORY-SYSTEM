/** Workers hub, Report: the attendance grid of a period, its filters, and correcting cells in place. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import FactoryWorkerAttendanceReport from "@/pages/factory/workers-hub/FactoryWorkerAttendanceReport";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

const REPORT = "/api/factory/workers/attendance-report";
const BULK = "/api/factory/attendance/bulk";
const CLEAR = "/api/factory/attendance/clear";
const day = (date: string) => ({ date, label: date.slice(8), abbr: "Mo", isWeekend: date.endsWith("14") });
const row = (id: number, attendance: Record<string, string>, changes = {}) => {
  const statuses = Object.values(attendance);
  const presentCount = statuses.filter((status) => status === "Present").length;
  return {
    id,
    employeeCode: `HMD00${id}`,
    fullName: `Worker ${id}`,
    active: true,
    attendance,
    presentCount,
    absentCount: statuses.filter((status) => status === "Absent").length,
    recordedCount: statuses.length,
    attendancePct: statuses.length ? Math.round((presentCount / statuses.length) * 100) : null,
    baseSalary: "200.00",
    salaryType: "Monthly",
    transportAllowance: "0.00",
    expectedSalary: "100.10",
    paidSalary: "40.05",
    remainingSalary: "60.05",
    cashPaidSalary: "40.05",
    advancesSettled: "0.00",
    salarySource: "attendance_estimate",
    ...changes,
  };
};
const report = (workers: ReturnType<typeof row>[], dates = ["2026-06-14", "2026-06-15"]) => {
  const on = (date: string, status: string) => workers.filter((worker) => worker.attendance[date] === status).length;
  const sum = (status: string) => dates.reduce((total, date) => total + on(date, status), 0);
  return {
    startDate: dates[0],
    endDate: dates[dates.length - 1],
    dates: dates.map(day),
    workers,
    dailySummary: Object.fromEntries(
      dates.map((date) => [date, { present: on(date, "Present"), absent: on(date, "Absent") }])
    ),
    totals: {
      workers: workers.length,
      presentDays: sum("Present"),
      absentDays: sum("Absent"),
      totalPossibleDays: workers.length * dates.length,
    },
  };
};
const workers = [
  row(2, { "2026-06-14": "Absent", "2026-06-15": "Absent" }),
  row(1, { "2026-06-14": "Present", "2026-06-15": "Present" }),
  row(3, { "2026-06-14": "Leave", "2026-06-15": "HalfDay" }, { attendancePct: 80 }),
  row(4, { "2026-06-15": "Present" }, { active: false, employeeCode: "" }),
  row(5, {}, { employeeCode: "TEMP" }),
];
const click = async (page: RenderedPage, testId: string) => page.user.click(await screen.findByTestId(testId));
const cell = (id: number, date = "2026-06-15") => screen.getByTestId(`cell-${id}-${date}`);
const mark = (id: number, date?: string) => within(cell(id, date)).getByText(/^.$/);
const listed = () => screen.queryAllByTestId(/^row-worker-/).map((line) => line.dataset.testid?.slice(-1));
const open = ({ api, ...options }: RenderPageOptions = {}) =>
  renderPage(<FactoryWorkerAttendanceReport />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (fake) => {
      fake.get(REPORT, report(workers));
      api?.(fake);
    },
  });

describe("reading", () => {
  it("shows each worker by code with the marks, counts and money of the period", async () => {
    const print = vi.spyOn(window, "print").mockReturnValue(undefined);
    const page = open();
    await screen.findByTestId("row-worker-1");
    expect(listed()).toEqual(["1", "2", "3", "5"]);
    expect(screen.getByTestId("row-worker-1")).toHaveTextContent("HMD001Worker 1PP20100%");
    expect(screen.getByTestId("row-worker-3")).toHaveTextContent("LH0080%");
    expect(screen.getByTestId("row-worker-5")).toHaveTextContent("——00—");
    // Two present and two absent days are left once the worker who has gone is set aside.
    expect(screen.getByText("Daily Total").closest("tr")).toHaveTextContent("50%");
    expect(screen.getByText("Expected: 400.40")).toBeInTheDocument();
    expect(screen.getByText("Remaining: 240.20")).toBeInTheDocument();
    await click(page, "toggle-show-inactive");
    expect(screen.getByTestId("row-worker-4")).toHaveTextContent("—Worker 4Inactive");
    await click(page, "button-print-report");
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("filters by absences and hides workers who never came", async () => {
    const page = open();
    await screen.findByTestId("row-worker-1");
    await click(page, "filter-absent");
    expect(listed()).toEqual(["2"]);
    await click(page, "filter-present");
    expect(listed()).toEqual(["1", "3", "5"]);
    await click(page, "filter-all");
    await click(page, "toggle-hide-full-absent");
    expect(listed()).toEqual(["1", "5"]);
    await click(page, "filter-absent");
    expect(screen.getByText("No workers match the selected filter.")).toBeVisible();
  });

  it("asks for the chosen period", async () => {
    const page = open();
    const asked = () => {
      const query = page.api.callsTo("GET", REPORT).at(-1)?.query;
      return [query?.get("startDate"), query?.get("endDate")];
    };
    await screen.findByTestId("row-worker-1");
    expect(asked()).toEqual(["2026-06-15", "2026-06-15"]);
    await page.user.click(screen.getByRole("button", { name: /previous/i }));
    await waitFor(() => expect(asked()).toEqual(["2026-06-14", "2026-06-14"]));
    expect(screen.getByTestId("attendance-report-custom-period")).toBeInTheDocument();
    await click(page, "mode-thisMonth");
    await waitFor(() => expect(asked()).toEqual(["2026-06-01", "2026-06-30"]));
    await waitFor(() => expect(screen.getByTestId("text-current-month")).toHaveTextContent("June 2026"));
    await click(page, "button-prev-month");
    await waitFor(() => expect(asked()).toEqual(["2026-05-01", "2026-05-31"]));
    await click(page, "mode-yesterday");
    expect(screen.getByText("2026-06-14")).toBeVisible();
  });

  it("says when nobody worked, and offers to try again when the report cannot be read", async () => {
    const page = open({ api: (api) => api.get(REPORT, respond(400, { message: "Period too long" })) });
    expect(await screen.findByText("Period too long")).toBeVisible();
    page.api.get(REPORT, report([], ["2026-05-31", "2026-06-01"]));
    await page.user.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("No workers or payroll records found for this period.")).toBeVisible();
    expect(screen.getByText("2026-05-31 – 2026-06-01")).toBeInTheDocument();
  });

  it("does not offer editing to a viewer", async () => {
    open({ role: "View Only" });
    await screen.findByTestId("row-worker-1");
    expect(screen.getByTestId("toggle-edit-mode")).not.toBeVisible();
  });
});

describe("correcting", () => {
  const savedReport = (status: string) =>
    report(
      workers.map((worker) => (worker.id === 1 ? row(1, { ...worker.attendance, "2026-06-15": status }) : worker))
    );

  it("steps a cell through the statuses and saves the last one once", async () => {
    const page = open({ api: (api) => api.post(BULK, { success: true }) });
    await screen.findByTestId("row-worker-1");
    await page.user.click(mark(1));
    expect(mark(1)).toHaveTextContent("P");
    await click(page, "toggle-edit-mode");
    for (const next of ["A", "L", "H", "—", "P", "A"]) {
      await page.user.click(mark(1));
      expect(mark(1)).toHaveTextContent(next);
    }
    page.api.get(REPORT, savedReport("Absent"));
    await waitFor(() => expect(page.writes()).toHaveLength(1), { timeout: 3000 });
    expect(page.sent("POST", BULK)).toEqual([
      { records: [{ workerId: 1, attendanceDate: "2026-06-15", status: "Absent" }] },
    ]);
    await waitFor(() => expect(screen.getByTestId("row-worker-1")).toHaveTextContent("PA11"));
  });

  it("takes the keyboard letters, and clears with Delete", async () => {
    const page = open({ api: (api) => api.post(CLEAR, { success: true }).post(BULK, { success: true }) });
    await click(page, "toggle-edit-mode");
    await screen.findByTestId("row-worker-1");
    for (const [key, shown] of [
      ["l", "L"],
      ["h", "H"],
      ["a", "A"],
      [" ", "L"],
      ["p", "P"],
      ["x", "P"],
      ["Delete", "—"],
    ]) {
      fireEvent.keyDown(mark(1), { key });
      expect(mark(1)).toHaveTextContent(shown);
    }
    fireEvent.keyDown(mark(2), { key: "p" });
    await waitFor(() => expect(page.writes()).toHaveLength(2), { timeout: 3000 });
    expect(page.sent("POST", CLEAR)).toEqual([{ workerId: 1, attendanceDate: "2026-06-15" }]);
    expect(page.sent("POST", BULK)).toEqual([
      { records: [{ workerId: 2, attendanceDate: "2026-06-15", status: "Present" }] },
    ]);
  });

  it("puts the old mark back when the save is refused", async () => {
    const page = open({ api: (api) => api.post(BULK, respond(409, { message: "Payroll is already paid" })) });
    await click(page, "toggle-edit-mode");
    await screen.findByTestId("row-worker-1");
    await page.user.click(mark(1));
    expect(await screen.findByText("Payroll is already paid", undefined, { timeout: 3000 })).toBeInTheDocument();
    await waitFor(() => expect(mark(1)).toHaveTextContent("P"));
  });

  it("needs an administrator for a past day; cancelling takes the change back", async () => {
    const page = open({
      role: "Manager",
      api: (api) => api.post(BULK, respond(403, { message: "Wrong password" })),
    });
    await click(page, "toggle-edit-mode");
    await screen.findByTestId("row-worker-1");
    await page.user.click(mark(1, "2026-06-14"));
    expect(await screen.findByText("Date: 2026-06-14", undefined, { timeout: 3000 })).toBeVisible();
    // The dialog takes clicks only once it has become the top layer.
    await waitFor(() => expect(screen.getByRole("dialog")).toHaveStyle({ pointerEvents: "auto" }));
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(mark(1, "2026-06-14")).toHaveTextContent("P"));
    await page.user.click(mark(1, "2026-06-14"));
    await screen.findByTestId("dialog-attendance-admin-approval", undefined, { timeout: 3000 });
    fireEvent.change(screen.getByTestId("input-attendance-admin-username"), { target: { value: "boss" } });
    fireEvent.change(screen.getByTestId("input-attendance-admin-password"), { target: { value: "secret" } });
    await waitFor(() => expect(screen.getByTestId("button-confirm-attendance-admin-approval")).toBeEnabled());
    await click(page, "button-confirm-attendance-admin-approval");
    expect(await screen.findByText("Wrong password")).toBeInTheDocument();
    // The change stays while the administrator corrects the password.
    expect(mark(1, "2026-06-14")).toHaveTextContent("A");
    page.api.post(BULK, { success: true });
    await click(page, "button-confirm-attendance-admin-approval");
    await waitFor(() => expect(screen.queryByTestId("dialog-attendance-admin-approval")).not.toBeInTheDocument());
    expect(page.sent("POST", BULK).at(-1)).toEqual({
      records: [{ workerId: 1, attendanceDate: "2026-06-14", status: "Absent" }],
      adminUsername: "boss",
      adminPassword: "secret",
    });
  });
});
