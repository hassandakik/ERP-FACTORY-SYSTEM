/**
 * Request-churn policy, exercised: an AI task is polled every 2 s only while it
 * runs or waits for approval and only in a visible tab, and the container
 * workbook's data hook issues no requests of its own (carrier tracking
 * progress is never polled from it). The live pages' fallbacks use
 * visibleTabInterval, which tests/ui/group-a-query-policies.test.ts exercises
 * and an ESLint rule (eslint.config.js) keeps in place of fixed intervals.
 */
import { defined } from "@shared/defined";
import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, type QueryObserverOptions } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { useAICommandCenterState } from "@/pages/ai-command-center/useAICommandCenterState";
import { useGITContainersData } from "@/pages/git-containers/useGITContainersData";

let visibility: DocumentVisibilityState = "visible";
const fetchMock = vi.fn(
  async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } })
);

beforeEach(() => {
  visibility = "visible";
  fetchMock.mockClear();
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function wrapperFor(client: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe("request churn", () => {
  it("polls an active AI task every 2 s, only while visible and unfinished", async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, queryFn: () => new Promise(() => undefined) } },
    });
    const { result } = renderHook(() => useAICommandCenterState(), { wrapper: wrapperFor(client) });
    result.current.setActiveTaskId(7);
    const query = await waitFor(() => {
      const found = client.getQueryCache().find({ queryKey: ["/api/ai-agent/tasks", 7] });
      expect(found).toBeDefined();
      return defined(found, "found");
    });
    const interval = () =>
      ((query.options as QueryObserverOptions).refetchInterval as (q: typeof query) => number | false)(query);

    for (const [status, expected] of [
      ["running", 2_000],
      ["waiting_for_approval", 2_000],
      ["completed", false],
      ["failed", false],
    ] as const) {
      client.setQueryData(["/api/ai-agent/tasks", 7], { id: 7, status });
      visibility = "visible";
      expect(interval(), status).toBe(expected);
      visibility = "hidden";
      expect(interval(), `${status} hidden`).toBe(false);
    }
  });

  it("does not poll carrier tracking from the container workbook data hook", async () => {
    const client = new QueryClient();
    renderHook(() => useGITContainersData({ refetch: vi.fn(), toast: vi.fn(), setImportResult: vi.fn() }), {
      wrapper: wrapperFor(client),
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(client.getQueryCache().findAll()).toEqual([]);
  });
});
