/**
 * All Daybook links to another company's record go through the shared company
 * switch: the page navigates (or fills the comparison tab) only after that
 * switch resolves, never on refusal, and never posts its own session switch;
 * its saved filters are kept per company. The supplier ledger uses the same
 * helper, whose rules are exercised in tests/ui/company-navigation-authority.test.ts.
 */
import { defined } from "@shared/defined";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const companies = [
    { id: 1, code: "C1", name: "One", companyType: "erp", active: true },
    { id: 2, code: "C2", name: "Two", companyType: "erp", active: true },
  ];
  return {
    companies,
    selected: companies[0],
    select: vi.fn(),
    setLocation: vi.fn(),
    toast: vi.fn(),
    setFilter: undefined as undefined | ((key: string, value: unknown) => void),
  };
});
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectCompany: h.select, selectedCompany: h.selected, companies: h.companies }),
  useOptionalCompany: () => ({ selectCompany: h.select, selectedCompany: h.selected, companies: h.companies }),
}));
vi.mock("@/contexts/CurrencyContext", () => ({
  useCurrencyContext: () => ({ formatCashAmount: String, formatAmount: String, formatHistoricalBaseAmount: String }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock("wouter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wouter")>()),
  useLocation: () => ["/transaction-journal", h.setLocation],
}));
vi.mock("@/pages/transactionjournal/useTransactionJournalEntries", () => ({
  JOURNAL_PAGE_LIMIT: 50,
  useTransactionJournalEntries: (args: { setFilter: (key: string, value: unknown) => void }) => {
    h.setFilter = args.setFilter;
    return { setDrawerOpen: vi.fn(), data: undefined, hiddenRowIds: new Set() };
  },
}));

import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useTransactionJournalModel } from "@/pages/transactionjournal/useTransactionJournalModel";
import { useSuppliersState } from "@/pages/suppliers/useSuppliersState";
import type { SupplierLedgerRow } from "@/pages/suppliers/supplierDisplay";

function deferredSwitch() {
  let resolve!: (accepted: boolean) => void;
  h.select.mockImplementationOnce(() => new Promise<boolean>((done) => (resolve = done)));
  return (accepted: boolean) => resolve(accepted);
}

const fetchMock = vi.fn();

beforeEach(() => {
  h.selected = h.companies[0];
  h.select.mockReset();
  h.setLocation.mockReset();
  h.toast.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe("All Daybook company-owned links", () => {
  it("navigates only after the shared switch accepts, and not on refusal", async () => {
    const { result } = renderHook(() => useTransactionJournalModel());

    const accept = deferredSwitch();
    const opening = act(() => result.current.openInCompany(2, "/vouchers/9"));
    await Promise.resolve();
    expect(h.select).toHaveBeenCalledWith(h.companies[1]);
    expect(h.setLocation).not.toHaveBeenCalled();
    accept(true);
    await opening;
    expect(h.setLocation).toHaveBeenCalledWith("/vouchers/9");

    h.setLocation.mockClear();
    const refuse = deferredSwitch();
    const refused = act(() => result.current.openInCompany(2, "/vouchers/10"));
    refuse(false);
    await refused;
    expect(h.setLocation).not.toHaveBeenCalled();
    expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Could not switch company" }));
    // The page never posts a session switch of its own.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fills the comparison tab only after the switch, and closes it on failure", async () => {
    const replace = vi.fn();
    const close = vi.fn();
    const tab = { opener: {}, location: { replace: (url: string) => replace(url) }, close: () => close() };
    vi.spyOn(window, "open").mockReturnValue(tab as Window);
    const { result } = renderHook(() => useTransactionJournalModel());

    const accept = deferredSwitch();
    act(() => result.current.openComparisonInCompany(2, "/po/3/compare"));
    expect(tab.opener).toBeNull();
    expect(replace).not.toHaveBeenCalled();
    await act(async () => accept(true));
    expect(replace).toHaveBeenCalledWith("/po/3/compare");

    const refuse = deferredSwitch();
    act(() => result.current.openComparisonInCompany(2, "/po/4/compare"));
    await act(async () => refuse(false));
    expect(close).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps saved filters per company", () => {
    const first = renderHook(() => useTransactionJournalModel());
    act(() => defined(h.setFilter, "h.setFilter")("searchInput", "cement"));
    expect(first.result.current.searchInput).toBe("cement");
    first.unmount();

    h.selected = h.companies[1];
    const second = renderHook(() => useTransactionJournalModel());
    expect(second.result.current.searchInput).toBe("");
    second.unmount();

    h.selected = h.companies[0];
    const back = renderHook(() => useTransactionJournalModel());
    expect(back.result.current.searchInput).toBe("cement");
  });
});

describe("supplier ledger company-owned links", () => {
  it("opens another company's voucher only after the shared switch accepts", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, queryFn: () => new Promise(() => undefined) } },
    });
    const { result } = renderHook(() => useSuppliersState(), {
      wrapper: ({ children }) => React.createElement(QueryClientProvider, { client }, children),
    });
    const txn = { companyId: 2, voucherId: 41, voucherType: "Payment" } as SupplierLedgerRow;

    const refuse = deferredSwitch();
    const refused = act(() => result.current.handleTransactionClick(txn));
    refuse(false);
    await refused;
    expect(h.setLocation).not.toHaveBeenCalled();

    const accept = deferredSwitch();
    const opening = act(() => result.current.handleTransactionClick(txn));
    await Promise.resolve();
    expect(h.setLocation).not.toHaveBeenCalled();
    accept(true);
    await opening;
    expect(h.setLocation).toHaveBeenCalledTimes(1);
    expect(String(h.setLocation.mock.calls[0][0])).toMatch(/41/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
