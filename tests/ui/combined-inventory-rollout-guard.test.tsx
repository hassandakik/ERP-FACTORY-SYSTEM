import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ContextType, ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Company } from "@/contexts/CompanyContext";
import { usdContext } from "./testCurrencyProvider";

const OFFLINE_SNAPSHOT = "/api/offline-reports/combined-inventory";
let selectedCompany: Company = {
  id: 7,
  code: "C7",
  name: "Company 7",
  active: true,
  role: "Admin",
  companyType: "erp",
};

beforeEach(() => {
  // Queries that are enabled start a request; none of them needs an answer here.
  vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>(() => undefined));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.restoreAllMocks();
  selectedCompany = { ...selectedCompany, id: 7 };
});

/**
 * Mounts the real hook under the real company and currency contexts and a real
 * query client. The feature flag is read when the module loads, so the hook
 * and both contexts are imported fresh after the environment is stubbed.
 */
async function mountCombinedInventoryData() {
  const [{ useCombinedInventoryData }, { CompanyContext }, { CurrencyContext }] = await Promise.all([
    import("@/pages/stockotw/useCombinedInventoryData"),
    import("@/contexts/CompanyContext"),
    import("@/contexts/CurrencyContextValueProvider"),
  ]);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, queryFn: () => new Promise<never>(() => undefined) } },
  });
  function Providers({ children }: { children: ReactNode }) {
    const company: NonNullable<ContextType<typeof CompanyContext>> = {
      selectedCompany,
      companies: [selectedCompany],
      isLoading: false,
      isCheckingCompanySession: false,
      isSyncingCompany: false,
      error: null,
      selectCompany: async () => true,
    };
    return (
      <QueryClientProvider client={client}>
        <CompanyContext.Provider value={company}>
          <CurrencyContext.Provider value={usdContext}>{children}</CurrencyContext.Provider>
        </CompanyContext.Provider>
      </QueryClientProvider>
    );
  }
  const view = renderHook(() => useCombinedInventoryData(), { wrapper: Providers });
  const queries = () => client.getQueryCache().getAll();
  return { view, queries };
}

it("keeps ordinary inventory enabled without requesting an offline snapshot when page reads are off", async () => {
  vi.stubEnv("VITE_OFFLINE_PAGE_READS_ENABLED", "0");
  const { queries } = await mountCombinedInventoryData();

  expect(
    queries()
      .find((query) => query.queryKey[0] === OFFLINE_SNAPSHOT)
      ?.isActive()
  ).toBe(false);
  expect(
    queries()
      .find((query) => query.queryKey[0] === "/api/inventory" && query.queryKey[3] === "combined-preview")
      ?.isActive()
  ).toBe(true);
});

it("enables the authorized company-scoped snapshot query when page reads are on", async () => {
  vi.stubEnv("VITE_OFFLINE_PAGE_READS_ENABLED", "1");
  const { view, queries } = await mountCombinedInventoryData();

  const snapshot = queries().find((query) => query.queryKey[0] === OFFLINE_SNAPSHOT);
  expect(snapshot?.isActive()).toBe(true);
  expect(snapshot?.queryKey).toEqual([OFFLINE_SNAPSHOT, 7]);

  selectedCompany = { ...selectedCompany, id: 8 };
  view.rerender();
  expect(
    queries()
      .map((query) => query.queryKey)
      .filter((key) => key[0] === OFFLINE_SNAPSHOT)
  ).toContainEqual([OFFLINE_SNAPSHOT, 8]);
});
