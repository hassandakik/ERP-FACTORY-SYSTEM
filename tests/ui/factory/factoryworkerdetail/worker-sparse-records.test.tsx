/** Worker page with older, incomplete records, and leaving every dialog with Escape. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { rowCells } from "../pickers";
import { advance, advances, click, openWorker, payroll, worker, WORKER } from "./workerWorld";

const bare = {
  baseSalary: "300.00",
  bonuses: null,
  advances: null,
  netSalary: null,
  status: "CORRECTED",
  periodEnd: null,
};

describe("incomplete records", () => {
  it("leaves missing amounts out of the totals and shows an unknown status as a draft", async () => {
    openWorker("statement", {
      api: (api) =>
        api
          .get(`${WORKER}/payrolls`, [payroll(34, bare), payroll(35, { ...bare, status: "PAID" })])
          .get(`${WORKER}/advances`, [advance(55, { amount: null, remainingBalance: null })]),
    });
    await screen.findByTestId("row-payroll-34");
    expect(rowCells("row-payroll-34").slice(3, 8)).toEqual(["—", "—", "—", "Draft", "—"]);
    for (const total of ["stat-net-balance", "stat-total-paid", "stat-total-pending", "stat-advances-left"])
      expect(screen.getByTestId(total)).toHaveTextContent("$0.00");
  });

  it("shows a payroll without attendance, bales or shift", async () => {
    const detail = { ...payroll(31, { transport: null, deductions: null }), presentDays: null, absentDays: null };
    const page = openWorker("statement", {
      api: (api) => api.get("/api/factory/payrolls/31/detail", { payroll: detail, attendance: [] }),
    });
    await click(page, "button-detail-payroll-31");
    expect(await screen.findByText(/^No attendance records for this period/)).toBeVisible();
    expect(screen.queryByText("Production")).not.toBeInTheDocument();
    page.api.get("/api/factory/payrolls/32/detail", {
      payroll: { ...detail, balesCount: 0, kgProcessed: "12.34", overtimeHours: "0" },
      attendance: [{ id: 2, attendanceDate: "2026-05-02", status: "Holiday", shift: null, notes: "Public holiday" }],
    });
    await page.user.keyboard("{Escape}");
    await click(page, "button-detail-payroll-32");
    expect(await screen.findByText("12.3")).toBeVisible();
    expect(rowCells("row-detail-att-2")).toEqual(["2026-05-02", "Sat", "Holiday", "—", "Public holiday"]);
  });

  it("lists old advances and repayments without an amount or account", async () => {
    const page = openWorker("advances", {
      api: (api) =>
        api
          .get(`${WORKER}/advances`, [advance(56, { amount: null, repaymentType: "manual_repayment" })])
          .get("/api/factory/advances/56/repayments", [
            { id: 9, amount: null, repaymentDate: "2026-04-01", cashAccountId: null, notes: null },
          ]),
    });
    await click(page, "button-expand-advance-56");
    await screen.findByTestId("row-repayment-9");
    expect(rowCells("row-repayment-9").slice(1)).toEqual(["—", "—", "$0.00", "—"]);
  });

  it("says when no account can receive a repayment, and when the accounts cannot be read", async () => {
    const page = openWorker("advances", { api: (api) => api.get("/api/factory/cash-accounts", []) });
    await click(page, "button-repay-advance-51");
    expect(await screen.findByText("No cash or bank accounts are available.")).toBeVisible();
    page.unmount();
    const failing = openWorker("advances", {
      api: (api) => api.get("/api/factory/cash-accounts", respond(500, { message: "Database is busy" })),
    });
    await click(failing, "button-repay-advance-51");
    expect(await screen.findByText("Could not load receiving accounts.")).toBeVisible();
  });

  it("starts the settlement on the first of the month when no start date is recorded", async () => {
    const page = openWorker(undefined, {
      api: (api) => api.get(WORKER, { ...worker, dateJoined: null, photoUrl: "/files/amina.png" }),
    });
    await click(page, "button-end-contract");
    expect(await screen.findByLabelText("Period Start")).toHaveValue("2026-06-01");
  });
});

describe("leaving a dialog with Escape", () => {
  it.each([
    ["statement", "button-pay-payroll-32"],
    ["statement", "button-fix-acct-32"],
    ["statement", "button-detail-payroll-32"],
    ["advances", "button-repay-advance-51"],
    ["advances", "button-bulk-repay-all"],
    ["documents", "button-view-doc-1"],
    ["documents", "button-delete-doc-1"],
    ["profile", "button-end-contract"],
  ])("closes what %s / %s opened and changes nothing", async (tab, button) => {
    const file = { id: 1, workerId: 7, originalName: "id.png", fileUrl: "/files/id.png", fileType: "image/png" };
    const page = openWorker(tab, {
      role: "Developer",
      api: (api) =>
        api
          .get(`${WORKER}/advances`, advances)
          .get(`${WORKER}/documents`, [{ ...file, fileSize: null, uploadedAt: null }])
          .get("/api/factory/payrolls/32/detail", { payroll: payroll(32), attendance: [] }),
    });
    await click(page, button);
    await screen.findByRole("dialog");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
  });
});
