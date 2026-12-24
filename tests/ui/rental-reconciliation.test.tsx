/** The rent reconciliation: three ledger balances against the recorded payment history, never a made-up zero. */
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRentalReconciliation, type ReconciliationPayment } from "@/hooks/rental/useRentalReconciliation";

const HP = 13;
const accounts = [
  { id: 969, code: "RW", name: "RENT CASH (ALREADY TAKEN)" },
  { id: 861, code: "GD", name: "Guarantees for Renters" },
  { id: 4134, code: "AK", name: "ALI KOLWEZI RENT CASH" },
  { id: 50, code: "prop-rent-cash", name: "Cashbox" },
];
const statements: Record<number, Array<{ debitAmount?: string; creditAmount?: string }>> = {
  969: [{ debitAmount: "700" }],
  861: [{ creditAmount: "200" }],
  4134: [{ debitAmount: "350.50" }, { creditAmount: "50.50" }],
  50: [{ debitAmount: "100" }],
};
const payment = (id: number, over: Partial<ReconciliationPayment> = {}): ReconciliationPayment => ({
  id,
  paymentDate: "2026-11-01",
  amount: "900",
  voucherId: id,
  cashAccountId: 4134,
  postingStatus: "POSTED",
  currency: "USD",
  ...over,
});
// 900 rent + a 200 guarantee, which the ledger holds twice: as cash and as a deposit owed. So the accounts show 1,300.
const history = [payment(1), payment(2, { amount: "200", receiptKind: "GUARANTEE_DEPOSIT" })];

function reconcile(payments = history, options: { fail?: string; list?: typeof accounts; companyId?: number } = {}) {
  const asked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      asked.push(url);
      if (options.fail && url.includes(options.fail)) return new Response("{}", { status: 500 });
      const id = Number(url.match(/ledger\/(\d+)/)?.[1]);
      return Response.json(id ? { transactions: statements[id] } : (options.list ?? accounts));
    })
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => useRentalReconciliation({ payments, companyId: options.companyId ?? HP, isLoading: false }),
    { wrapper }
  );
  return { result, asked };
}

afterEach(() => vi.unstubAllGlobals());

describe("rent reconciliation", () => {
  it("agrees when the ledger balances equal the history", async () => {
    const { result, asked } = reconcile();
    await waitFor(() => expect(result.current.verified).toBe(true));
    expect(result.current).toMatchObject({
      accountSum: 130_000,
      rentAndCashBalance: 110_000,
      depositBalance: 20_000,
      guaranteeCashOverlap: 20_000,
      recorded: 110_000,
      reconciled: 130_000,
      difference: 0,
      aliCashLedgerId: 4134,
      cashboxLedgerId: 50,
    });
    expect(asked.some((url) => /ledger\/969\/transactions\?endDate=\d{4}-/.test(url))).toBe(true);
  });

  it("shows the difference, and does not verify it", async () => {
    const { result } = reconcile([...history, payment(3, { amount: "25" })]);
    await waitFor(() => expect(result.current.difference).toBe(-2_500));
    expect(result.current.verified).toBe(false);
  });

  it("has no balance when a statement cannot load", async () => {
    const { result } = reconcile(history, { fail: "ledger/861" });
    await waitFor(() => expect(result.current.rentAndCashBalance).not.toBeNull());
    await waitFor(() => expect(result.current.loading).toBe(true));
    expect(result.current).toMatchObject({ depositBalance: null, accountSum: null, difference: null, verified: false });
  });

  it("does not guess between two cashboxes, other currencies or other companies", async () => {
    const twice = reconcile(history, { list: [...accounts, { ...accounts[3], id: 51 }] });
    await waitFor(() => expect(twice.result.current.depositBalance).toBe(20_000));
    expect(twice.result.current).toMatchObject({ accountSum: null, verified: false });

    const euros = reconcile([payment(1, { currency: "EUR" })]);
    await waitFor(() => expect(euros.result.current.accountSum).not.toBeNull());
    expect(euros.result.current.verified).toBe(false);

    const other = reconcile(history, { companyId: 5 });
    await waitFor(() => expect(other.asked).toHaveLength(1));
    expect(other.result.current).toMatchObject({ accountSum: null, verified: false });
  });

  it("counts no cashbox as nothing held there", async () => {
    const { result } = reconcile(history, { list: accounts.slice(0, 3) });
    await waitFor(() => expect(result.current.rentAndCashBalance).toBe(100_000));
    expect(result.current.cashboxLedgerId).toBeNull();
  });
});
