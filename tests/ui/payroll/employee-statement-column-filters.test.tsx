/**
 * Payroll employee statement: the dialog reads every page of the employee's
 * complete-history snapshot, then Date, Type and Particulars rules narrow the
 * lines on screen. The opening balance, the Debit/Credit totals and the
 * current balance keep the whole statement, Debit and Credit are never
 * facets, and nothing is written. When the server refuses the complete read
 * the dialog shows the previous read with no column rules.
 */
import React from "react";
import { defined } from "@shared/defined";
import { screen, within } from "@testing-library/react";
import { renderPage, type RenderedPage } from "../pageHarness";
import { respond, type FakeApi } from "../fakeApi";
import { EmployeeStatementDialog } from "@/pages/payroll/EmployeeStatementDialog";
import { useEmployeeStatement } from "@/pages/payroll/useEmployeeStatement";
import type { StatementEmployee } from "@/pages/payroll/payrollContracts";

const PATH = "/api/accounts/employee/:id/transactions";

const employee: StatementEmployee = {
  id: 7,
  companyId: 1,
  code: "E-7",
  firstName: "Amina",
  lastName: "Okello",
  email: null,
  phone: null,
  joinDate: "2026-01-01",
  department: null,
  employeeType: "Employee",
  monthlySalary: "0",
  monthlySalaryZmw: null,
  openingBalance: "0",
  currentBalance: "60",
  totalDeposits: "0",
  totalWithdrawals: "0",
  active: true,
  salesBonusPct: null,
  salesBonusPctSourceCompanyId: null,
  salesBonusPctLocationId: null,
  balesBonusRate: null,
  deletedAt: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  calculatedBalance: "60",
};

const line = (entryId: number, type: string, date: string, debit: string, credit: string, text: string) => ({
  entryId,
  voucherId: 900 + entryId,
  debitAmount: debit,
  creditAmount: credit,
  narration: "",
  voucherType: type,
  voucherDate: date,
  voucherDescription: text,
});

const LINES = [
  line(1, "Salary", "2026-12-01", "0", "100", "December salary"),
  line(2, "Payment", "2026-12-02", "30", "0", "Cash advance"),
  line(3, "Payment", "2026-12-03", "10", "0", "Transport"),
];

function serveCompleteStatement(api: FakeApi) {
  api.get(PATH, ({ query }) => {
    expect(query.get("history")).toBe("complete");
    expect(query.get("historyCompanyId")).toBe("1");
    const offset = Number(query.get("historyOffset"));
    const items = (offset === 0 ? LINES.slice(0, 2) : LINES.slice(2)).map((row) => ({
      kind: "posted",
      row,
      memoIndex: null,
    }));
    if (offset > 0) expect(query.get("historyToken")).toBe("employee-chain");
    return {
      companyId: 1,
      snapshotToken: "employee-chain",
      offset,
      total: 3,
      items,
      nextOffset: offset === 0 ? 2 : null,
      metadata: offset === 0 ? { opening: { balance: 0 }, postedCount: 3, memoCount: 0 } : null,
    };
  });
}

function Statement() {
  const statement = useEmployeeStatement(1);
  return (
    <>
      <button type="button" onClick={() => statement.openStatement(employee)}>
        Open statement
      </button>
      <EmployeeStatementDialog {...statement.dialogProps} />
    </>
  );
}

async function openAndExpand(page: RenderedPage) {
  await page.user.click(screen.getByRole("button", { name: "Open statement" }));
  await page.user.click(await screen.findByTestId("button-toggle-statement"));
}

const money = (value: number) => new RegExp(`\\$\\s?${value}(\\.00)?(?!\\d)`);

describe("Payroll employee statement column filters", () => {
  it("reads the whole two-page statement and narrows the lines by Type with unchanged totals", async () => {
    const page = renderPage(<Statement />, { api: serveCompleteStatement });
    await openAndExpand(page);
    expect(await screen.findByTestId("employee-statement-line-3")).toBeInTheDocument();
    expect(screen.getByText("3 transactions")).toBeInTheDocument();
    expect(screen.queryByTestId("employee-statement-desktop-debit")).toBeNull();
    expect(screen.queryByTestId("employee-statement-desktop-credit")).toBeNull();

    await page.user.click(screen.getByTestId("employee-statement-desktop-type"));
    const picker = await screen.findByRole("dialog", { name: "Type column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Salary" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    expect(screen.getByTestId("employee-statement-line-1")).toBeInTheDocument();
    expect(screen.queryByTestId("employee-statement-line-2")).toBeNull();
    expect(screen.queryByTestId("employee-statement-line-3")).toBeNull();
    expect(screen.getByTestId("employee-statement-filtered")).toHaveTextContent(/1.*3/);
    const total = defined(screen.getByText("Total").closest("tr"), "total row");
    expect(within(total).getByText(money(40))).toBeInTheDocument();
    expect(within(total).getByText(money(100))).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("shows the previous read without column rules when the complete read is refused", async () => {
    const page = renderPage(<Statement />, {
      api: (api) =>
        api.get(PATH, ({ query }) =>
          query.get("history") === "complete"
            ? respond(403, { message: "Account statement amounts are restricted." })
            : { transactions: LINES }
        ),
    });
    await openAndExpand(page);
    expect(await screen.findByTestId("employee-statement-line-2")).toBeInTheDocument();
    expect(screen.queryByTestId("employee-statement-filters")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
