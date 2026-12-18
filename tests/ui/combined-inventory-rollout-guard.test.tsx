import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";

const harness = { selectedCompany: { id: 7, role: "Admin" } };
let client: QueryClient;
function queries() {
  return client
    .getQueryCache()
    .getAll()
    .map((q) => ({ queryKey: q.queryKey, enabled: q.isActive() }));
}
beforeEach(() => {
  vi.resetModules();
});
async function prepareInventory() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, queryFn: async () => [] } } });
  onlineManager.setOnline(false);
  const CompanyContext = await import("@/contexts/CompanyContext");
  vi.spyOn(CompanyContext, "useCompany").mockImplementation(
    vi.fn().mockImplementation(() => ({
      selectedCompany: harness.selectedCompany,
      isLoading: false,
      isSyncingCompany: false,
      isCheckingCompanySession: false,
      error: null,
    }))
  );
  const use_toast = await import("@/hooks/use-toast");
  vi.spyOn(use_toast, "useToast").mockImplementation(vi.fn().mockImplementation(() => ({ toast: vi.fn() })));
  const CurrencyContext = await import("@/contexts/CurrencyContext");
  vi.spyOn(CurrencyContext, "useCurrencyContext").mockImplementation(
    vi.fn().mockImplementation(() => ({ formatAmount: String }))
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  client.clear();
  onlineManager.setOnline(true);
  harness.selectedCompany = { id: 7, role: "Admin" };
});

it("keeps ordinary inventory enabled without requesting an offline snapshot when page reads are off", async () => {
  vi.stubEnv("VITE_OFFLINE_PAGE_READS_ENABLED", "0");
  await prepareInventory();
  const { useCombinedInventoryData } = await import("@/pages/stockotw/useCombinedInventoryData");
  renderHook(() => useCombinedInventoryData(), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });

  const activeQueries = queries();
  expect(
    activeQueries.find((options) => options.queryKey?.[0] === "/api/offline-reports/combined-inventory")?.enabled
  ).toBe(false);
  expect(
    activeQueries.find(
      (options) => options.queryKey?.[0] === "/api/inventory" && options.queryKey?.[3] === "combined-preview"
    )?.enabled
  ).toBe(true);
});

it("enables the authorized company-scoped snapshot query when page reads are on", async () => {
  vi.stubEnv("VITE_OFFLINE_PAGE_READS_ENABLED", "1");
  await prepareInventory();
  const { useCombinedInventoryData } = await import("@/pages/stockotw/useCombinedInventoryData");
  const view = renderHook(() => useCombinedInventoryData(), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });

  expect(
    queries().find((options) => options.queryKey?.[0] === "/api/offline-reports/combined-inventory")
  ).toMatchObject({ enabled: true, queryKey: ["/api/offline-reports/combined-inventory", 7] });

  harness.selectedCompany = { id: 8, role: "Admin" };
  view.rerender();
  expect(
    queries()
      .map((options) => options.queryKey)
      .filter((key) => key?.[0] === "/api/offline-reports/combined-inventory")
  ).toContainEqual(["/api/offline-reports/combined-inventory", 8]);
});

afterEach(() => {
  vi.restoreAllMocks();
});
