/**
 * Dispatch Comparison removes unshipped bales through the one atomic,
 * fingerprint-checked reconciliation endpoint (never per-bale deletes), and
 * only once a supervisor has selected bales, confirmed and given a reason of
 * at least ten characters.
 */
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(async () => ({ json: async () => ({ removed: 1, remainingUnshipped: 0 }) })),
}));
vi.mock("wouter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wouter")>()),
  useParams: () => ({ orderId: "7" }),
  useLocation: () => ["/factory/sales/loading/dispatch/7/compare", vi.fn()],
}));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { useFactoryLoadingDispatchCompareState } from "@/pages/factory/loading-dispatch-compare/useFactoryLoadingDispatchCompareState";

const BASE = "/api/factory/customer-orders/7/loading-dispatches";

function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, queryFn: () => new Promise(() => undefined) } },
  });
  client.setQueryData(["/api/auth/me"], { currentCompanyId: 1, role: "Admin" });
  client.setQueryData([`${BASE}/comparison`, 1], {
    loadingStatus: "LOADING",
    trips: [{ id: "21", status: "CLOSED" }],
    articles: [],
    summary: {},
    missingBales: [{ orderBaleId: 31, baleReference: "B-31", weightKg: 20 }],
  });
  client.setQueryData([`${BASE}/order-reconciliation`, 1], {
    fingerprint: "f".repeat(64),
    approval: null,
    summary: { unshippedBales: 1, duplicateScans: 0, unexpectedScans: 0 },
  });
  return renderHook(() => useFactoryLoadingDispatchCompareState(), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

afterEach(() => vi.clearAllMocks());

describe("Dispatch Comparison unshipped removal", () => {
  it("removes the selected bales in one fingerprinted request only after confirmation and a reason", async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.canReconcile).toBe(true));
    act(() => result.current.selectAllMissing());
    act(() => result.current.setRemovalReason("Left on the yard"));
    await act(async () => {
      await result.current.removeSelected();
    });
    // Not confirmed yet.
    expect(mocks.apiRequest).not.toHaveBeenCalled();

    act(() => result.current.setRemoveConfirmed(true));
    act(() => result.current.setRemovalReason("short"));
    await act(async () => {
      await result.current.removeSelected();
    });
    expect(mocks.apiRequest).not.toHaveBeenCalled();

    act(() => result.current.setRemovalReason("  Left on the yard after loading  "));
    await act(async () => {
      await result.current.removeSelected();
    });
    expect(mocks.apiRequest.mock.calls).toEqual([
      [
        "POST",
        `${BASE}/order-reconciliation/remove-unshipped`,
        {
          confirm: true,
          orderBaleIds: [31],
          expectedFingerprint: "f".repeat(64),
          reason: "Left on the yard after loading",
        },
      ],
    ]);
  });
});
