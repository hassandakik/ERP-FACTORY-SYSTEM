/**
 * The figures and refusals of a rental statement: totals from the server's own
 * month figures or, for months without them, from the stored amounts; an
 * overpaid tenant; and a former tenant's statement, which cannot be changed.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FormerRentalStatement } from "@shared/formerRentalStatement";
import { useLedgerViewState } from "@/pages/properties/property-rental/components/useLedgerViewState";
import type { Contract, LedgerRow } from "@/pages/properties/property-rental/types";
import { renderPage } from "../pageHarness";
import { PROPERTIES, contract, month, openRentals, openUnit, unit } from "./rentalPage";

afterEach(() => vi.restoreAllMocks());

async function printed(ledger: LedgerRow[], fields: Partial<Contract> = {}) {
  const frame = document.createElement("iframe");
  frame.title = "Printed statement";
  document.body.append(frame);
  const target = frame.contentWindow;
  if (!target) throw new Error("no print window");
  vi.spyOn(target, "print").mockImplementation(() => undefined);
  vi.spyOn(window, "open").mockReturnValue(target);
  const { page } = openRentals({ units: [unit(1, "A1", { contract: contract(1, fields) })], detail: { ledger } });
  const dialog = await openUnit(page, "A1", "Statement");
  await page.user.click(dialog.getByRole("button", { name: /Print/ }));
  await waitFor(() => expect(target.document.querySelector("tr.total")).not.toBeNull());
  const total = Array.from(target.document.querySelectorAll<HTMLElement>("tr.total td"));
  const info = target.document.querySelector(".info-grid")?.textContent ?? "";
  frame.remove();
  return { totals: total.map((cell) => cell.textContent), color: total[3].style.color, info };
}

/** A month as an older server sent it: stored amounts only. */
const stored = (id: number, monthNumber: number, paidAmount: string): LedgerRow => ({
  id,
  year: 2026,
  month: monthNumber,
  expectedAmount: "200.00",
  paidAmount,
});

describe("statement totals", () => {
  it("adds up the stored amounts when the server sent no month figures", async () => {
    const { totals, color } = await printed([stored(1, 1, "200.00"), stored(2, 2, "50.00")]);
    expect(totals).toEqual(["TOTALS", "$400", "$250", "$150", ""]);
    expect(color).toBe("rgb(185, 28, 28)");
  });

  it("shows an overpaid tenant as a credit", async () => {
    const { totals, color } = await printed([
      month(1, 1, { allPostedPaid: 260 }),
      month(2, 2, { expectedAsOf: undefined, allPostedPaid: undefined, effectivePaidAmount: 40 }),
      month(3, 3, {
        expectedAsOf: 0,
        allPostedPaid: undefined,
        effectivePaidAmount: undefined,
        paidAmount: "10.00",
      }),
    ]);
    expect(totals).toEqual(["TOTALS", "$200", "$310", "$110 CR", ""]);
    expect(color).toBe("rgb(21, 128, 61)");
  });

  it("leaves out a guarantee of zero, and shows a settled balance in black", async () => {
    const { totals, color, info } = await printed([month(1, 1, { allPostedPaid: 200 })], {
      guaranteeAmount: "0.00",
    });
    expect(totals[3]).toBe("$0");
    expect(color).toBe("rgb(23, 32, 51)");
    expect(info).not.toContain("Guarantee");
    expect(info).toContain("05/01/2026");
  });
});

describe("a former tenant's statement", () => {
  const former: FormerRentalStatement = {
    tenant: {
      companyId: 1,
      contractId: 5,
      unitId: 1,
      tenantName: "Old Tenant",
      unitNumber: "A1",
      locationGroup: "KOLWEZI",
      unitType: "WAREHOUSE",
      currency: "USD",
      startDate: "2025-01-01",
      endDate: null,
    },
    monthlyRent: "150.00",
    guaranteeRequired: "0.00",
    guaranteePostedAmount: "0.00",
    guaranteePostedToStatement: false,
    guaranteeReceipts: null,
    guaranteeRefunds: null,
    guaranteeApplied: null,
    guaranteeNet: null,
    notes: null,
    statementNote: null,
    totalExpected: "300.00",
    totalPaid: "350.00",
    balance: "-50.00",
    allocationMismatch: false,
    ledger: [],
    payments: [],
    guaranteeVouchers: [],
  };

  function Statement() {
    const state = useLedgerViewState({
      ledger: [],
      postedPayments: [],
      scheduledPayments: [],
      guaranteePayments: [],
      contract: contract(5, { status: "ENDED" }),
      unitId: 1,
      formerStatement: former,
    });
    return (
      <main>
        <h1>Statement</h1>
        <p>
          {state.readOnly ? "Read only" : "Open"}: {state.totalExpected} / {state.totalPaid} / {state.balance}
        </p>
        <button onClick={() => state.saveNote.mutate()}>Save note</button>
        <button onClick={() => state.fixAllocation.mutate()}>Fix allocation</button>
        <button onClick={() => state.reverseAccrual.mutate(12)}>Reverse accrual</button>
      </main>
    );
  }

  it.each([
    ["Save note", "Failed to save note"],
    ["Fix allocation", "Historical statements are read-only"],
    ["Reverse accrual", "Historical statements are read-only"],
  ])("keeps the recorded totals and refuses %s", async (action, reason) => {
    const page = renderPage(<Statement />, { company: { companyType: "properties" } });
    expect(screen.getByText("Read only: 300 / 350 / -50")).toBeInTheDocument();
    await page.user.click(within(screen.getByRole("main")).getByRole("button", { name: action }));
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    expect(page.api.callsTo("GET", `${PROPERTIES}/units`)).toEqual([]);
  });
});
