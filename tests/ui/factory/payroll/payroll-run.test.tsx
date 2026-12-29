/** Factory payroll: choosing a period and workers, checking the preview, and generating the records. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads } from "../downloads";
import { pickOption } from "../pickers";
import { MAY, openPayroll, PAYROLLS, press, preview } from "./payrollWorld";

const PREVIEW = `${PAYROLLS}/preview`;
const GENERATE = `${PAYROLLS}/generate-bulk`;
const set = (testId: string, value: string) => fireEvent.change(screen.getByTestId(testId), { target: { value } });
const lastPreview = (page: RenderedPage) => page.sent("POST", PREVIEW).at(-1);
const withRows =
  (...rows: unknown[]): RenderPageOptions["api"] =>
  (api) =>
    api.post(PREVIEW, ({ query }) => (query.get("summary") ? { net: 0 } : rows));
async function openPreview(options: RenderPageOptions) {
  const page = openPayroll(options);
  await press(page, "button-run-payroll");
  await press(page, "button-preview-payroll");
  await screen.findByTestId("dialog-preview-payroll");
  return page;
}

const full = preview(11, {
  bonus: 20,
  transport: 13,
  transportMonthly: 26,
  totalWorkingDays: 26,
  presentDays: 13,
  absentDays: 1.5,
  presentDates: [{ date: "2026-05-02", status: "Present" }],
  absentDates: [{ date: "2026-05-03", status: "Absent" }],
  halfDayDates: [{ date: "2026-05-04", status: "Half Day" }],
  pendingAdvances: [
    { id: 1, advanceDate: "2026-04-10", amount: "50.00", remainingBalance: "40.00", notes: "Rent" },
    { id: 2, advanceDate: "2026-04-20", amount: "10.00", remainingBalance: "10.00", notes: null },
  ],
  totalAdvanceBalance: 50,
  pendingDeductions: 15,
  pendingDeductionRecords: [
    { id: 8, amount: "10.00", reason: "Broken tool", deductionDate: "2026-05-05" },
    { id: 9, amount: "5.00", reason: null, deductionDate: "2026-05-06" },
  ],
  outstandingLoans: [{ id: 3, advanceDate: "2026-01-01", amount: "90.00", remainingBalance: "60.00", notes: "Car" }],
  totalLoanBalance: 60,
});

describe("setting up", () => {
  it("previews the chosen workers and period, then generates their records", async () => {
    const page = openPayroll({ api: (api) => api.post(GENERATE, respond(409, { message: "May already exists" })) });
    await press(page, "button-run-payroll");
    set("input-period-start", "2026-05-01");
    set("input-period-end", "2026-05-31");
    set("input-days-count", "26");
    set("input-bonus", "20");
    set("input-payroll-notes", "May");
    await pickOption(page, "select-cash-account", "Main cash");
    expect(await screen.findByTestId("button-all-workers")).toHaveTextContent("2");
    await press(page, "button-select-workers");
    await press(page, "checkbox-worker-12");
    await press(page, "checkbox-worker-11");
    await press(page, "checkbox-worker-12");
    await press(page, "button-preview-payroll");
    const chosen = {
      periodStart: "2026-05-01",
      periodEnd: "2026-05-31",
      bonusPerWorker: "20",
      workerIds: [11],
      daysCount: "26",
    };
    expect(await screen.findByTestId("row-preview-11")).toHaveTextContent("No attendance");
    expect(lastPreview(page)).toEqual(chosen);
    await press(page, "button-confirm-payroll");
    expect(await screen.findByText("May already exists")).toBeInTheDocument();
    page.api.post(GENERATE, { created: 1 });
    await press(page, "button-confirm-payroll");
    expect(await screen.findByText("1 records created")).toBeInTheDocument();
    expect(page.sent("POST", GENERATE).at(-1)).toEqual({
      ...chosen,
      notes: "May",
      cashAccountId: "4",
      advanceOverrides: { 11: 0 },
      transportOverrides: { 11: 0 },
    });
    // The batch that was just made opens by itself.
    expect(within(screen.getByTestId(`group-${MAY}`)).getByText(/2 workers/)).toBeVisible();
    expect(await screen.findByTestId("row-payroll-1")).toBeVisible();
  });

  it("goes back to every worker, and says when the preview fails", async () => {
    const page = openPayroll({
      api: (api) =>
        api.post(PREVIEW, ({ query }) => (query.get("summary") ? { net: 0 } : respond(400, { message: "No days" }))),
    });
    await press(page, "button-run-payroll");
    await press(page, "button-select-workers");
    await press(page, "button-all-workers");
    await press(page, "button-preview-payroll");
    expect(await screen.findByText("No days")).toBeInTheDocument();
    expect(lastPreview(page)).not.toHaveProperty("workerIds");
  });
});

describe("preview", () => {
  it("shows only the period's transport for a worker without attendance", async () => {
    const half = { before: 0, byEnd: 0.5 };
    await openPreview({ api: withRows(preview(11, { transport: 15, transportMonthly: 30, transportShares: half })) });
    const row = await screen.findByTestId("row-preview-11");
    // 200 + half of the 30 a month
    expect(row).toHaveTextContent("$15.00");
    expect(row).toHaveTextContent("$215.00");
    set("input-transport-11", "50");
    expect(row).toHaveTextContent("$225.00");
  });

  it("lets advances and transport be changed before generating", async () => {
    const page = await openPreview({
      api: (api) => {
        withRows(full)?.(api);
        api.post(GENERATE, { created: 1 });
      },
    });
    const row = screen.getByTestId("row-preview-11");
    // 200 + 20 bonus + 13 of 26 transport days − 50 advances − 15 deductions
    expect(row).toHaveTextContent("$168.00");
    expect(row).toHaveTextContent("13/26d = $13.00");
    expect(row).toHaveTextContent("Broken tool");
    expect(row).toHaveTextContent("Car");
    await press(page, "button-deduct-none-11");
    expect(row).toHaveTextContent("$218.00");
    await press(page, "button-deduct-all-11");
    set("input-advance-deduct-11", "30");
    set("input-transport-11", "52");
    expect(row).toHaveTextContent("$201.00");
    await press(page, "button-expand-advances-11");
    expect(row).toHaveTextContent("Rent");
    await press(page, "button-expand-advances-11");
    expect(row).not.toHaveTextContent("Rent");
    await press(page, "button-confirm-payroll");
    await screen.findByText("Payroll generated");
    expect(page.sent("POST", GENERATE)[0]).toMatchObject({
      advanceOverrides: { 11: 30 },
      transportOverrides: { 11: 52 },
    });
  });

  it("shows the days behind the counts", async () => {
    const page = await openPreview({ api: withRows(full) });
    await press(page, "button-present-11");
    const days = await screen.findByTestId("dialog-attendance-detail");
    for (const text of ["Present (1)", "2026-05-02", "Half Day (1)", "Absent (1)"])
      expect(days).toHaveTextContent(text);
    await page.user.click(within(days).getByRole("button", { name: "Close" }));
    await press(page, "button-absent-11");
    expect(await screen.findByTestId("dialog-attendance-detail")).toHaveTextContent("Worker 11");
  });

  it("removes a salary deduction from the row and from the net amount", async () => {
    const DEDUCTION = "/api/factory/workers/11/deductions/8";
    const page = await openPreview({
      api: (api) => {
        withRows(full, preview(12))?.(api);
        api.delete(DEDUCTION, respond(404, { message: "Already used" }));
      },
    });
    await press(page, "button-delete-deduction-8");
    expect(await screen.findByText("Already used")).toBeInTheDocument();
    page.api.delete(DEDUCTION, { success: true });
    await press(page, "button-delete-deduction-8");
    await waitFor(() => expect(screen.queryByTestId("button-delete-deduction-8")).not.toBeInTheDocument());
    expect(screen.getByTestId("button-delete-deduction-9")).toBeInTheDocument();
    expect(screen.getByTestId("row-preview-11")).toHaveTextContent("$178.00");
  });

  it("exports the same amounts, and refuses a file that is not a workbook", async () => {
    const EXCEL = `${PAYROLLS}/preview-excel`;
    const files = captureDownloads();
    const page = await openPreview({
      api: (api) => {
        withRows(full)?.(api);
        api.post(EXCEL, respond(500, { message: "Busy" }));
      },
    });
    await press(page, "button-export-payroll-excel");
    expect(await screen.findByText("Busy")).toBeInTheDocument();
    // An answer that is not a workbook is not saved as one.
    page.api.post(EXCEL, { ok: true });
    await press(page, "button-export-payroll-excel");
    expect(await screen.findByText(/^The server returned an invalid Excel file/)).toBeInTheDocument();
    expect(files).toHaveLength(0);
    expect(page.sent("POST", EXCEL).at(-1)).toMatchObject({
      periodStart: "2026-06-01",
      rows: [{ name: "Worker 11", net: 168, transportPaid: 13, advanceDeduction: 50, salaryDeduction: 15 }],
    });
  });

  it("pays approved machine hours only on the evidence it previewed", async () => {
    const machine = preview(11, {
      machineAttendanceFingerprint: "abc",
      machineRegularMinutes: 600,
      machineOvertimeMinutes: 90,
      overtimePay: 12,
    });
    const page = openPayroll({ api: withRows(machine) });
    await press(page, "button-run-payroll");
    const machineHours = within(screen.getByTestId("dialog-run-payroll")).getByRole("checkbox");
    await page.user.click(machineHours);
    await press(page, "button-preview-payroll");
    expect(await screen.findByTestId("row-preview-11")).toHaveTextContent("$212.00");
    expect(lastPreview(page)).toMatchObject({ useApprovedMachineHours: true });
    page.api.post(GENERATE, { created: 1 });
    await press(page, "button-confirm-payroll");
    await screen.findByText("Payroll generated");
    expect(page.sent("POST", GENERATE)[0]).toMatchObject({
      useApprovedMachineHours: true,
      workerIds: [11],
      machineEvidence: { 11: "abc" },
    });
  });

  it("asks for a new preview when only some rows have machine evidence", async () => {
    const page = await openPreview({
      api: withRows(preview(11, { machineAttendanceFingerprint: "abc" }), preview(12)),
    });
    await press(page, "button-confirm-payroll");
    expect(await screen.findByText("Preview the machine payroll again before generating")).toBeInTheDocument();
    expect(page.api.callsTo("POST", GENERATE)).toHaveLength(0);
  });
});
