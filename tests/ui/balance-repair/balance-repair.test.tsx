/** Finding balances that drifted, repairing them and putting the repair back. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import BalanceRepair from "@/pages/balance-repair/BalanceRepair";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const ROOT = "/api/admin/repair-balances";
const place = { tenantName: "Mary", unitLabel: "Shop 1", contractId: 5 };
const found = {
  ledgerDrifts: [
    { ...place, id: 1, year: 2026, month: 3, module: "ERP", storedPaid: 100, computedPaid: 1250.5, diff: 1150.5 },
  ],
  voucherEntryMissing: [
    {
      ...place,
      paymentId: 2,
      voucherId: 71,
      module: "FACTORY",
      amount: 90,
      paymentDate: "2026-03-02",
      cashAccountName: "Cash",
      unitType: "SHOP",
      issue: "EMPTY_VOUCHER",
    },
    {
      ...place,
      paymentId: 3,
      voucherId: 72,
      module: "PROPERTIES",
      amount: 80,
      paymentDate: "2026-03-03",
      cashAccountName: "Bank",
      unitType: "WAREHOUSE",
      issue: "SOFT_DELETED_VOUCHER",
    },
  ],
  orphanedTransfers: [
    {
      transferId: 8,
      description: "",
      amount: 500,
      transferDate: "2026-02-01",
      fromCompanyName: "North",
      toCompanyName: "South",
      orphanedSide: "FROM",
      orphanedVoucherId: 81,
      issue: "SOFT_DELETED",
    },
    {
      transferId: 9,
      description: "Loan",
      amount: 60,
      transferDate: "2026-02-02",
      fromCompanyName: "North",
      toCompanyName: "South",
      orphanedSide: "TO",
      orphanedVoucherId: 82,
      issue: "UNKNOWN_CODE",
    },
  ],
  depositFlagMismatches: [
    {
      ...place,
      contractId: 11,
      module: "ERP",
      guaranteeAmount: 300,
      flagValue: true,
      voucherExists: false,
      issue: "STALE_FLAG",
    },
    {
      ...place,
      contractId: 12,
      module: "ERP",
      guaranteeAmount: 310,
      flagValue: false,
      voucherExists: true,
      issue: "MISSING_FLAG",
    },
    {
      ...place,
      contractId: 13,
      module: "ERP",
      guaranteeAmount: 320,
      voucherAmount: 350,
      flagValue: true,
      voucherExists: true,
      issue: "AMOUNT_MISMATCH",
    },
    {
      ...place,
      contractId: 14,
      module: "ERP",
      guaranteeAmount: 330,
      flagValue: true,
      voucherExists: true,
      issue: "AMOUNT_MISMATCH",
    },
  ],
  totalDiscrepancies: 9,
};
const clean = {
  ledgerDrifts: [],
  voucherEntryMissing: [],
  orphanedTransfers: [],
  depositFlagMismatches: [],
  totalDiscrepancies: 0,
};
const SNAPSHOT = { ledger: [{ id: 1, paidAmount: "100.00" }] };
const applied = {
  repairRunId: 40,
  snapshot: SNAPSHOT,
  ledgerFixed: 1,
  voucherEntriesFixed: 2,
  orphansFixed: 2,
  depositsFixed: 1,
};

const open = (api: RenderPageOptions["api"]) =>
  renderPage(<BalanceRepair />, { route: "/admin/balance-repair", role: "Admin", api });
const scan = () => screen.getByRole("button", { name: "Scan for Issues" });

describe("balance repair", () => {
  it("shows each kind of issue and what the repair would do", async () => {
    const page = open((api) => api.get(`${ROOT}/scan`, found));
    expect(screen.queryByTestId("button-apply-fixes")).toBeNull();
    await page.user.click(scan());
    expect(await screen.findByText("Found 9 issues.")).toBeInTheDocument();
    expect(screen.getByTestId("row-ledger-drift-1")).toHaveTextContent(
      "ERP ShopsMaryShop 1Mar 2026100.001,250.501,150.50"
    );
    expect(screen.getByTestId("row-voucher-missing-71")).toHaveTextContent(
      /FactoryMary.*Shop \(Expense\).*Voucher has no entries/
    );
    expect(screen.getByTestId("row-voucher-missing-72")).toHaveTextContent(
      /Properties.*Warehouse \(Income\).*Voucher was deleted/
    );
    expect(screen.getByTestId("row-orphan-8")).toHaveTextContent(/NorthSouth—.*500\.00Source side/);
    expect(screen.getByTestId("row-orphan-9")).toHaveTextContent(/Loan.*Destination sideUNKNOWN_CODE/);
    expect(screen.getByTestId("row-deposit-11")).toHaveTextContent(/300\.00NoneReset to Unposted/);
    expect(screen.getByTestId("row-deposit-12")).toHaveTextContent(/310\.00310\.00Set flag to Posted/);
    expect(screen.getByTestId("row-deposit-13")).toHaveTextContent(/320\.00350\.00Sync: 320\.00 → 350\.00/);
    expect(screen.getByTestId("row-deposit-14")).toHaveTextContent(/330\.000\.00/);
    expect(page.writes()).toEqual([]);
  });

  it("repairs, and puts the same run back on request", async () => {
    const page = open((api) => {
      api.get(`${ROOT}/scan`, found);
      api.post(`${ROOT}/apply`, respond(409, { message: "Another repair is running" }));
      api.post(`${ROOT}/undo`, respond(409, { message: "Rows changed since" }));
    });
    await page.user.click(scan());
    await page.user.click(await screen.findByRole("button", { name: "Apply 9 Fixes" }));
    expect(await screen.findByText("Another repair is running")).toBeInTheDocument();
    // The findings are still there to try again.
    expect(screen.getByTestId("row-ledger-drift-1")).toBeInTheDocument();
    page.api.post(`${ROOT}/apply`, applied);
    await page.user.click(screen.getByRole("button", { name: "Apply 9 Fixes" }));
    expect(await screen.findByText("Repair Applied")).toBeInTheDocument();
    expect(screen.getByText(/re-posted/)).toHaveTextContent(
      "1 ledger row · 2 vouchers re-posted · 2 orphaned transfers cleaned · 1 deposit flag fixed."
    );
    await page.user.click(screen.getByRole("button", { name: "Undo Repair" }));
    expect(await screen.findByText("Rows changed since")).toBeInTheDocument();
    page.api.post(`${ROOT}/undo`, { success: true });
    await page.user.click(screen.getByRole("button", { name: "Undo Repair" }));
    expect(await screen.findByText("All changes have been reverted.")).toBeInTheDocument();
    expect(page.sent("POST", `${ROOT}/undo`).at(-1)).toMatchObject({ repairRunId: 40, snapshot: SNAPSHOT });
    expect(screen.queryByText("Repair Applied")).toBeNull();
    expect(screen.queryByRole("button", { name: "Undo Repair" })).toBeNull();
  });

  it("names a single fix, says when all is well, and why a scan failed", async () => {
    const page = open((api) => api.get(`${ROOT}/scan`, respond(500, { message: "Scan timed out" })));
    await page.user.click(scan());
    expect(await screen.findByText("Scan failed")).toBeInTheDocument();
    page.api.get(`${ROOT}/scan`, clean);
    await waitFor(() => expect(scan()).toBeEnabled());
    await page.user.click(scan());
    expect(await screen.findByText("All checks passed. No discrepancies detected.")).toBeInTheDocument();
    page.api.get(`${ROOT}/scan`, { ...clean, ledgerDrifts: found.ledgerDrifts, totalDiscrepancies: 1 });
    page.api.post(`${ROOT}/apply`, {
      ...applied,
      ledgerFixed: 2,
      voucherEntriesFixed: 1,
      orphansFixed: 1,
      depositsFixed: 0,
    });
    await page.user.click(scan());
    await page.user.click(await screen.findByRole("button", { name: "Apply 1 Fix" }));
    expect(await screen.findByText(/re-posted/)).toHaveTextContent(
      "2 ledger rows · 1 voucher re-posted · 1 orphaned transfer"
    );
  });
});
