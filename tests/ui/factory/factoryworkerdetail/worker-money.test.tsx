/** Worker page: payroll statement, paying, advances and their repayments. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { captureDownloads, capturePrints, readWorkbook } from "../downloads";
import { pickOption, rowCells } from "../pickers";
import { advance, click, openWorker, payroll, WORKER, type WorkerScreen } from "./workerWorld";

const fill = (testId: string, value: string) => fireEvent.change(screen.getByTestId(testId), { target: { value } });

describe("statement", () => {
  it("adds up what was paid, what is pending and what is still owed", async () => {
    openWorker("statement");
    expect(await screen.findByTestId("row-payroll-31")).toBeVisible();
    // 270 paid + 20 bonus - (60 + 80) advances left
    expect(screen.getByTestId("stat-net-balance")).toHaveTextContent("$150.00");
    expect(screen.getByTestId("stat-total-paid")).toHaveTextContent("$270.00");
    expect(screen.getByTestId("stat-total-pending")).toHaveTextContent("$340.00");
    expect(screen.getByTestId("stat-advances-left")).toHaveTextContent("$140.00");
    expect(rowCells("row-payroll-31").slice(0, 7)).toEqual([
      "2026-04-01 – 2026-04-30",
      "$300.00",
      "$15.00",
      "$20.00",
      "$50.00",
      "$270.00",
      "Paid",
    ]);
    expect(rowCells("row-payroll-33").slice(6, 8)).toEqual(["Draft", "—"]);
    expect(rowCells("row-statement-advance-52").slice(1, 6)).toEqual(["$200.00", "$80.00", "Loan", "Outstanding", "—"]);
    expect(rowCells("row-statement-advance-53").slice(3, 5)).toEqual(["Loan", "Repaid"]);
  });

  it("says when there is nothing yet", async () => {
    openWorker("statement", { api: (api) => api.get(`${WORKER}/payrolls`, []).get(`${WORKER}/advances`, []) });
    expect(await screen.findByText("No payroll records")).toBeVisible();
    expect(screen.getByText("No advances given")).toBeVisible();
    expect(screen.getByTestId("button-statement-export")).toBeDisabled();
  });

  const exportAs = async (page: WorkerScreen, format: string) => {
    await screen.findByTestId("row-payroll-31");
    await click(page, "button-statement-export");
    await page.user.click(await screen.findByRole("menuitem", { name: format }));
  };

  it("exports the statement with its totals to Excel, PDF and print", async () => {
    const files = captureDownloads();
    const prints = capturePrints();
    const page = openWorker("statement");
    await exportAs(page, "Excel");
    await waitFor(() => expect(files).toHaveLength(1), { timeout: 10_000 });
    expect(files[0].name).toMatch(/^amina-diallo-statement.*\.xlsx$/);
    const rows = (await readWorkbook(files[0]))["Worker Statement"].map((row) => row.join("|"));
    expect(rows).toContainEqual(expect.stringMatching(/^2026-04-01 – 2026-04-30\|300\|15\|20\|50\|270\|Paid\|/));
    expect(rows).toContainEqual(expect.stringMatching(/^TOTAL\|900\|15\|60\|150\|610\|/));
    await exportAs(page, "PDF");
    await waitFor(() => expect(files).toHaveLength(2), { timeout: 10_000 });
    expect(files[1].name).toMatch(/^amina-diallo-statement.*\.pdf$/);
    await exportAs(page, "Print");
    expect(prints).toHaveLength(1);
    const printed = new DOMParser().parseFromString(prints[0], "text/html");
    expect(printed.querySelector(".subtitle")?.textContent).toBe("W-7 · Amina Diallo");
    expect(printed.querySelector("tfoot")?.textContent).toBe("TOTAL$900.00$15.00$60.00$150.00$610.00");
  });

  it("explains a blocked print window and a failed export", async () => {
    capturePrints(true);
    const page = openWorker("statement", {
      api: (api) => api.get("/api/excel-export/appearance", respond(500, { message: "no" })),
    });
    await exportAs(page, "Print");
    expect(await screen.findByText("Allow pop-ups to print.")).toBeInTheDocument();
    await exportAs(page, "Excel");
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
  });

  it("opens one payroll with its attendance", async () => {
    const detail = {
      ...payroll(31, { status: "PAID", notes: "Paid late" }),
      presentDays: "20",
      absentDays: "2",
      totalWorkingDays: 22,
      balesCount: 12,
      kgProcessed: "600.5",
      overtimePay: "10.00",
      overtimeHours: "3.5",
    };
    const day = { id: 1, attendanceDate: "2026-04-01", status: "Present", shift: "Day", notes: null };
    const page = openWorker("statement", {
      api: (api) => api.get("/api/factory/payrolls/31/detail", { payroll: detail, attendance: [day] }),
    });
    await click(page, "button-detail-payroll-31");
    expect(await screen.findByTestId("row-detail-att-1")).toBeVisible();
    expect(rowCells("row-detail-att-1")).toEqual(["2026-04-01", "Wed", "Present", "Day", "—"]);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("600.5")).toBeVisible();
    expect(within(dialog).getByText("Paid late")).toBeVisible();
    await click(page, "button-close-payroll-detail");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("marks a payroll paid from a cash account", async () => {
    const PAY = "/api/factory/payrolls/32/mark-paid";
    const page = openWorker("statement", { api: (api) => api.patch(PAY, respond(409, { message: "Already paid" })) });
    await click(page, "button-pay-payroll-32");
    expect(screen.queryByTestId("button-pay-payroll-31")).not.toBeInTheDocument();
    await pickOption(page, "select-pay-cash", "Bank");
    await click(page, "button-confirm-pay");
    expect(await screen.findByText("Already paid")).toBeInTheDocument();
    page.api.patch(PAY, payroll(32, { status: "PAID" }));
    await click(page, "button-confirm-pay");
    expect(await screen.findByText("Marked as paid")).toBeInTheDocument();
    expect(page.sent("PATCH", PAY)).toEqual([
      { companyId: 1, cashAccountId: 5 },
      { companyId: 1, cashAccountId: 5 },
    ]);
    await waitFor(() => expect(screen.queryByTestId("dialog-pay-payroll")).not.toBeInTheDocument());
  });

  it("lets a developer create the missing accounting entry of a payroll", async () => {
    const FIX = "/api/factory/payrolls/32/fix-accounting";
    const page = openWorker("statement", {
      role: "Developer",
      api: (api) => api.patch(FIX, respond(400, { message: "The entry already exists" })),
    });
    await click(page, "button-fix-acct-32");
    expect(screen.queryByTestId("button-fix-acct-31")).not.toBeInTheDocument();
    expect(await screen.findByTestId("button-confirm-fix-acct")).toBeDisabled();
    await pickOption(page, "select-fix-acct-cash", "Main cash");
    await click(page, "button-confirm-fix-acct");
    expect(await screen.findByText("The entry already exists")).toBeInTheDocument();
    page.api.patch(FIX, { success: true });
    await click(page, "button-confirm-fix-acct");
    expect(await screen.findByText("Accounting entry generated")).toBeInTheDocument();
    expect(page.sent("PATCH", FIX).at(-1)).toEqual({ companyId: 1, cashAccountId: 4 });
  });
});

describe("advances", () => {
  it("separates salary advances from loans and shows how each was repaid", async () => {
    const page = openWorker("advances", {
      api: (api) =>
        api.get("/api/factory/advances/:id/repayments", ({ params }) =>
          params.id === "52"
            ? [
                { id: 1, amount: "70.00", repaymentDate: "2026-03-01", cashAccountId: 4, notes: "First" },
                { id: 2, amount: "50.00", repaymentDate: "2026-04-01", cashAccountId: 99, notes: null },
              ]
            : []
        ),
    });
    expect(await screen.findByText("Salary Deduction Advances (1)")).toBeVisible();
    expect(screen.getByText("Loan / Manual Repayment Advances (2)")).toBeVisible();
    expect(screen.getByTestId("kpi-salary-advance-balance")).toHaveTextContent("$60.00");
    expect(screen.getByTestId("kpi-loan-balance")).toHaveTextContent("$80.00");
    expect(screen.getByTestId("kpi-total-advance-balance")).toHaveTextContent("$140.00");
    await click(page, "button-expand-advance-52");
    await screen.findByTestId("row-repayment-2");
    expect(rowCells("row-repayment-1").slice(1)).toEqual(["$70.00", "Main cash", "$130.00", "First"]);
    expect(rowCells("row-repayment-2").slice(1)).toEqual(["$50.00", "#99", "$80.00", "—"]);
    await click(page, "button-expand-advance-51");
    expect(await screen.findByText("No repayments recorded yet")).toBeVisible();
    await click(page, "button-expand-advance-51");
    expect(screen.queryByText("No repayments recorded yet")).not.toBeInTheDocument();
  });

  it("records a loan paid from cash, and keeps the form when it is refused", async () => {
    const PATH = `${WORKER}/advances`;
    const page = openWorker("advances", {
      api: (api) => api.get(PATH, []).post(PATH, respond(400, { message: "The period is locked" })),
    });
    expect(await screen.findByText("No advances recorded")).toBeVisible();
    await click(page, "button-new-advance");
    expect(screen.getByTestId("button-save-advance")).toBeDisabled();
    fill("input-new-advance-date", "2026-06-10");
    fill("input-new-advance-amount", "75.5");
    fill("input-new-advance-notes", "Rent");
    await pickOption(page, "select-advance-repayment-type", "Manual Repayment (Loan)");
    await pickOption(page, "select-advance-cash-account", "Bank (1002)");
    await click(page, "button-save-advance");
    expect(await screen.findByText("The period is locked")).toBeInTheDocument();
    expect(screen.getByTestId("input-new-advance-notes")).toHaveValue("Rent");
    page.api.post(PATH, respond(201, advance(60)));
    await click(page, "button-save-advance");
    expect(await screen.findByText("Advance recorded")).toBeInTheDocument();
    expect(page.sent("POST", PATH).at(-1)).toEqual({
      advanceDate: "2026-06-10",
      amount: "75.5",
      notes: "Rent",
      repaymentType: "manual_repayment",
      cashAccountId: 5,
    });
    await click(page, "button-new-advance");
    expect(screen.getByTestId("input-new-advance-amount")).toHaveValue("");
    await click(page, "button-cancel-advance");
    expect(screen.queryByTestId("button-save-advance")).not.toBeInTheDocument();
  });

  it("receives a repayment only with a valid amount, date and account", async () => {
    const PATH = "/api/factory/advances/51/repayments";
    const page = openWorker("advances", { api: (api) => api.post(PATH, { voucherNumber: "RV-9" }) });
    await click(page, "button-repay-advance-51");
    const submit = await screen.findByTestId("button-submit-repay");
    fill("input-repay-amount", "60.01");
    await pickOption(page, "select-repay-cash-account", "Main cash");
    expect(submit).toBeDisabled();
    fill("input-repay-amount", "60");
    fill("input-repay-date", "2026-04-04");
    expect(submit).toBeDisabled();
    fill("input-repay-date", "2026-06-14");
    fill("input-repay-notes", "Cash in hand");
    await page.user.click(submit);
    expect(await screen.findByText("Receipt voucher RV-9")).toBeInTheDocument();
    expect(page.sent("POST", PATH)).toEqual([
      { repaymentDate: "2026-06-14", amount: "60.00", requireReceipt: true, cashAccountId: 4, notes: "Cash in hand" },
    ]);
    await waitFor(() => expect(screen.queryByTestId("button-submit-repay")).not.toBeInTheDocument());
    expect(screen.queryByTestId("button-repay-advance-53")).not.toBeInTheDocument();
  });

  it("records a loan repayment without an account, or not at all", async () => {
    const PATH = "/api/factory/advances/52/repayments";
    const page = openWorker("advances", { api: (api) => api.post(PATH, respond(400, { message: "Too much" })) });
    await click(page, "button-repay-advance-52");
    fill("input-repay-amount", "10");
    await page.user.click(await screen.findByRole("button", { name: "Record Repayment" }));
    expect(await screen.findByText("Too much")).toBeInTheDocument();
    expect(page.sent("POST", PATH)).toEqual([{ repaymentDate: "2026-06-15", amount: "10.00", requireReceipt: false }]);
    await click(page, "button-cancel-repay");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("repays all open loans, each at the end of its own month", async () => {
    const PATH = `${WORKER}/bulk-repay-advances`;
    const loans = [
      advance(52, { repaymentType: "manual_repayment", advanceDate: "2026-02-03", remainingBalance: "80.00" }),
      advance(54, { repaymentType: "manual_repayment", advanceDate: "2026-03-10", remainingBalance: "20.00" }),
    ];
    const page = openWorker("advances", {
      api: (api) => api.get(`${WORKER}/advances`, loans).post(PATH, respond(500, { message: "Try again" })),
    });
    await click(page, "button-bulk-repay-all");
    expect(await screen.findByTestId("input-bulk-repay-date-52")).toHaveValue("2026-02-28");
    fill("input-bulk-repay-date-54", "2026-04-15");
    await pickOption(page, "select-bulk-repay-cash", "Bank");
    await page.user.click(screen.getByRole("button", { name: "Repay All $100.00" }));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    page.api.post(PATH, { count: 2, totalRepaid: 100 });
    await click(page, "button-confirm-bulk-repay");
    expect(await screen.findByText("2 advances repaid")).toBeInTheDocument();
    expect(page.sent("POST", PATH).at(-1)).toEqual({
      advances: [
        { id: 52, repaymentDate: "2026-02-28" },
        { id: 54, repaymentDate: "2026-04-15" },
      ],
      cashAccountId: 5,
    });
    await click(page, "button-bulk-repay-all");
    await click(page, "button-cancel-bulk-repay");
    await waitFor(() => expect(screen.queryByTestId("dialog-bulk-repay")).not.toBeInTheDocument());
  });
});
