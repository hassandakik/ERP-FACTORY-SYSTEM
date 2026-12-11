import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { NetProfitData } from "@/pages/netprofitdetails/NetProfitDetailsTypes";
import { ErpCustomNetPositionView } from "@/pages/netprofitdetails/ErpCustomNetPositionView";

const data: NetProfitData = {
  totalIncome: 0,
  totalExpenses: 0,
  netProfit: 0,
  incomeTotal: 0,
  expensesTotal: 0,
  income: { total: 0, breakdown: [], accounts: [] },
  expenses: { total: 0, breakdown: [], accounts: [] },
  forUs: {
    total: 150,
    breakdown: [],
    accounts: [
      { id: 1, code: "BANK", name: "Bank", category: "Banks", value: 100 },
      { code: "STOCK", name: "Stock", category: "Inventory", value: 60 },
      { id: 2, code: "PREPAID", name: "Prepaid", category: "Rent", value: -10 },
    ],
  },
  onUs: {
    total: 40,
    breakdown: [],
    accounts: [{ id: 3, code: "DUTY", name: "Duty", category: "Agents", value: 40 }],
  },
  forUsTotal: 150,
  onUsTotal: 40,
  netPosition: 110,
  netPositionLabel: "Net Position",
};

const formatAmount = (value: number) => value.toFixed(2);
const total = () => screen.getByTestId("custom-net-position-total").textContent;
const toggle = (name: string) => screen.getByRole("button", { name: `Include ${name} in custom net position` });
const view = (companyId: number, report: NetProfitData = data) => (
  <ErpCustomNetPositionView key={companyId} companyId={companyId} data={report} formatAmount={formatAmount} />
);

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("ERP custom net position", () => {
  it("shows both bulk controls and hides and restores all included sides without changing the source report", () => {
    const report: NetProfitData = {
      ...data,
      netPosition: 85,
      equity: {
        total: -25,
        includedInNetPosition: true,
        accounts: [{ id: 9, code: "EQUITY", name: "Partner", category: "Capital", value: -25 }],
      },
    };
    const before = structuredClone(report);
    const rendered = render(view(1, report));
    const show = () => screen.getByRole("button", { name: "Show All" });
    const hide = () => screen.getByRole("button", { name: "Hide All" });
    expect(show()).toBeDisabled();
    expect(hide()).toBeEnabled();
    fireEvent.click(hide());
    expect(total()).toBe("0.00");
    for (const side of ["assets", "liabilities", "equity"]) {
      expect(screen.getByTestId(`custom-net-position-${side}-total`).textContent).toBe("0.00");
    }
    for (const account of ["Bank", "Stock", "Prepaid", "Duty", "Partner"]) {
      expect(toggle(account)).toHaveAttribute("aria-pressed", "false");
    }
    expect(hide()).toBeDisabled();
    rendered.rerender(view(2, report));
    expect(total()).toBe("85.00");
    rendered.rerender(view(1, report));
    expect(total()).toBe("0.00");
    fireEvent.click(toggle("Stock"));
    expect(total()).toBe("60.00");
    expect(hide()).toBeEnabled();
    fireEvent.click(show());
    expect(total()).toBe("85.00");
    expect(show()).toBeDisabled();
    expect(report).toEqual(before);
  });

  it("subtracts excluded assets and adds excluded liabilities, including signed balances", () => {
    render(view(1));
    expect(total()).toBe("110.00");
    fireEvent.click(toggle("Bank"));
    expect(total()).toBe("10.00");
    expect(toggle("Bank").getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle("Duty"));
    expect(total()).toBe("50.00");
    fireEvent.click(toggle("Prepaid"));
    expect(total()).toBe("60.00");
    expect(screen.getByTestId("custom-net-position-assets-total").textContent).toBe("60.00");
    expect(screen.getByTestId("custom-net-position-liabilities-total").textContent).toBe("0.00");
    fireEvent.click(toggle("Stock"));
    expect(total()).toBe("0.00");
    fireEvent.click(screen.getByRole("button", { name: "Show All" }));
    expect(total()).toBe("110.00");
    expect(data.netPosition).toBe(110);
    expect(data.forUs.accounts).toHaveLength(3);
  });

  it("remembers choices separately per company and recalculates with updated report amounts", () => {
    const rendered = render(view(1));
    fireEvent.click(toggle("Bank"));
    expect(total()).toBe("10.00");
    rendered.rerender(view(2));
    expect(total()).toBe("110.00");
    fireEvent.click(toggle("Duty"));
    expect(total()).toBe("150.00");
    rendered.rerender(view(1));
    expect(total()).toBe("10.00");
    const updated = {
      ...data,
      forUsTotal: 170,
      netPosition: 130,
      forUs: {
        ...data.forUs,
        total: 170,
        accounts: data.forUs.accounts.map((account) =>
          account.code === "STOCK" ? { ...account, value: 80 } : account
        ),
      },
    };
    rendered.rerender(view(1, updated));
    expect(total()).toBe("30.00");
    cleanup();
    render(view(2));
    expect(total()).toBe("150.00");
  });

  it("keeps duplicate account names independent and preserves signed partner equity when included", () => {
    const report: NetProfitData = {
      ...data,
      netPosition: 95,
      forUs: {
        ...data.forUs,
        accounts: [
          { id: 1, code: "BANK", name: "Bank", category: "Banks", value: 100 },
          { id: 5, code: "BANK2", name: "Bank", category: "Banks", value: 50 },
        ],
      },
      equity: {
        total: -15,
        includedInNetPosition: true,
        accounts: [{ id: 9, code: "EQUITY", name: "Partner", category: "Capital", value: -15 }],
      },
    };
    render(view(1, report));
    expect(total()).toBe("95.00");
    const bankButtons = within(screen.getByRole("region", { name: "What We Have" })).getAllByRole("button", {
      name: "Include Bank in custom net position",
    });
    fireEvent.click(bankButtons[1]);
    expect(total()).toBe("45.00");
    expect(bankButtons[0].getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle("Partner"));
    expect(total()).toBe("60.00");
  });

  it("warns rather than silently implying an unreconciled account list matches the official total", () => {
    render(view(1, { ...data, netPosition: 115 }));
    expect(total()).toBe("110.00");
    expect(screen.getByRole("status").textContent).toContain("do not fully reconcile");
  });
});
