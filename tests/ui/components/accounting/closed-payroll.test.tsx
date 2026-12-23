/** Correcting a payroll that was already paid: the exact correction sent after review. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ClosedPayrollCorrection } from "@/components/erprunpayroll/ClosedPayrollCorrection";
import type { PayrollRun } from "@/components/erprunpayroll/types";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const RUN = "/api/payroll/runs/8";
const item = (employeeId: number, employeeName: string, payrollDeduction: string) => ({
  id: employeeId * 10,
  runId: 8,
  employeeId,
  employeeName,
  groupName: null,
  baseSalary: "300.00",
  deduction: "20.00",
  payrollDeduction,
  netPay: "270.00",
});
const run: PayrollRun = {
  id: 8,
  status: "paid",
  date: "2026-05-31",
  notes: null,
  paymentAccountId: 70,
  paidAt: "2026-05-31",
  createdAt: "2026-05-31",
  itemCount: 2,
  totalNet: "540.00",
  totalBase: "600.00",
  items: [item(1, "Ada Mensah", "10.00"), item(2, "Kofi Boateng", "0")],
  managementCorrection: { locked: false, available: true, revision: 4, paymentAccountId: null, history: [] },
};
const cash = [{ id: 71, name: "Petty Cash", code: "PC", accountType: "asset" }];

function renderCorrection(options: RenderPageOptions = {}) {
  return renderPage(<ClosedPayrollCorrection run={run} cashAccounts={cash} />, { confirmHost: true, ...options });
}
async function openForm(page: ReturnType<typeof renderPage>) {
  await page.user.click(screen.getByRole("button", { name: "Correct closed payroll" }));
  return within(await screen.findByRole("dialog", { name: "Correct paid payroll #8" }));
}

describe("Closed payroll correction", () => {
  it("needs a reason, asks for confirmation and sends only the changed deduction", async () => {
    const page = renderCorrection({ api: (api) => api.patch(RUN, { changed: true, delta: "25.00" }) });
    const form = await openForm(page);
    const reason = form.getByLabelText(/Reason and payment evidence/);
    await page.user.type(reason, "ok");
    await page.user.click(form.getByRole("button", { name: "Post correction" }));
    expect(await form.findByText("Enter at least 3 characters.")).toBeInTheDocument();
    const [adaSalary] = form.getAllByLabelText("Corrected base salary (USD)");
    await page.user.clear(adaSalary);
    await page.user.type(adaSalary, "325.00");
    const [, kofiDeduction] = form.getAllByLabelText("Corrected one-time deduction (USD)");
    await page.user.clear(kofiDeduction);
    await page.user.type(kofiDeduction, "5");
    await page.user.clear(reason);
    await page.user.type(reason, "Missed overtime");
    await page.user.click(form.getByRole("button", { name: "Post correction" }));

    let confirm = within(await screen.findByRole("alertdialog"));
    await page.user.click(confirm.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);

    await page.user.click(form.getByRole("button", { name: "Post correction" }));
    confirm = within(await screen.findByRole("alertdialog"));
    await page.user.click(confirm.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Payroll correction posted")).toBeInTheDocument();
    expect(screen.getByText("Current-period difference: USD 25.00")).toBeInTheDocument();
    expect(page.sent("PATCH", RUN)).toEqual([
      {
        action: "correct-closed",
        expectedRevision: 4,
        notes: "Missed overtime",
        paymentAccountId: 70,
        correctionItems: [
          { employeeId: 1, baseSalary: "325.00" },
          { employeeId: 2, baseSalary: "300.00", payrollDeduction: "5" },
        ],
      },
    ]);
  });

  it.each([
    ["No changes", "No voucher was created.", { changed: false }],
    [
      "Correction failed",
      /Payroll was changed by someone else/,
      respond(409, { message: "Payroll was changed by someone else" }),
    ],
  ])("reports: %s", async (title, detail, answer) => {
    const page = renderCorrection({ api: (api) => api.patch(RUN, answer) });
    const form = await openForm(page);
    await page.user.click(form.getByLabelText("Funding account"));
    expect(screen.getByRole("option", { name: "Original account #70" })).toBeInTheDocument();
    await page.user.click(screen.getByRole("option", { name: "Petty Cash" }));
    await page.user.type(form.getByLabelText(/Reason and payment evidence/), "Check");
    await page.user.click(form.getByRole("button", { name: "Post correction" }));
    await page.user.click(await screen.findByRole("button", { name: "Confirm" }));
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText(detail)).toBeInTheDocument();
    expect(page.sent("PATCH", RUN)).toEqual([expect.objectContaining({ paymentAccountId: 71 })]);
  });
});
