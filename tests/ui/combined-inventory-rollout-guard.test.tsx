import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  selectedCompany: { id: 7, role: "Admin" },
  useQuery: vi.fn((_options: { queryKey: readonly unknown[]; enabled?: boolean }) => ({
    data: undefined,
    isLoading: false,
    isSuccess: false,
    isError: false,
    isFetching: false,
    isPlaceholderData: false,
    refetch: vi.fn(),
  })),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQuery: harness.useQuery,
  useQueries: () => [],
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({
    selectedCompany: harness.selectedCompany,
    isLoading: false,
    isSyncingCompany: false,
    isCheckingCompanySession: false,
    error: null,
  }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/contexts/CurrencyContext", () => ({ useCurrencyContext: () => ({ formatAmount: String }) }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  harness.useQuery.mockClear();
  harness.selectedCompany = { id: 7, role: "Admin" };
});

it("keeps ordinary inventory enabled without requesting an offline snapshot when page reads are off", async () => {
  vi.stubEnv("VITE_OFFLINE_PAGE_READS_ENABLED", "0");
  const { useCombinedInventoryData } = await import("@/pages/stockotw/useCombinedInventoryData");
  renderHook(() => useCombinedInventoryData());

  const queries = harness.useQuery.mock.calls.map(([options]) => options);
  expect(queries.find((options) => options.queryKey?.[0] === "/api/offline-reports/combined-inventory")?.enabled).toBe(
    false
  );
  expect(
    queries.find(
      (options) => options.queryKey?.[0] === "/api/inventory" && options.queryKey?.[3] === "combined-preview"
    )?.enabled
  ).toBe(true);
});

it("enables the authorized company-scoped snapshot query when page reads are on", async () => {
  vi.stubEnv("VITE_OFFLINE_PAGE_READS_ENABLED", "1");
  const { useCombinedInventoryData } = await import("@/pages/stockotw/useCombinedInventoryData");
  const view = renderHook(() => useCombinedInventoryData());

  expect(
    harness.useQuery.mock.calls
      .map(([options]) => options)
      .find((options) => options.queryKey?.[0] === "/api/offline-reports/combined-inventory")
  ).toMatchObject({ enabled: true, queryKey: ["/api/offline-reports/combined-inventory", 7] });

  harness.selectedCompany = { id: 8, role: "Admin" };
  view.rerender();
  expect(
    harness.useQuery.mock.calls
      .map(([options]) => options.queryKey)
      .filter((key) => key?.[0] === "/api/offline-reports/combined-inventory")
  ).toContainEqual(["/api/offline-reports/combined-inventory", 8]);
});
