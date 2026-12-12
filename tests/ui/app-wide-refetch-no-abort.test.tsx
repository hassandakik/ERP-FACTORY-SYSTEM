/**
 * App-wide refetches that fire after a sync completes or the language changes
 * let requests already in flight finish instead of aborting and restarting
 * them (React Query's default cancelRefetch). The WebSocket invalidation path
 * is covered in tests/ui/ws-invalidation-traffic.test.tsx and the React Query
 * behaviour itself in tests/ui/invalidation-does-not-abort.test.ts.
 */
import React from "react";
import { act, cleanup, render, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

// The full provider (with the sync-completion refetch) mounts only with offline mode on.
vi.mock("@/lib/featureFlags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/featureFlags")>()),
  OFFLINE_MODE_ENABLED: true,
  SHOW_BROWSER_OFFLINE_CONTROLS: true,
}));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  upsertGlobalSyncState: vi.fn(async () => undefined),
}));

import { queryClient } from "@/lib/queryClient";
import { ConnectivityProvider } from "@/contexts/ConnectivityContext";
import { ApplicationLanguageProvider, useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";

function inFlight() {
  let signal: AbortSignal | undefined;
  void queryClient
    .fetchQuery({
      queryKey: ["/api/vouchers", "in-flight"],
      queryFn: ({ signal: querySignal }) => {
        signal = querySignal;
        return new Promise(() => undefined);
      },
    })
    .catch(() => undefined);
  return () => signal?.aborted === true;
}

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("app-wide refetches", () => {
  it("refetches after a completed sync without aborting requests in flight", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 }))
    );
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    render(
      <QueryClientProvider client={queryClient}>
        <ConnectivityProvider>
          <div />
        </ConnectivityProvider>
      </QueryClientProvider>
    );
    const aborted = inFlight();
    act(() => {
      window.dispatchEvent(new CustomEvent("erp:sync", { detail: { syncing: false, lastSyncedAt: Date.now() } }));
    });
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ refetchType: "active" }, { cancelRefetch: false }), {
      timeout: 4_000,
    });
    expect(aborted()).toBe(false);
  });

  it("refetches in the new language without aborting requests in flight", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 }))
    );
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useApplicationLanguage(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={queryClient}>
          <ApplicationLanguageProvider>{children}</ApplicationLanguageProvider>
        </QueryClientProvider>
      ),
    });
    const aborted = inFlight();
    act(() => result.current.setLanguage("fr"));
    expect(invalidate).toHaveBeenCalledWith({ refetchType: "active" }, { cancelRefetch: false });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(aborted()).toBe(false);
  });
});
