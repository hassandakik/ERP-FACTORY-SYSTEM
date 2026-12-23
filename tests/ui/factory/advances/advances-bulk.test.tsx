/** Factory advances: several at once, given, moved to another cash account or repaid by month. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { pickOption } from "../pickers";
import { ADVANCES, dialogClosed, openAction, openAdvances } from "./advancesWorld";

describe("bulk advance", () => {
  const due = {
    periodStart: "2026-06-01",
    periodEnd: "2026-06-15",
    base: 200,
    transport: 20,
    absenceDays: 1,
    presentDays: 12,
    attendanceRecorded: true,
    pendingDeductions: 10,
    advanceDeducted: 60,
    net: 150,
    lastPaidThrough: "2026-05-31",
  };

  it("records an amount for each chosen worker, showing what they are owed", async () => {
    const path = `${ADVANCES}/bulk`;
    const page = openAdvances({
      api: (api) => {
        api.get("/api/factory/workers/amount-due", { 1: due, 2: { ...due, net: 0, attendanceRecorded: false } });
        api.post(path, respond(400, { message: "Cash account is closed" }));
      },
    });
    await page.user.click(await screen.findByTestId("button-bulk-advance"));
    const owed = await screen.findByTestId("button-bulk-net-due-1");
    expect(owed).toHaveTextContent("$150");
    expect(screen.getByTestId("button-bulk-net-due-2")).toHaveTextContent("Paid up");
    await page.user.click(owed);
    const details = (await screen.findByText("Due Today")).parentElement;
    for (const text of ["Transport+$20", "12 / 1", "Other deductions−$10", "Advance deducted−$60", "Net due$150"])
      expect(details).toHaveTextContent(text);
    await page.user.keyboard("{Escape}");
    const submit = screen.getByTestId("button-submit-bulk-advance");
    await page.user.click(screen.getByTestId("button-bulk-select-all"));
    expect(submit).toBeDisabled();
    await page.user.click(screen.getByTestId("button-bulk-deselect-all"));
    await page.user.click(screen.getByTestId("row-bulk-worker-3"));
    await page.user.click(screen.getByTestId("checkbox-bulk-worker-3"));
    expect(screen.getByTestId("checkbox-bulk-worker-3")).not.toBeChecked();
    fireEvent.change(screen.getByTestId("input-bulk-amount-1"), { target: { value: "40" } });
    fireEvent.change(screen.getByTestId("input-bulk-amount-2"), { target: { value: "30" } });
    expect(screen.getByText(/2 worker\(s\) with valid amounts/)).toHaveTextContent("$70");
    fireEvent.change(screen.getByTestId("input-bulk-advance-date"), { target: { value: "2026-06-14" } });
    await pickOption(page, "select-bulk-repayment-type", "Manual Repayment (Loan)");
    await pickOption(page, "select-bulk-cash-account", /Main cash/);
    await page.user.type(screen.getByTestId("input-bulk-notes"), "Holiday");
    await page.user.click(submit);
    expect(await screen.findByText("Cash account is closed")).toBeInTheDocument();
    page.api.post(path, { created: 2, advances: [] });
    await page.user.click(submit);
    expect(await screen.findByText("2 advance(s) created")).toBeInTheDocument();
    expect(page.sent("POST", path)[1]).toEqual({
      items: [
        { workerId: 1, amount: "40" },
        { workerId: 2, amount: "30" },
      ],
      advanceDate: "2026-06-14",
      cashAccountId: 4,
      repaymentType: "manual_repayment",
      notes: "Holiday",
    });
    await dialogClosed();
  });

  it("starts empty again after it was closed", async () => {
    const page = openAdvances({ api: (api) => api.get("/api/factory/workers/amount-due", {}) });
    await page.user.click(await screen.findByTestId("button-bulk-advance"));
    fireEvent.change(await screen.findByTestId("input-bulk-amount-1"), { target: { value: "40" } });
    await page.user.click(screen.getByTestId("button-cancel-bulk-advance"));
    await dialogClosed();
    await page.user.click(screen.getByTestId("button-bulk-advance"));
    expect(await screen.findByTestId("input-bulk-amount-1")).toHaveValue("");
    await page.user.click(screen.getByRole("button", { name: "Close dialog" }));
    await dialogClosed();
  });
});

describe("a bulk advance with only amounts", () => {
  it("is recorded without account or notes, even when what is owed is unknown", async () => {
    const path = `${ADVANCES}/bulk`;
    const page = openAdvances({
      api: (api) => {
        api.get("/api/factory/workers/amount-due", respond(500, { message: "Down" }));
        api.post(path, { created: 1, advances: [] });
      },
    });
    await page.user.click(await screen.findByTestId("button-bulk-advance"));
    // A row works as a switch, and so does its box.
    for (const id of ["row-bulk-worker-1", "row-bulk-worker-1", "checkbox-bulk-worker-2", "checkbox-bulk-worker-2"])
      await page.user.click(await screen.findByTestId(id));
    expect(screen.getByTestId("button-submit-bulk-advance")).toBeDisabled();
    fireEvent.change(screen.getByTestId("input-bulk-amount-1"), { target: { value: "15" } });
    fireEvent.change(screen.getByTestId("input-bulk-amount-2"), { target: { value: "5" } });
    fireEvent.change(screen.getByTestId("input-bulk-amount-2"), { target: { value: "0" } });
    await page.user.click(screen.getByTestId("button-submit-bulk-advance"));
    expect(await screen.findByText("1 advance(s) created")).toBeInTheDocument();
    expect(page.sent("POST", path)).toEqual([
      { items: [{ workerId: 1, amount: "15" }], advanceDate: "2026-06-15", repaymentType: "salary_deduction" },
    ]);
  });
});

describe("chosen advances", () => {
  it("moves them to another cash account", async () => {
    const path = `${ADVANCES}/bulk-update-cash-account`;
    const page = openAdvances({ api: (api) => api.post(path, respond(400, { message: "Voucher is locked" })) });
    await screen.findByTestId("row-advance-1");
    await page.user.click(screen.getByTestId("checkbox-select-all"));
    expect(screen.getByText("3 advances selected")).toBeVisible();
    await page.user.click(screen.getByTestId("checkbox-select-all"));
    expect(screen.queryByText(/selected/)).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("checkbox-advance-1"));
    await page.user.click(screen.getByTestId("checkbox-advance-2"));
    await page.user.click(screen.getByTestId("checkbox-advance-2"));
    expect(screen.getByText("1 advance selected")).toBeVisible();
    expect(screen.getByTestId("button-bulk-update-cash-account")).toBeDisabled();
    await pickOption(page, "select-bulk-cash-account", /Bank/);
    await page.user.click(screen.getByTestId("button-bulk-update-cash-account"));
    expect(await screen.findByText("Voucher is locked")).toBeInTheDocument();
    page.api.post(path, { message: "Updated 1 advance(s); 1 voucher(s) created, 0 patched" });
    await page.user.click(screen.getByTestId("button-bulk-update-cash-account"));
    expect(await screen.findByText(/Updated 1 advance/)).toBeInTheDocument();
    expect(page.sent("POST", path)[1]).toEqual({ advanceIds: [1], cashAccountId: 5 });
    await waitFor(() => expect(screen.queryByText("1 advance selected")).not.toBeInTheDocument());
    await page.user.click(screen.getByTestId("checkbox-advance-1"));
    await page.user.click(screen.getByTestId("button-clear-selection"));
    expect(screen.getByTestId("checkbox-advance-1")).not.toBeChecked();
  });
});

describe("repay by month", () => {
  it("repays all that is outstanding of a month after a review", async () => {
    const path = `${ADVANCES}/repay-by-month`;
    const page = openAdvances({ api: (api) => api.post(path, respond(400, { message: "Period is closed" })) });
    const dialog = await openAction(page, "button-repay-by-month");
    expect(dialog).toHaveTextContent("Set a repayment date and cash account");
    const repayMay = screen.getByTestId("button-rbm-repay-2026-05");
    expect(repayMay).toBeDisabled();
    await page.user.click(screen.getByTestId("row-rbm-month-2026-05"));
    expect(screen.getByTestId("row-rbm-advance-2")).toHaveTextContent("Bruno Mugisha$100.00$60.00");
    await page.user.click(screen.getByTestId("row-rbm-month-2026-05"));
    expect(screen.queryByTestId("row-rbm-advance-2")).not.toBeInTheDocument();
    fireEvent.change(screen.getByTestId("input-rbm-repayment-date"), { target: { value: "2026-06-15" } });
    expect(dialog).toHaveTextContent("Select a cash account to enable repayment.");
    await pickOption(page, "select-rbm-cash-account", /Main cash/);
    fireEvent.change(screen.getByTestId("input-rbm-repayment-date"), { target: { value: "" } });
    expect(dialog).toHaveTextContent("Set a repayment date to enable repayment.");
    fireEvent.change(screen.getByTestId("input-rbm-repayment-date"), { target: { value: "2026-06-15" } });

    await page.user.click(repayMay);
    const review = await screen.findByRole("dialog", { name: "Confirm Repayment — May 2026" });
    expect(review).toHaveTextContent("Cash accountMain cash");
    expect(review).toHaveTextContent("Bruno Mugisha$100.00$60.00");
    await page.user.click(within(review).getByTestId("button-confirm-repay-cancel"));
    await page.user.click(repayMay);
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("button-confirm-repay-ok")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
    for (const [answer, text] of [
      [respond(400, { message: "Period is closed" }), "Period is closed"],
      [{ repaid: 1, total: "60.00" }, "1 advance(s) repaid — total $60.00"],
    ] as const) {
      page.api.post(path, answer);
      await page.user.click(screen.getByTestId("button-rbm-repay-2026-05"));
      await page.user.click(await screen.findByTestId("button-confirm-repay-ok"));
      expect(await screen.findByText(text)).toBeInTheDocument();
    }
    expect(page.sent("POST", path)[1]).toEqual({ month: "2026-05", repaymentDate: "2026-06-15", cashAccountId: 4 });
    await page.user.click(screen.getByTestId("button-rbm-close"));
    await dialogClosed();
  });

  it("says when nothing is outstanding", async () => {
    const page = openAdvances({
      api: (api) =>
        api.get(ADVANCES, [{ id: 1, workerId: 1, workerName: "Alice", advanceDate: "2026-06-01", fullyPaid: true }]),
    });
    expect(await openAction(page, "button-repay-by-month")).toHaveTextContent("No outstanding advances to repay.");
    await page.user.click(screen.getByRole("button", { name: "Close dialog" }));
    await dialogClosed();
  });
});
