import { cleanup, render } from "@testing-library/react";
import type { ContextType, ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { CurrencyContext, type Currency } from "@/contexts/CurrencyContextValueProvider";
import type { PayrollWorker } from "./WorkerRowActions";
import { WorkersTotalsCard, WorkersTotalsRow } from "./WorkersTotals";

const showIn = (selectedCurrency: Currency, list: ReactNode) => (
  <CurrencyContext.Provider
    value={
      {
        selectedCurrency,
        formatTransactionAmount: (amount: number | string | null | undefined, code: string) => `${code} ${amount}`,
      } as ContextType<typeof CurrencyContext>
    }
  >
    {list}
  </CurrencyContext.Provider>
);

const worker = (id: number, monthlySalary: string, monthlySalaryZmw: string | null) =>
  ({
    id,
    monthlySalary,
    monthlySalaryZmw,
    advanceInfo: { total: 10, count: 1 },
    deductionInfo: { total: 2.5, count: 1 },
  }) as PayrollWorker;

const formatAmount = (amount: number) => `$${amount.toFixed(2)}`;
const bar = () =>
  [...(document.querySelector("[data-table-totals]")?.children ?? [])].map((figure) => figure.textContent);

afterEach(cleanup);

describe("payroll worker totals", () => {
  it("adds salaries, advances and deductions of the listed workers", () => {
    render(
      showIn(
        "USD",
        <WorkersTotalsRow workers={[worker(1, "100", "2700"), worker(2, "50.25", null)]} formatAmount={formatAmount} />
      )
    );
    expect(bar()).toEqual(["", "Total", "$150.25", "$20.00", "$5.00"]);
  });

  it("totals agreed kwacha salaries only when every worker has one", () => {
    const { rerender } = render(
      showIn(
        "ZMW",
        <WorkersTotalsRow workers={[worker(1, "100", "2700"), worker(2, "50", "1300")]} formatAmount={formatAmount} />
      )
    );
    expect(bar()[2]).toBe("ZMW 4000");
    rerender(
      showIn(
        "ZMW",
        <WorkersTotalsRow workers={[worker(1, "100", "2700"), worker(2, "50", null)]} formatAmount={formatAmount} />
      )
    );
    expect(bar()[2]).toBe("$150.00");
  });

  it("closes the phone list with the same figures", () => {
    render(
      showIn(
        "ZMW",
        <WorkersTotalsCard workers={[worker(1, "100", null), worker(2, "50", null)]} formatAmount={formatAmount} />
      )
    );
    expect(document.querySelector("[data-table-totals]")).toHaveTextContent(
      "TotalSalary$150.00Advances$20.00Deductions$5.00"
    );
  });
});
