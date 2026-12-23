/** Factory advances: the list, its filters and what can be done to one advance. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import FactoryAdvancesTab from "@/pages/factory/workers-hub/FactoryAdvancesTab";
import { respond } from "../../pageHarness";
import { COMPANY_A, COMPANY_B, perCompany, renderWithCompanySwitch } from "../company-switch/companySwitchHarness";
import { captureDownloads, workbookRows } from "../downloads";
import { pickOption, rowCells } from "../pickers";
import { ADVANCES, advance, alice, chantal, dialogClosed, openAction, openAdvances } from "./advancesWorld";

describe("the list", () => {
  it("shows every advance and exports the rows of the chosen worker", async () => {
    const files = captureDownloads();
    const page = openAdvances();
    await screen.findByTestId("row-advance-1");
    expect(rowCells("row-advance-1").slice(1, 8)).toEqual([
      "Alice Uwase",
      "01/06/2026",
      "$100.00",
      "$60.00",
      "Salary Ded.",
      "Outstanding",
      "—",
    ]);
    expect(rowCells("row-advance-2")).toContain("Loan");
    expect(rowCells("row-advance-3")).toEqual(expect.arrayContaining(["Paid", "Rent"]));
    await pickOption(page, "select-filter-worker", "Bruno Mugisha");
    expect(screen.queryByTestId("row-advance-1")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-export-advances"));
    await page.user.click(await screen.findByRole("menuitem", { name: /excel/i }));
    await waitFor(() => expect(files).toHaveLength(1));
    const cells = (await workbookRows(files[0])).flat();
    expect(cells).toEqual(expect.arrayContaining(["Bruno Mugisha", "Loan", 100, 60]));
    expect(cells).not.toContain("Alice Uwase");
  });

  it("asks the server for a status, and says when nothing matches", async () => {
    const page = openAdvances({
      api: (api) => api.get(ADVANCES, ({ query }) => (query.get("status") === "paid" ? [] : [alice, chantal])),
    });
    await screen.findByTestId("row-advance-1");
    await pickOption(page, "select-filter-status", "Fully Paid");
    expect(await screen.findByText("Try adjusting your filters")).toBeVisible();
    page.unmount();
    openAdvances({ api: (api) => api.get(ADVANCES, []) });
    expect(await screen.findByText("Record an advance to get started")).toBeVisible();
  });

  it("offers another try when the advances cannot be read, instead of saying there are none", async () => {
    const page = openAdvances({ api: (api) => api.get(ADVANCES, respond(500, { message: "Down" })) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText("No advances found")).not.toBeInTheDocument();
    page.api.get(ADVANCES, [alice]);
    await page.user.click(retry);
    expect(await screen.findByTestId("row-advance-1")).toBeVisible();
  });

  it("reads the other company's advances after a switch", async () => {
    const { switchCompany } = renderWithCompanySwitch(<FactoryAdvancesTab />, {
      api: (api, server) =>
        api.get(
          ADVANCES,
          perCompany(server, { [COMPANY_A]: [alice], [COMPANY_B]: [advance(9, "Other company worker")] })
        ),
    });
    await screen.findByText("Alice Uwase");
    switchCompany();
    expect(await screen.findByText("Other company worker")).toBeVisible();
    expect(screen.queryByText("Alice Uwase")).not.toBeInTheDocument();
  });

  it("leaves a read-only user the list and the audits only", async () => {
    const page = openAdvances({ role: "View Only" });
    await screen.findByTestId("row-advance-1");
    for (const id of [
      "button-add-advance",
      "button-bulk-advance",
      "button-delete-advance-1",
      "button-receive-repayment-1",
    ])
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-advances-actions"));
    const items = (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
    expect(items).toEqual(["Repayment Audit", "Reconcile Balances"]);
  });
});

describe("one advance", () => {
  it("records an advance, keeping the form when the server refuses", async () => {
    const path = "/api/factory/workers/2/advances";
    const page = openAdvances({ api: (api) => api.post(path, respond(400, { message: "Worker is inactive" })) });
    await page.user.click(await screen.findByTestId("button-add-advance"));
    await page.user.click(await screen.findByTestId("button-submit-advance"));
    expect(page.writes()).toEqual([]);
    await pickOption(page, "select-advance-worker", "Bruno Mugisha");
    await page.user.type(screen.getByTestId("input-advance-amount"), "75.5");
    await pickOption(page, "select-advance-cash-account", /Bank/);
    await pickOption(page, "select-advance-repayment-type", "Manual Repayment (Loan)");
    await page.user.type(screen.getByTestId("input-advance-notes"), "School");
    await page.user.click(screen.getByTestId("button-submit-advance"));
    expect(await screen.findByText("Worker is inactive")).toBeInTheDocument();
    page.api.post(path, { id: 9 });
    await page.user.click(screen.getByTestId("button-submit-advance"));
    expect(await screen.findByText("Advance recorded")).toBeInTheDocument();
    expect(page.sent("POST", path)[1]).toEqual({
      advanceDate: "2026-06-15",
      amount: "75.5",
      cashAccountId: 5,
      notes: "School",
      repaymentType: "manual_repayment",
    });
    await dialogClosed();
  });

  it("deletes an outstanding advance only when confirmed", async () => {
    const page = openAdvances({
      api: (api) => api.delete(`${ADVANCES}/1`, respond(409, { message: "It already has repayments" })),
    });
    await page.user.click(await screen.findByTestId("button-delete-advance-1"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("this advance of $100.00 for Alice Uwase");
    await page.user.click(screen.getByTestId("button-cancel-delete"));
    await dialogClosed();
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete-advance-1"));
    await page.user.click(await screen.findByTestId("button-confirm-delete"));
    expect(await screen.findByText("It already has repayments")).toBeInTheDocument();
    page.api.delete(`${ADVANCES}/1`, { success: true });
    page.api.get(ADVANCES, [chantal]);
    await page.user.click(screen.getByTestId("button-confirm-delete"));
    expect(await screen.findByText("Advance deleted")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId("row-advance-1")).not.toBeInTheDocument());
  });

  it("reverses a paid advance only when confirmed", async () => {
    const path = `${ADVANCES}/3/reverse`;
    const page = openAdvances({ api: (api) => api.post(path, respond(409, { message: "Payroll is closed" })) });
    await page.user.click(await screen.findByTestId("button-reverse-advance-3"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Chantal Ineza");
    await page.user.click(screen.getByTestId("button-cancel-reverse"));
    await dialogClosed();
    await page.user.click(screen.getByTestId("button-reverse-advance-3"));
    await page.user.click(await screen.findByTestId("button-confirm-reverse"));
    expect(await screen.findByText("Payroll is closed")).toBeInTheDocument();
    page.api.post(path, { success: true });
    await page.user.click(screen.getByTestId("button-confirm-reverse"));
    expect(await screen.findByText("Advance reversed")).toBeInTheDocument();
    await dialogClosed();
  });

  it("receives a repayment into a cash account", async () => {
    const path = `${ADVANCES}/1/repayments`;
    const page = openAdvances({ api: (api) => api.post(path, { voucherNumber: "RV-9" }) });
    await page.user.click(await screen.findByTestId("button-receive-repayment-1"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Alice Uwase owes $60.00");
    expect(screen.getByTestId("button-submit-repay")).toBeDisabled();
    fireEvent.change(screen.getByTestId("input-repay-amount"), { target: { value: "25" } });
    await page.user.click(within(dialog).getByRole("combobox"));
    await page.user.click(await screen.findByRole("option", { name: /Main cash/ }));
    await page.user.click(screen.getByTestId("button-submit-repay"));
    expect(await screen.findByText("Receipt voucher RV-9")).toBeInTheDocument();
    expect(page.sent("POST", path)).toEqual([
      { repaymentDate: "2026-06-15", amount: "25.00", requireReceipt: true, cashAccountId: 4 },
    ]);
    await dialogClosed();
  });

  it("records one with only a worker and an amount", async () => {
    const path = "/api/factory/workers/1/advances";
    const page = openAdvances({ api: (api) => api.post(path, { id: 9 }) });
    await screen.findByTestId("row-advance-1");
    await page.user.click(screen.getByTestId("button-add-advance"));
    await pickOption(page, "select-advance-worker", "Alice Uwase");
    await page.user.type(screen.getByTestId("input-advance-amount"), "20");
    await page.user.click(screen.getByTestId("button-submit-advance"));
    expect(await screen.findByText("Advance recorded")).toBeInTheDocument();
    expect(page.sent("POST", path)).toEqual([
      { advanceDate: "2026-06-15", amount: "20", repaymentType: "salary_deduction" },
    ]);
  });

  it("keeps the repayment open when the server refuses it", async () => {
    const path = `${ADVANCES}/1/repayments`;
    const page = openAdvances({ api: (api) => api.post(path, respond(400, { message: "Account is closed" })) });
    await page.user.click(await screen.findByTestId("button-receive-repayment-1"));
    fireEvent.change(await screen.findByTestId("input-repay-amount"), { target: { value: "25" } });
    await page.user.click(within(screen.getByRole("dialog")).getByRole("combobox"));
    await page.user.click(await screen.findByRole("option", { name: /Bank/ }));
    await page.user.click(screen.getByTestId("button-submit-repay"));
    expect(await screen.findByText("Account is closed")).toBeInTheDocument();
    page.api.post(path, { voucherNumber: null });
    await page.user.click(screen.getByTestId("button-submit-repay"));
    expect(await screen.findByText("Repayment recorded")).toBeInTheDocument();
    await dialogClosed();
  });
});

describe("closing a dialog", () => {
  it("sends nothing, whichever it is", async () => {
    const page = openAdvances({
      api: (api) => {
        api.get(`${ADVANCES}/unvouchered`, [alice, advance(4, "Alice Uwase")]);
        api.get(`${ADVANCES}/repayment-audit`, {
          advances: [],
          summary: { total: 0, ok: 0, missingVoucher: 0, noRepayment: 0 },
        });
        api.get(`${ADVANCES}/reconcile/preview`, { changes: [], totalAdvances: 0 });
      },
    });
    await screen.findByTestId("row-advance-1");
    const close = async () => {
      await page.user.click(await screen.findByRole("button", { name: "Close dialog" }));
      await dialogClosed();
    };
    for (const id of ["button-delete-advance-1", "button-reverse-advance-3", "button-receive-repayment-1"]) {
      await page.user.click(screen.getByTestId(id));
      await close();
    }
    for (const id of ["button-post-accounting", "button-repayment-audit", "button-reconcile-advances"]) {
      await openAction(page, id);
      await close();
    }
    expect(page.writes()).toEqual([]);
  });
});
