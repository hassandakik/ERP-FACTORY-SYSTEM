import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AccountTransactionRows } from "./AccountTransactionRows";
import type { AccountStatementRow } from "./AccountTransactionRows";
import {
  AccountStatementOpeningBalanceKpi,
  OpeningBalanceAmount,
  openingBalanceLabel,
} from "./AccountStatementOpeningBalance";
import { STATEMENT_FRAME_CLASS } from "./statementFrame";

afterEach(cleanup);

function renderStatement(openingBalance: number, hideBalances = false) {
  const transaction = {
    voucherId: 1,
    entryId: 1,
    voucherNumber: "JV-1",
    voucherType: "Journal",
    voucherDate: "2026-01-02",
    voucherDescription: "First payment",
    totalDebit: 100,
    totalCredit: 0,
    runningBalance: openingBalance + 100,
  } as AccountStatementRow;
  render(
    <AccountTransactionRows
      vouchersWithBalance={[transaction]}
      selectedVoucherIds={new Set()}
      toggleSelectAll={vi.fn()}
      toggleVoucherSelection={vi.fn()}
      handleOpenVoucher={vi.fn()}
      formatAmount={(amount) => `$${amount.toFixed(2)}`}
      hideBalances={hideBalances}
      appMode="erp"
      openingBalance={openingBalance}
      closingBalance={openingBalance + 100}
      formatDisplayDate={(date) => String(date)}
    />
  );
}

describe("account statement opening balance", () => {
  it("renders the opening balance before the first transaction, with its Dr/Cr side", () => {
    renderStatement(-250);
    const opening = screen.getByTestId("row-opening-balance");
    const body = opening.closest("tbody");
    expect(body?.firstElementChild).toBe(opening);
    expect(opening).toHaveTextContent("Opening Balance");
    expect(opening).toHaveTextContent("$250.00");
    expect(opening).toHaveTextContent("Cr");
    expect(screen.getByTestId("row-voucher-1")).toHaveTextContent("First payment");
  });

  it("does not reveal account balances when balances are hidden", () => {
    renderStatement(250, true);
    expect(screen.queryByTestId("row-opening-balance")).toBeNull();
  });

  it("keeps the opening row visible on screen and on paper, in black on white", () => {
    renderStatement(250);
    const opening = screen.getByTestId("row-opening-balance");
    for (const element of [opening, opening.closest("tbody")]) {
      expect(element?.className).not.toMatch(/(^|[\s:])(hidden|invisible|sr-only)(\s|$)/);
    }
    expect(screen.getByTestId("account-statement-scroll-region")).toHaveClass("print:block!");
    expect(STATEMENT_FRAME_CLASS).not.toMatch(/hidden|invisible/);
    expect(STATEMENT_FRAME_CLASS).toContain("print:bg-white");
    expect(STATEMENT_FRAME_CLASS).toContain("print:**:text-black!");
  });

  it("includes the brought-forward balance in both desktop and phone KPI summaries", () => {
    const formatAmount = (amount: number) => `$${amount.toFixed(2)}`;
    render(
      <AccountStatementOpeningBalanceKpi
        showNativeBalance={false}
        openingBalance={-250}
        side="Cr"
        formatAmount={formatAmount}
      />
    );
    const kpi = screen.getByTestId("account-statement-kpi-opening-balance");
    expect(kpi).toHaveTextContent("Opening Balance");
    expect(kpi).toHaveTextContent("$250.00");
    expect(kpi).toHaveTextContent("Cr");
    cleanup();

    render(
      <AccountStatementOpeningBalanceKpi showNativeBalance openingBalance={90} side="Dr" formatAmount={formatAmount} />
    );
    expect(screen.getByTestId("account-statement-kpi-opening-balance")).toHaveTextContent("Historical USD opening");
    cleanup();

    // The phone summary grid uses the same label and amount.
    expect(openingBalanceLabel(false)).toBe("Opening Balance");
    expect(openingBalanceLabel(true)).toBe("Historical USD opening");
    render(<OpeningBalanceAmount openingBalance={-12.5} side="Cr" formatAmount={formatAmount} />);
    expect(document.body).toHaveTextContent("$12.50Cr");
  });
});
