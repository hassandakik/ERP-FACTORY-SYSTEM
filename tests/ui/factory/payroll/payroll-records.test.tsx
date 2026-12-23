/** Factory payroll: batches, paying one or several workers, undoing, deleting, and the developer repairs. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { pickOption, rowCells } from "../pickers";
import { APRIL, MAY, openPayroll, payroll, PAYROLLS, press } from "./payrollWorld";

const developer = { id: 1, username: "dev", role: "Developer" };

describe("batches", () => {
  it("sums each batch and lists its workers", async () => {
    const page = openPayroll();
    await waitFor(() => expect(screen.getByTestId("stat-projection-total")).toHaveTextContent("$400"));
    expect(screen.getByTestId("stat-workers")).toHaveTextContent("3");
    expect(screen.getByTestId("stat-pending")).toHaveTextContent("$400");
    expect(screen.getByTestId("stat-paid")).toHaveTextContent("$200");
    expect(screen.getByTestId(`group-${MAY}`)).toHaveTextContent("01/05/2026 – 31/05/20262 workers");
    await press(page, `group-${MAY}`);
    await screen.findByTestId("row-payroll-1");
    expect(rowCells("row-payroll-1").slice(1, 11)).toEqual([
      "Worker 1Press",
      "24",
      "1.5",
      "$3.00",
      "$0.00",
      "-$5.00",
      "-$10.00",
      "$200.00",
      "Draft",
      "—",
    ]);
    expect(rowCells("row-payroll-2").slice(1, 4)).toEqual(["Worker #12", "—", "0"]);
    await press(page, `group-${MAY}`);
    expect(screen.queryByTestId("row-payroll-1")).not.toBeInTheDocument();
    await press(page, "toggle-completed-batches");
    await press(page, `group-${APRIL}`);
    expect(rowCells("row-payroll-3").slice(9, 11)).toEqual(["Paid", "02/06/2026"]);
  });

  it.each([
    ["Daily", "2026-06-15", "2026-06-15"],
    ["Weekly", "2026-06-09", "2026-06-15"],
    ["Bi-weekly", "2026-06-02", "2026-06-15"],
  ])("projects a %s payroll", async (label, periodStart, periodEnd) => {
    const page = openPayroll();
    await waitFor(() => expect(screen.getByTestId("stat-projection-total")).toHaveTextContent("$400"));
    await pickOption(page, "select-projection-period", label);
    await waitFor(() => expect(page.sent("POST", `${PAYROLLS}/preview`).at(-1)).toEqual({ periodStart, periodEnd }));
  });

  it("says when every batch is paid, and when there are none", async () => {
    openPayroll({ api: (api) => api.get(PAYROLLS, [payroll(3, "PAID")]) });
    expect(await screen.findByText(/^All batches are fully paid/)).toBeVisible();
  });

  it("starts empty", async () => {
    openPayroll({ api: (api) => api.get(PAYROLLS, []) });
    expect(await screen.findByText("No payroll records yet")).toBeVisible();
  });

  it("lets a viewer read but not pay, undo or delete", async () => {
    const page = openPayroll({ role: "View Only" });
    await press(page, `group-${MAY}`);
    await screen.findByTestId("row-payroll-1");
    for (const id of ["button-pay-1", "button-undo-payroll-1", "button-delete-payroll-1", `button-delete-batch-${MAY}`])
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  });
});

describe("paying", () => {
  it("pays one worker, then opens the summary", async () => {
    const PAY = `${PAYROLLS}/1/mark-paid`;
    const PDF = `${PAYROLLS}/payment-summary-pdf`;
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const page = openPayroll({
      api: (api) =>
        api
          .patch(PAY, respond(409, { message: "The day is closed" }))
          .post(PDF, respond(500, { message: "No printer font" })),
    });
    await press(page, `group-${MAY}`);
    await press(page, "button-pay-1");
    fireEvent.change(await screen.findByLabelText("Payment Date"), { target: { value: "2026-06-10" } });
    await pickOption(page, "select-pay-cash-account", "Main cash");
    await press(page, "button-confirm-pay");
    expect(await screen.findByText("The day is closed")).toBeInTheDocument();
    page.api.patch(PAY, payroll(1, "PAID"));
    await press(page, "button-confirm-pay");
    expect(await screen.findByText(/^1 worker marked as paid/)).toBeVisible();
    expect(page.sent("PATCH", PAY).at(-1)).toEqual({ cashAccountId: 4, paymentDate: "2026-06-10" });
    await press(page, "button-print-summary");
    // The reason has to reach the person who pressed Print.
    expect(await screen.findByText("No printer font")).toBeInTheDocument();
    page.api.post(PDF, "%PDF");
    await press(page, "button-print-summary");
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
    expect(page.sent("POST", PDF).at(-1)).toEqual({ payrollIds: [1] });
  });

  it("pays the selected workers together", async () => {
    const BULK = `${PAYROLLS}/mark-paid-bulk`;
    const page = openPayroll({ api: (api) => api.post(BULK, respond(409, { message: "The day is closed" })) });
    await press(page, `group-${MAY}`);
    await press(page, `checkbox-group-${MAY}`);
    await press(page, "checkbox-payroll-1");
    expect(screen.getByTestId("button-bulk-pay")).toHaveTextContent("Pay 1 Selected");
    await press(page, "checkbox-payroll-1");
    await press(page, `checkbox-group-${MAY}`);
    expect(screen.queryByTestId("button-bulk-pay")).not.toBeInTheDocument();
    await press(page, `checkbox-group-${MAY}`);
    await press(page, "button-bulk-pay");
    fireEvent.change(await screen.findByLabelText("Payment Date"), { target: { value: "2026-06-11" } });
    await pickOption(page, "select-bulk-cash-account", "Main cash");
    await press(page, "button-confirm-bulk-pay");
    expect(await screen.findByText("The day is closed")).toBeInTheDocument();
    page.api.post(BULK, { updated: 2 });
    await press(page, "button-confirm-bulk-pay");
    expect(await screen.findByText(/^2 workers marked as paid/)).toBeVisible();
    expect(page.sent("POST", BULK).at(-1)).toEqual({
      payrollIds: [1, 2],
      cashAccountId: 4,
      paymentDate: "2026-06-11",
    });
  });
});

describe("taking back", () => {
  it("undoes a draft and a paid record, saying what happened", async () => {
    const page = openPayroll({
      api: (api) => api.post("/api/factory/payroll/1/undo", respond(500, { message: "Busy" })),
    });
    await press(page, `group-${MAY}`);
    await press(page, "button-undo-payroll-1");
    expect(await screen.findByTestId("dialog-undo")).toHaveTextContent("This will delete the draft payroll");
    await press(page, "button-confirm-undo");
    expect(await screen.findByText("Undo failed")).toBeInTheDocument();
    page.api.post("/api/factory/payroll/1/undo", { previousStatus: "DRAFT" });
    await press(page, "button-confirm-undo");
    expect(await screen.findByText("Payroll deleted and advances restored")).toBeInTheDocument();
    page.api.post("/api/factory/payroll/3/undo", { previousStatus: "PAID" });
    await press(page, "toggle-completed-batches");
    await press(page, `group-${APRIL}`);
    await press(page, "button-undo-payroll-3");
    expect(await screen.findByTestId("dialog-undo")).toHaveTextContent("revert the payroll back to Draft");
    await press(page, "button-confirm-undo");
    expect(await screen.findByText(/^Payroll reverted to Draft/)).toBeInTheDocument();
  });

  it("deletes a paid record in two steps: the payment, then the draft", async () => {
    const UNDO = "/api/factory/payroll/3/undo";
    let status = "PAID";
    const page = openPayroll({ api: (api) => api.post(UNDO, respond(500, { message: "Busy" })) });
    await press(page, "toggle-completed-batches");
    await press(page, `group-${APRIL}`);
    await press(page, "button-delete-payroll-3");
    await press(page, "button-confirm-delete");
    expect(await screen.findByText(/^Busy\. Reload the payroll/)).toBeInTheDocument();
    page.api.post(UNDO, () => {
      const previousStatus = status;
      status = "DRAFT";
      return { previousStatus };
    });
    await press(page, "button-confirm-delete");
    expect(await screen.findByText("Payroll deleted")).toBeInTheDocument();
    expect(page.api.callsTo("POST", UNDO)).toHaveLength(3);
  });

  it("deletes a whole batch, stopping at the first refusal", async () => {
    const undo = (id: number) => `/api/factory/payroll/${id}/undo`;
    const page = openPayroll({
      api: (api) => api.post(undo(1), { previousStatus: "DRAFT" }).post(undo(2), respond(500, { message: "Busy" })),
    });
    await press(page, `button-delete-batch-${MAY}`);
    expect(await screen.findByTestId("dialog-delete-batch")).toHaveTextContent(
      "reverse all 2 payroll records for 2026-05-01 – 2026-05-31"
    );
    await press(page, "button-confirm-delete-batch");
    expect(await screen.findByText("Batch delete incomplete")).toBeInTheDocument();
    page.api.post(undo(2), { previousStatus: "DRAFT" });
    await press(page, "button-confirm-delete-batch");
    expect(await screen.findByText("Batch deleted")).toBeInTheDocument();
  });
});

describe("developer repairs", () => {
  it("removes left-over vouchers and reports how many", async () => {
    const REPAIR = "/api/factory/repair-orphaned-vouchers";
    const page = openPayroll({
      role: "Developer",
      api: (api) => api.get("/api/auth/me", developer).post(REPAIR, respond(500, { message: "Busy" })),
    });
    await press(page, "button-repair-ledger");
    await press(page, "button-confirm-repair");
    expect(await screen.findByText("Repair failed")).toBeInTheDocument();
    page.api.post(REPAIR, { deletedPayrollVouchers: 2, deletedAdvanceVouchers: 1, total: 3, message: "Done" });
    await press(page, "button-confirm-repair");
    expect(await screen.findByText("3 orphaned vouchers removed")).toBeInTheDocument();
    expect(screen.getByTestId("dialog-repair-ledger")).toHaveTextContent("Total removed: 3");
  });

  it("generates the missing entry of a paid record", async () => {
    const FIX = `${PAYROLLS}/3/fix-accounting`;
    const page = openPayroll({
      role: "Developer",
      api: (api) => api.get("/api/auth/me", developer).patch(FIX, respond(500, { message: "Busy" })),
    });
    await press(page, "toggle-completed-batches");
    await press(page, `group-${APRIL}`);
    await press(page, "button-fix-acct-3");
    expect(await screen.findByTestId("button-confirm-fix-acct")).toBeDisabled();
    await pickOption(page, "select-fix-cash-account", "Main cash");
    await press(page, "button-confirm-fix-acct");
    expect(await screen.findByText("Fix failed")).toBeInTheDocument();
    page.api.patch(FIX, payroll(3, "PAID", { cashAccountId: 4 }));
    await press(page, "button-confirm-fix-acct");
    expect(await screen.findByText("Accounting entry generated")).toBeInTheDocument();
    expect(page.sent("PATCH", FIX).at(-1)).toEqual({ cashAccountId: 4 });
  });
});

describe("changing your mind", () => {
  it.each([
    "button-pay-1",
    "button-undo-payroll-1",
    "button-delete-payroll-1",
    `button-delete-batch-${MAY}`,
    "button-bulk-pay",
    "button-fix-acct-2",
    "button-repair-ledger",
    "button-run-payroll",
  ])("closes what %s opened without changing anything", async (opener) => {
    const page = openPayroll({ role: "Developer", api: (api) => api.get("/api/auth/me", developer) });
    await press(page, `group-${MAY}`);
    await press(page, "checkbox-payroll-1");
    await press(page, opener);
    await screen.findByRole("dialog");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await press(page, opener);
    await screen.findByRole("dialog");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes().filter(({ path }) => path !== `${PAYROLLS}/preview`)).toEqual([]);
  });

  it("pays without naming an account", async () => {
    const PAY = `${PAYROLLS}/1/mark-paid`;
    const page = openPayroll({ api: (api) => api.patch(PAY, payroll(1, "PAID")) });
    await press(page, `group-${MAY}`);
    await press(page, "button-pay-1");
    await press(page, "button-confirm-pay");
    await screen.findByText(/^1 worker marked as paid/);
    expect(page.sent("PATCH", PAY)).toEqual([{ paymentDate: "2026-06-15" }]);
    await page.user.click(screen.getAllByRole("button", { name: "Close" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
