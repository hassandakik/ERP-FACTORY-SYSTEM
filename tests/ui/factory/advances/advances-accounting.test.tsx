/** Factory advances: posting missing accounting, auditing repayments, adjusting cash and reconciling balances. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { pickOption } from "../pickers";
import { ADVANCES, alice, bruno, dialogClosed, openAction, openAdvances } from "./advancesWorld";

const failed = respond(500, { message: "Down" });

describe("post accounting", () => {
  const UNVOUCHERED = `${ADVANCES}/unvouchered`;

  it("previews the journal of old advances and posts it to the chosen account", async () => {
    const path = `${ADVANCES}/post-accounting`;
    const page = openAdvances({
      api: (api) => {
        api.get(UNVOUCHERED, [alice, bruno]);
        api.post(path, respond(403, { message: "Only Admin or Owner can post accounting" }));
      },
    });
    const dialog = await openAction(page, "button-post-accounting");
    expect(await screen.findByTestId("row-unvouchered-2")).toHaveTextContent("10/05/2026Loan$100");
    expect(dialog).toHaveTextContent("Select a cash account above");
    const confirm = screen.getByTestId("button-confirm-post-accounting");
    expect(confirm).toBeDisabled();
    await pickOption(page, "select-post-cash-account", /Main cash/);
    expect(dialog).toHaveTextContent("CR Main cash");
    expect(confirm).toHaveTextContent("Post $200.00 (2 entries)");
    await page.user.click(confirm);
    expect(await screen.findByText("Only Admin or Owner can post accounting")).toBeInTheDocument();
    page.api.post(path, { posted: 2, skipped: 0 });
    await page.user.click(confirm);
    expect(await screen.findByText("2 advance(s) posted successfully")).toBeInTheDocument();
    expect(page.sent("POST", path)[1]).toEqual({ cashAccountId: 4 });
    await dialogClosed();
  });

  it("does not claim that everything is posted when the list cannot be read", async () => {
    const page = openAdvances({ api: (api) => api.get(UNVOUCHERED, failed) });
    const dialog = await openAction(page, "button-post-accounting");
    const retry = await within(dialog).findByRole("button", { name: "Try again" });
    expect(dialog).not.toHaveTextContent("All advances already have accounting entries");
    page.api.get(UNVOUCHERED, []);
    await page.user.click(retry);
    expect(await within(dialog).findByText("All advances already have accounting entries")).toBeVisible();
    await page.user.click(screen.getByTestId("button-cancel-post-accounting"));
    await dialogClosed();
  });
});

describe("repayment audit", () => {
  const AUDIT = `${ADVANCES}/repayment-audit`;
  const repayment = { id: 8, repaymentDate: "2026-06-10", amount: "40.00", cashAccountId: 4 };
  const audit = {
    advances: [
      { ...alice, caseType: "missing_voucher", repayments: [repayment], missingVoucherRepayments: [repayment] },
      { ...bruno, caseType: "no_repayment", repayments: [], missingVoucherRepayments: [] },
    ],
    summary: { total: 9, ok: 7, missingVoucher: 1, noRepayment: 1 },
  };

  it("lists what is missing, shows the impact and posts it", async () => {
    const path = `${ADVANCES}/post-repayment-vouchers`;
    const page = openAdvances({
      api: (api) => {
        api.get(AUDIT, audit);
        api.get("/api/factory/cash-account-balance/4", { balance: "900.00", name: "Main cash" });
        api.post(path, respond(400, { message: "Cash account not found" }));
      },
    });
    const dialog = await openAction(page, "button-repayment-audit");
    expect(await screen.findByTestId("row-audit-1")).toHaveTextContent("01/06/2026$100.00$40.00Case A");
    expect(screen.getByTestId("row-audit-2")).toHaveTextContent("$100.00$100.00Case B");
    const confirm = screen.getByTestId("button-audit-confirm");
    expect(confirm).toHaveTextContent("$140");
    expect(confirm).toBeDisabled();
    await pickOption(page, "select-audit-cash-account", /Main cash/);
    await waitFor(() => expect(dialog).toHaveTextContent("Cash Account Balance$900.00No change"));
    fireEvent.change(screen.getByTestId("input-audit-date"), { target: { value: "2026-06-15" } });
    await page.user.click(confirm);
    expect(await screen.findByText("Cash account not found")).toBeInTheDocument();
    page.api.post(path, { message: "Posted 2 missing repayment voucher(s) successfully.", posted: 2 });
    await page.user.click(confirm);
    expect(await screen.findByText(/Posted 2 missing/)).toBeInTheDocument();
    expect(page.sent("POST", path)[1]).toEqual({ cashAccountId: 4, repaymentDate: "2026-06-15" });
    await dialogClosed();
  });

  it("scans again on request and says when all is accounted for", async () => {
    const page = openAdvances({ api: (api) => api.get(AUDIT, failed) });
    const dialog = await openAction(page, "button-repayment-audit");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("could not be loaded");
    page.api.get(AUDIT, { advances: [], summary: { total: 9, ok: 9, missingVoucher: 0, noRepayment: 0 } });
    await page.user.click(screen.getByTestId("button-audit-refresh"));
    expect(await within(dialog).findByText("All repayments are fully accounted for")).toBeVisible();
    await page.user.click(screen.getByTestId("button-audit-cancel"));
    await dialogClosed();
  });
});

describe("cash adjustment", () => {
  it("previews both sides of the journal and posts it", async () => {
    const path = `${ADVANCES}/cash-adjustment`;
    const page = openAdvances({ api: (api) => api.post(path, respond(400, { message: "Period is closed" })) });
    const dialog = await openAction(page, "button-cash-adjustment");
    const confirm = screen.getByTestId("button-cadj-confirm");
    await pickOption(page, "select-cadj-account", /Main cash/);
    fireEvent.change(screen.getByTestId("input-cadj-amount"), { target: { value: "15" } });
    expect(dialog).toHaveTextContent("Advance Adjustments$15.00—Main cash—$15.00");
    expect(confirm).toBeDisabled();
    await pickOption(page, "select-cadj-direction", /Debit/);
    expect(dialog).toHaveTextContent("Advance Adjustments—$15.00Main cash$15.00—");
    fireEvent.change(screen.getByTestId("input-cadj-date"), { target: { value: "2026-06-15" } });
    fireEvent.change(screen.getByTestId("input-cadj-narration"), { target: { value: "Count" } });
    expect(confirm).toHaveTextContent("Post Debit — $15.00");
    await waitFor(() => expect(confirm).toBeEnabled());
    await page.user.click(confirm);
    expect(await screen.findByText("Period is closed")).toBeInTheDocument();
    page.api.post(path, { message: "Cash adjustment posted" });
    await page.user.click(confirm);
    expect(await screen.findByText("Adjustment posted")).toBeInTheDocument();
    expect(page.sent("POST", path)[1]).toEqual({
      cashAccountId: 4,
      amount: "15",
      direction: "debit",
      date: "2026-06-15",
      narration: "Count",
    });
    await dialogClosed();
    await openAction(page, "button-cash-adjustment");
    await page.user.click(screen.getByTestId("button-cadj-cancel"));
    await dialogClosed();
  });
});

describe("reconcile balances", () => {
  const PREVIEW = `${ADVANCES}/reconcile/preview`;
  const change = {
    advanceId: 1,
    workerId: 1,
    workerName: "Alice Uwase",
    advanceDate: "2026-06-01",
    originalAmount: "100.00",
    currentBalance: "60.00",
    newBalance: "0.00",
    currentFullyPaid: false,
    newFullyPaid: true,
    changed: true,
  };

  it("shows which balances change before changing them", async () => {
    const path = `${ADVANCES}/reconcile`;
    const page = openAdvances({
      api: (api) => {
        api.get(PREVIEW, { changes: [change, { ...change, advanceId: 2, changed: false }], totalAdvances: 2 });
        api.post(path, respond(409, { message: "Payroll is running" }));
      },
    });
    await openAction(page, "button-reconcile-advances");
    expect(await screen.findByTestId("row-reconcile-preview-1")).toHaveTextContent(
      "Alice Uwase01/06/2026$100.00$60.00$0.00(paid)"
    );
    expect(screen.queryByTestId("row-reconcile-preview-2")).not.toBeInTheDocument();
    const confirm = screen.getByTestId("button-confirm-reconcile");
    expect(confirm).toHaveTextContent("Update 1 Record(s)");
    await page.user.click(confirm);
    expect(await screen.findByText("Payroll is running")).toBeInTheDocument();
    page.api.post(path, { message: "Reconciliation complete — 1 advance record(s) updated" });
    await page.user.click(confirm);
    expect(await screen.findByText(/1 advance record\(s\) updated/)).toBeInTheDocument();
    await dialogClosed();
  });

  it("does not let balances be changed without the preview", async () => {
    const page = openAdvances({ api: (api) => api.get(PREVIEW, failed) });
    const dialog = await openAction(page, "button-reconcile-advances");
    const retry = await within(dialog).findByRole("button", { name: "Try again" });
    expect(screen.getByTestId("button-confirm-reconcile")).toBeDisabled();
    page.api.get(PREVIEW, { changes: [], totalAdvances: 0 });
    await page.user.click(retry);
    expect(await within(dialog).findByText(/All balances are already correct/)).toBeVisible();
    expect(screen.getByTestId("button-confirm-reconcile")).toHaveTextContent("Nothing to Change");
    await page.user.click(screen.getByTestId("button-cancel-reconcile"));
    await dialogClosed();
  });
});
