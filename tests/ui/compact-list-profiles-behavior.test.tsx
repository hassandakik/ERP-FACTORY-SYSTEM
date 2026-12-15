/**
 * Bandwidth Phase 2 on the client: the activity history lists compact
 * summaries (one page of 50) and loads a log's full changes only once that log
 * is opened; worker management opts into the full worker records. The server
 * side of both profiles is covered in tests/auth-audit-log-routes-branches-coverage.test.ts
 * and tests/factory-list-pagination-payloads.test.ts.
 */
import { defined } from "@shared/defined";
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  requested: [] as string[],
  apiRequest: vi.fn(async (_method: string, url: string) => {
    h.requested.push(url);
    return {
      ok: true,
      json: async () =>
        url.includes("detailId=") ? { id: 7, changes: { name: { old: "A", new: "B" } } } : { logs: [], total: 0 },
    };
  }),
}));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: 3, role: "Admin" }, isLoading: false }),
}));
vi.mock("@/contexts/AppModeContext", () => ({ useAppMode: () => "erp" }));
vi.mock("@/hooks/use-erp-phone-layout", () => ({ useErpPhoneLayout: () => false }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/useExistingRecordChangeAccess", () => ({
  useExistingRecordChangeAccess: () => ({ allowed: true, canCreate: () => true, canChange: () => true }),
}));
vi.mock("wouter", () => ({ useLocation: () => ["/factory/workers", vi.fn()] }));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: h.apiRequest,
}));

import { useAuditLogFilters } from "@/pages/settings/useAuditLogFilters";
import { useFactoryWorkersRosterState } from "@/pages/factory/factoryworkers/useFactoryWorkersRosterState";

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, queryFn: async () => null } } });
  client.setQueryData(["/api/factory/my-access", 3], { companyId: 3, hasFactoryAccess: true, hiddenCostFields: [] });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const fetchMock = vi.fn(async (url: string) => {
  h.requested.push(String(url));
  return { ok: true, json: async () => [] } as Response;
});

beforeEach(() => {
  h.requested.length = 0;
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("compact list profiles on the client", () => {
  it("lists audit summaries and loads full changes only for the opened log", async () => {
    const { result } = renderHook(() => useAuditLogFilters("all"), { wrapper });
    await waitFor(() => expect(h.requested.some((url) => url.startsWith("/api/audit-log?"))).toBe(true));
    const list = new URL(
      defined(
        h.requested.find((url) => url.startsWith("/api/audit-log?")),
        "...=> url.startsWith('/api/audit-log?'))"
      ),
      "http://x"
    );
    expect(list.searchParams.get("profile")).toBe("summary");
    expect(list.searchParams.get("limit")).toBe("50");
    expect(h.requested.some((url) => url.includes("detailId="))).toBe(false);

    act(() =>
      result.current.setSelectedLog({
        id: 7,
        companyId: 1,
        action: "update",
        tableName: "vouchers",
        createdAt: "2026-11-01T00:00:00Z",
      })
    );
    await waitFor(() => expect(h.requested).toContain("/api/audit-log?detailId=7"));
  });

  it("loads full worker records for worker management", async () => {
    renderHook(() => useFactoryWorkersRosterState(), { wrapper });
    await waitFor(() => expect(h.requested).toContain("/api/factory/workers?profile=full"));
  });
});
