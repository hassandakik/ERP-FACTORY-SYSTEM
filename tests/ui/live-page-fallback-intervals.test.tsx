/**
 * Live pages refresh through realtime invalidation; their polling is only a
 * slow fallback while the tab is visible. Observed on the mounted queries:
 * Daily Scan (today) falls back every 90 s, Ground Scan every 15 s, Active
 * Users every 30 s, none of them below 15 s, and none poll a hidden tab.
 */
import { defined } from "@shared/defined";
import React from "react";
import { cleanup, render, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider, type Query } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { queryClient } from "@/lib/queryClient";
import { useDailyScanState } from "@/pages/factory/bale-stock-entry/useDailyScanState";
import { useGroundScanState } from "@/pages/factory/bale-stock-entry/useGroundScanState";
import { ActiveUsersSection } from "@/pages/settings/ActiveUsersSection";

let visibility: DocumentVisibilityState = "visible";

beforeEach(() => {
  queryClient.clear();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }))
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  queryClient.clear();
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

async function fallback(prefix: string) {
  let query: Query | undefined;
  await waitFor(() => {
    query = queryClient
      .getQueryCache()
      .findAll()
      .find((candidate) => String(candidate.queryKey[0]).startsWith(prefix));
    expect(query).toBeDefined();
  });
  const options = defined(query, "query").options as {
    refetchInterval?: unknown;
    refetchIntervalInBackground?: boolean;
  };
  const interval = () =>
    typeof options.refetchInterval === "function" ? options.refetchInterval(query) : options.refetchInterval;
  visibility = "visible";
  const visible = interval();
  visibility = "hidden";
  const hidden = interval();
  return { visible, hidden, background: options.refetchIntervalInBackground ?? false };
}

describe("live-page fallback polling", () => {
  it("polls Daily Scan every 90 s and Ground Scan every 15 s, only while visible", async () => {
    renderHook(() => useDailyScanState(), { wrapper });
    expect(await fallback("/api/factory/daily-bale-scans")).toEqual({
      visible: 90_000,
      hidden: false,
      background: false,
    });

    renderHook(() => useGroundScanState(), { wrapper });
    const ground = await fallback("/api/factory/ground-scan-items");
    expect(ground).toEqual({ visible: 15_000, hidden: false, background: false });
  });

  it("refreshes Active Users every 30 s while visible", async () => {
    render(<ActiveUsersSection />, { wrapper });
    expect(await fallback("/api/user-presence")).toMatchObject({ visible: 30_000, hidden: false });
  });
});
