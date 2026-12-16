import { defined } from "@shared/defined";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import {
  Details,
  useUnifiedAccountingDashboardState,
} from "@/pages/unified-accounting-dashboard/useUnifiedAccountingDashboardState";
import { useGroupConsolidationAccountingState } from "@/pages/group-consolidation/useGroupConsolidationAccountingState";
import { useUnifiedAccountingRolloutState } from "@/pages/unified-accounting-rollout/useUnifiedAccountingRolloutState";
import { canEnterErpGuardedRoute } from "@shared/erpNavigationPolicy";

vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 1, name: "Fixture" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ companies: [], companyId: 1 }) }))
  );
  window.history.replaceState({}, "", "/accounting/dashboard");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {children}
    </QueryClientProvider>
  );
}

describe("Developer accounting presentation contracts", () => {
  it("restores dashboard tabs from direct links and navigation events", async () => {
    window.history.replaceState({}, "", "/accounting/dashboard?tab=profit");
    const { result } = renderHook(() => useUnifiedAccountingDashboardState(), { wrapper });
    expect(result.current.tab).toBe("profit");
    act(() => {
      window.history.replaceState({}, "", "/accounting/dashboard?tab=stock");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitFor(() => expect(result.current.tab).toBe("stock"));
  });

  it("restores consolidation and rollout tabs", () => {
    window.history.replaceState({}, "", "/accounting/consolidation?tab=trial");
    const consolidation = renderHook(() => useGroupConsolidationAccountingState(), { wrapper });
    expect(consolidation.result.current.tab).toBe("trial");
    consolidation.unmount();
    window.history.replaceState({}, "", "/accounting/rollout?tab=reviews");
    const rollout = renderHook(() => useUnifiedAccountingRolloutState(), { wrapper });
    expect(rollout.result.current.tab).toBe("reviews");
  });

  it("preserves one-sided dashboard report dates and the historical cost basis", async () => {
    const { result } = renderHook(() => useUnifiedAccountingDashboardState(), { wrapper });
    act(() => result.current.setAsOfDate("2026-03-31"));
    await waitFor(() =>
      expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("asOfDate=2026-03-31"))).toBe(true)
    );
    const requests = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    const query = new URL(defined(requests.at(-1), "requests.at(-1)"), "https://fixture.test").searchParams;
    expect(query.get("valuationBasis")).toBe("cost");
    expect(query.has("fromDate")).toBe(false);
    expect(query.get("asOfDate")).toBe("2026-03-31");
  });

  it("keeps signed and large booked amounts in the detail table", () => {
    render(
      <Details
        title="Fixture amounts"
        rows={[
          {
            kind: "gl",
            id: 1,
            code: null,
            accountType: null,
            category: "fixture",
            openingSideAssumed: false,
            currentSourceIsMutable: false,
            name: "Zero",
            amountUsd: "0",
          },
          {
            kind: "gl",
            id: 2,
            code: null,
            accountType: null,
            category: "fixture",
            openingSideAssumed: false,
            currentSourceIsMutable: false,
            name: "Negative",
            amountUsd: "-1250.50",
          },
          {
            kind: "gl",
            id: 3,
            code: null,
            accountType: null,
            category: "fixture",
            openingSideAssumed: false,
            currentSourceIsMutable: false,
            name: "Large",
            amountUsd: "1234567.89",
          },
        ]}
      />
    );
    expect(screen.getByRole("cell", { name: "0.00" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "-1,250.50" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "1,234,567.89" })).toBeInTheDocument();
  });

  it.each(["/accounting/dashboard", "/accounting/consolidation", "/accounting/rollout"])(
    "retains developer-only route access for %s",
    (path) => {
      expect(canEnterErpGuardedRoute(path, "Developer")).toBe(true);
      for (const role of ["Admin", "Owner", "Manager", "View Only", "POS"])
        expect(canEnterErpGuardedRoute(path, role)).toBe(false);
    }
  );
});
