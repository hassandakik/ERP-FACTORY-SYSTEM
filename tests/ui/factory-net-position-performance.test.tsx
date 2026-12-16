import { defined } from "@shared/defined";
import type { PropsWithChildren } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useFactoryNetPositionReport } from "@/pages/factory/factorynetposition/useFactoryNetPositionReport";
import { useFactoryNetPositionDetailsState } from "@/pages/factory/factorynetposition/useFactoryNetPositionDetailsState";
import { useCustomNetPositionData } from "@/pages/factory/factorynetposition/components/useCustomNetPositionData";
import { accountsWithVisibilityKeys } from "@/pages/factory/factorynetposition/accountVisibility";
import * as companyContext from "@/contexts/CompanyContext";
import * as currencyContext from "@/contexts/CurrencyContext";
import * as userPreferences from "@/hooks/use-user-preferences";
import * as accountDisplayOrder from "@/hooks/useAccountDisplayOrder";
import type { FactoryNetPositionData } from "@/pages/factory/factorynetposition/detailsTypes";

const selection = vi.hoisted(() => ({
  companyId: 7 as number | null,
  loading: false,
  mode: "cost" as "cost" | "selling",
}));
// Spies on the real modules (no vi.mock) supply the selected company, the
// saved valuation mode, the currency formatter and the account order.
vi.spyOn(companyContext, "useCompany").mockImplementation(
  () =>
    ({ selectedCompany: selection.companyId === null ? null : { id: selection.companyId } }) as ReturnType<
      typeof companyContext.useCompany
    >
);
vi.spyOn(userPreferences, "useUserPreferences").mockImplementation(() => {
  const preferences: Partial<ReturnType<typeof userPreferences.useUserPreferences>> = {
    prefs: selection.loading ? undefined : { factoryNetPositionValuationMode: selection.mode },
    isLoading: selection.loading,
    isPending: false,
    updatePref: vi.fn(),
  };
  return preferences as ReturnType<typeof userPreferences.useUserPreferences>;
});
vi.spyOn(currencyContext, "useCurrencyContext").mockImplementation(
  () => ({ formatAmount: (amount: number) => String(amount) }) as ReturnType<typeof currencyContext.useCurrencyContext>
);
vi.spyOn(accountDisplayOrder, "useAccountDisplayOrder").mockImplementation(
  () => ({}) as ReturnType<typeof accountDisplayOrder.useAccountDisplayOrder>
);

const endpoint = "/api/factory/net-position";
let client: QueryClient;
function wrapper({ children }: PropsWithChildren) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
beforeEach(() => {
  client = new QueryClient();
  Object.assign(selection, { companyId: 7, loading: false, mode: "cost" });
});
afterEach(() => {
  cleanup();
  client.clear();
  focusManager.setFocused(undefined);
  vi.unstubAllGlobals();
});

it("waits for company and preferences, then reuses the same selling report in both views", async () => {
  selection.companyId = null;
  selection.loading = true;
  const fetcher = vi.fn(async () => Response.json({ netPosition: 25 }));
  vi.stubGlobal("fetch", fetcher);
  const summary = renderHook(() => useFactoryNetPositionReport("", true), { wrapper });
  expect(summary.result.current.isLoading).toBe(true);
  selection.companyId = 7;
  summary.rerender();
  expect(fetcher).not.toHaveBeenCalled();

  Object.assign(selection, { mode: "selling", loading: false });
  summary.rerender();
  await waitFor(() => expect(summary.result.current.data?.netPosition).toBe(25));
  const details = renderHook(useFactoryNetPositionDetailsState, { wrapper });
  expect(details.result.current.data?.netPosition).toBe(25);
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(
    endpoint + "?valuationMode=selling",
    expect.objectContaining({ credentials: "include" })
  );
  act(() => {
    client.setQueryData(
      [endpoint, 7, "company-today", "selling"],
      { netPosition: 25 },
      { updatedAt: Date.now() - 120_000 }
    );
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  await act(async () => {
    await details.result.current.refetch();
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("cancels obsolete date reads and keeps failed historical data separate from the current, company and mode caches", async () => {
  const fetcher = vi.fn((url: string, options: RequestInit) => {
    if (url.includes("asOf=2026-11-01"))
      return new Promise<Response>((_, reject) => {
        options.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), {
          once: true,
        });
      });
    if (url.includes("asOf="))
      return Promise.resolve(
        Response.json({ code: "HISTORICAL_UNAVAILABLE", message: "Snapshot unavailable" }, { status: 422 })
      );
    return Promise.resolve(Response.json({ netPosition: selection.companyId }));
  });
  vi.stubGlobal("fetch", fetcher);
  const page = renderHook(useFactoryNetPositionDetailsState, { wrapper });
  await waitFor(() => expect(page.result.current.data?.netPosition).toBe(7));
  act(() => page.result.current.setAsOf("2026-11-01"));
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  const signal = defined(fetcher.mock.calls[1][1].signal, "fetcher.mock.calls[1][1].signal");
  act(() => page.result.current.setAsOf("2026-11-02"));
  await waitFor(() =>
    expect(page.result.current.error).toMatchObject({ code: "HISTORICAL_UNAVAILABLE", message: "Snapshot unavailable" })
  );
  expect(signal.aborted).toBe(true);
  expect(page.result.current.data).toBeUndefined();
  expect(fetcher).toHaveBeenCalledTimes(3);

  act(() => page.result.current.setAsOf(""));
  await waitFor(() => expect(page.result.current.data?.netPosition).toBe(7));
  expect(fetcher).toHaveBeenCalledTimes(3);
  selection.companyId = 9;
  page.rerender();
  await waitFor(() => expect(page.result.current.data?.netPosition).toBe(9));
  selection.mode = "selling";
  page.rerender();
  expect(fetcher).toHaveBeenCalledTimes(4);
  expect(fetcher.mock.calls.every(([url]) => url.includes("valuationMode=selling"))).toBe(true);
  expect(client.getQueryData([endpoint, 7, "company-today", "cost"])).toBeUndefined();
  expect(client.getQueryData([endpoint, 7, "company-today", "selling"])).toEqual({ netPosition: 7 });
});

it("shares one delayed retry across both views when the report is already running", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ code: "ENDPOINT_BUSY", message: "Report is running" }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ netPosition: 53 }));
  vi.stubGlobal("fetch", fetcher);
  const summary = renderHook(() => useFactoryNetPositionReport("", true), { wrapper });
  const details = renderHook(useFactoryNetPositionDetailsState, { wrapper });
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(details.result.current.data?.netPosition).toBe(53), { timeout: 9000 });
  expect(summary.result.current.data?.netPosition).toBe(53);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("only requests a payroll breakdown that can be displayed and aborts it when its date changes", async () => {
  const fetcher = vi.fn(
    (url: string, options: RequestInit) =>
      new Promise<Response>((_, reject) => {
        options.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), {
          once: true,
        });
      })
  );
  vi.stubGlobal("fetch", fetcher);
  const report = (accounts: { code: string }[]) => ({ companyId: 7, onUs: { accounts } }) as FactoryNetPositionData;
  const page = renderHook(({ snapshot, asOf }) => useCustomNetPositionData(snapshot, asOf), {
    wrapper,
    initialProps: { snapshot: report([]), asOf: "2026-11-01" },
  });
  expect(fetcher).not.toHaveBeenCalled();
  const snapshot = report([{ code: "EMPLOYEE_PAYROLL_PAYABLE" }]);
  page.rerender({ snapshot, asOf: "2026-11-01" });
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  const signal = defined(fetcher.mock.calls[0][1].signal, "fetcher.mock.calls[0][1].signal");
  page.rerender({ snapshot, asOf: "2026-11-02" });
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  expect(signal.aborted).toBe(true);
  expect(fetcher.mock.calls[1][0]).toBe(endpoint + "/payroll-breakdown?asOf=2026-11-02");
});

it("builds saved hide keys with linear name reads, preserving duplicates and side-specific names", () => {
  let reads = 0;
  const rows = Array.from({ length: 500 }, (_, i) => ({
    id: i > 0 ? i : undefined,
    get name() {
      reads++;
      return i < 2 ? "Supplier" : `Account ${i}`;
    },
    code: "SUPPLIER",
  }));
  const keyed = accountsWithVisibilityKeys("forUs", rows);
  expect(keyed.slice(0, 3).map((row) => row.key)).toEqual([
    "forUs:SUPPLIER:Supplier:0",
    "forUs:ledger:1",
    "forUs:Account 2",
  ]);
  expect(reads).toBeLessThanOrEqual(rows.length * 3);
  expect(accountsWithVisibilityKeys("onUs", [rows[0]])[0].key).toBe("onUs:Supplier");
});
