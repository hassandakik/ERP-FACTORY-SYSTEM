/**
 * Weekly Flat Bonus Payments — checks that only read: the ledger
 * reconciliation for the chosen weeks and the Excel audit workbook (one row per
 * reviewed worker/week, and per-worker unpaid / paid / reversed totals).
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFromBuffer } from "@/lib/excelHelper";
import { ProductionTargetWeeklyBonusPaymentsPanel } from "@/pages/factory/productiontargets/ProductionTargetWeeklyBonusPaymentsPanel";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { pinClock } from "./productionTargetsPage";
import { ACCOUNTS, RECONCILE, WEEKLY_PAYMENTS, accounts, weeklyRows } from "./weeklyBonusFixtures";

const { downloadBlob } = vi.hoisted(() => ({ downloadBlob: vi.fn<(file: Blob, name: string) => void>() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob }));

beforeEach(pinClock);
afterEach(() => vi.useRealTimers());

function mount(api?: RenderPageOptions["api"]): RenderedPage {
  return renderPage(<ProductionTargetWeeklyBonusPaymentsPanel initialDate="2026-11-18" />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    api: (fake) => {
      fake.get(WEEKLY_PAYMENTS, { start: "2026-11-16", end: "2026-11-16", currency: "USD", payments: weeklyRows });
      fake.get(ACCOUNTS, accounts);
      api?.(fake);
    },
  });
}

async function rowsOf(sheetName: string): Promise<unknown[][]> {
  await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
  const workbook = await readFromBuffer(await downloadBlob.mock.calls[0][0].arrayBuffer());
  const rows: unknown[][] = [];
  defined(workbook.getWorksheet(sheetName), "workbook.getWorksheet(sheetName)").eachRow((row, number) => {
    if (number > 5) rows.push((row.values as unknown[]).slice(1));
  });
  return rows;
}

describe("Weekly flat bonus checks", () => {
  it("verifies the ledger for the chosen weeks and lists each exception", async () => {
    const page = mount((api) =>
      api.get(RECONCILE, {
        paymentCount: 2,
        passed: 1,
        failed: 1,
        discrepancies: [
          { paymentId: 502, workerId: 5, weekStart: "2026-11-16", issues: ["voucher missing", "amount differs"] },
        ],
        note: "",
      })
    );
    await screen.findByText("Ali", { selector: "p.font-medium" });
    await page.user.click(screen.getByRole("button", { name: "Verify accounting" }));
    const audit = await screen.findByTestId("weekly-bonus-reconciliation");
    expect(within(audit).getByText(/^Accounting reconciliation: 1 passed, 1 exceptions across 2/)).toBeInTheDocument();
    expect(
      within(audit).getByText("Payment #502 · worker #5 · 2026-11-16: voucher missing, amount differs")
    ).toBeInTheDocument();
    expect(page.api.callsTo("GET", RECONCILE)[0].query.toString()).toBe("start=2026-11-16&end=2026-11-16");
    expect(page.writes()).toEqual([]);
  });

  it("says a check with no payments certifies nothing, and reports a failed check", async () => {
    const page = mount((api) =>
      api.get(RECONCILE, { paymentCount: 0, passed: 0, failed: 0, discrepancies: [], note: "" })
    );
    await screen.findByText("Ali", { selector: "p.font-medium" });
    await page.user.click(screen.getByRole("button", { name: "Verify accounting" }));
    expect(await screen.findByText(/a zero-claim check does not certify posting/)).toBeInTheDocument();

    page.api.get(RECONCILE, respond(500, { message: "Ledger busy" }));
    await page.user.click(screen.getByRole("button", { name: "Verify accounting" }));
    expect(await screen.findByText("Ledger busy")).toBeInTheDocument();
  });

  it("exports one audit row per reviewed worker/week and each worker's totals", async () => {
    const page = mount();
    await screen.findByText("Ali", { selector: "p.font-medium" });
    await page.user.click(screen.getByRole("button", { name: /Export Excel/ }));

    const audit = await rowsOf("Weekly Bonus Audit");
    expect(audit.slice(0, 5).map((row) => row.slice(0, 15))).toEqual([
      ["2026-11-16", "2026-11-21", "Ali", 1, 60, 72, 12, "Pressing (72)", 25, "approved", "UNPAID", "", "", "", ""],
      ["2026-11-16", "2026-11-21", "Bea", 2, 60, 66, 6, "Pressing (72)", 17.5, "approved", "UNPAID", "", "", "", ""],
      [
        "2026-11-16",
        "2026-11-21",
        "Cid",
        3,
        60,
        72,
        12,
        "Pressing (72)",
        30,
        "approved",
        "POSTED",
        "2026-11-17",
        "Cash USD",
        9001,
        "",
      ],
      ["2026-11-16", "2026-11-21", "Dan", 4, 60, 40, 0, "Pressing (72)", 0, "rejected", "NOT PAYABLE", "", "", "", ""],
      [
        "2026-11-16",
        "2026-11-21",
        "Eve",
        5,
        60,
        72,
        12,
        "Pressing (72)",
        20,
        "approved",
        "REVERSED",
        "2026-11-17",
        "Cash USD",
        9002,
        9003,
      ],
    ]);
    const totals = await rowsOf("Worker Totals");
    expect(totals.slice(0, 5)).toEqual([
      ["Ali", 1, 1, 25, 0, 0, 1, 0],
      ["Bea", 2, 1, 17.5, 0, 0, 1, 0],
      ["Cid", 3, 1, 0, 30, 0, 1, 0],
      ["Dan", 4, 1, 0, 0, 0, 0, 1],
      ["Eve", 5, 1, 0, 0, 20, 1, 0],
    ]);
    expect(downloadBlob.mock.calls[0][1]).toMatch(/\.xlsx$/);
    expect(await screen.findByText("Weekly bonus Excel exported")).toBeInTheDocument();
  });
});
