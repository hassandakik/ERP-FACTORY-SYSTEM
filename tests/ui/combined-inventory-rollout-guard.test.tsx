import type { ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { installFakeApi } from "./fakeApi";
import type { Company } from "@/contexts/CompanyContext";

// The hook runs under the app's real QueryClient and company context. The
// rollout flag is read when its module loads, so each case stubs the build
// variable and loads a fresh copy of the hook, its contexts and the client.
async function mountCombinedInventory(company: { id: number; role: string }) {
  installFakeApi();
  const [{ useCombinedInventoryData }, { CompanyContext }, { queryClient }, cacheScope, { TestUsdCurrencyProvider }] =
    await Promise.all([
      import("@/pages/stockotw/useCombinedInventoryData"),
      import("@/contexts/CompanyContext"),
      import("@/lib/queryClient"),
      import("@/lib/companyCacheScope"),
      import("./testCurrencyProvider"),
    ]);
  queryClient.clear();
  cacheScope._testOnly_resetCompanyCacheScope();
  cacheScope.activateCompanyCacheScope(company.id);
  let selectedCompany: Company = {
    id: company.id,
    name: `Company ${company.id}`,
    code: `C${company.id}`,
    active: true,
    companyType: "erp",
    role: company.role,
  };
  function Providers({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <CompanyContext.Provider
          value={{
            selectedCompany,
            companies: [selectedCompany],
            isLoading: false,
            isCheckingCompanySession: false,
            isSyncingCompany: false,
            error: null,
            selectCompany: async () => true,
          }}
        >
          <TestUsdCurrencyProvider>{children}</TestUsdCurrencyProvider>
        </CompanyContext.Provider>
      </QueryClientProvider>
    );
  }
  const view = renderHook(() => useCombinedInventoryData(), { wrapper: Providers });
  const query = (key: readonly unknown[]) => queryClient.getQueryCache().find({ queryKey: key, exact: true });
  return {
    view,
    query,
    /** The query keys the hook has registered for this endpoint. */
    keysFor: (endpoint: string) =>
      queryClient
        .getQueryCache()
        .findAll({ queryKey: [endpoint] })
        .map((entry) => entry.queryKey),
    switchCompany: (id: number) => {
      selectedCompany = { ...selectedCompany, id, name: `Company ${id}`, code: `C${id}` };
      view.rerender();
    },
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("keeps ordinary inventory enabled without requesting an offline snapshot when page reads are off", async () => {
  vi.stubEnv("VITE_OFFLINE_PAGE_READS_ENABLED", "0");
  const { query } = await mountCombinedInventory({ id: 7, role: "Admin" });

  expect(query(["/api/offline-reports/combined-inventory", 7])?.isDisabled()).toBe(true);
  expect(query(["/api/inventory", 7, "Admin", "combined-preview"])?.isDisabled()).toBe(false);
});

it("enables the authorized company-scoped snapshot query when page reads are on", async () => {
  vi.stubEnv("VITE_OFFLINE_PAGE_READS_ENABLED", "1");
  const { query, keysFor, switchCompany } = await mountCombinedInventory({ id: 7, role: "Admin" });

  expect(query(["/api/offline-reports/combined-inventory", 7])?.isDisabled()).toBe(false);

  switchCompany(8);
  expect(keysFor("/api/offline-reports/combined-inventory")).toContainEqual([
    "/api/offline-reports/combined-inventory",
    8,
  ]);
});
