/**
 * The order-wide dispatch dashboard, exercised with its real state: activity
 * history loads 25 events per page and "Load older events" asks for the next
 * page with the server's cursor; financial tabs and the order overview request
 * exist only for supervisors (others see the physical trips alone).
 */
import React from "react";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({ formatDisplayDateTime: (value: unknown) => String(value) }),
}));
vi.mock("@/pages/factory/loading-dispatch/FactoryDispatchOrderDashboard", () => ({
  default: () => <section data-testid="financial-dashboard" />,
}));

import { useFactoryDispatchOrderDashboardState } from "@/pages/factory/loading-dispatch/useFactoryDispatchOrderDashboardState";
import type { DispatchList } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchTripEditor";
import FactoryLoadingDispatchOverview from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchOverview";

const BASE = "/api/factory/customer-orders/7/loading-dispatches";
const urls: string[] = [];
const reply = (body: unknown) =>
  ({
    ok: true,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => body,
  }) as Response;

function stubFetch() {
  urls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("/history?")) {
        const older = url.includes("cursor=c-1");
        return reply({
          entries: [
            {
              source: older ? "CLOSURE" : "PHYSICAL",
              id: older ? "2" : "1",
              eventType: "E",
              createdAt: "x",
              details: {},
            },
          ],
          hasMore: !older,
          nextCursor: older ? null : "c-1",
          sourceFilter: "ALL",
          pageSize: 25,
          financialSchemaInstalled: true,
        });
      }
      return reply({ trips: [], charges: [], notices: [], schemaReady: true, summary: {}, order: { id: 7 } });
    })
  );
}

const wrapper =
  (client: QueryClient) =>
  ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("dispatch order dashboard", () => {
  it("pages activity history with the server's cursor", async () => {
    stubFetch();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () =>
        useFactoryDispatchOrderDashboardState({
          orderId: 7,
          companyId: 1,
          onOpenTrip: vi.fn(),
          onCompareAll: vi.fn(),
          onPhysicalReport: vi.fn(),
        }),
      { wrapper: wrapper(client) }
    );
    act(() => result.current.setSection("HISTORY"));
    await waitFor(() => expect(result.current.historyRows).toHaveLength(1));
    expect(urls.filter((u) => u.includes("/history?"))).toEqual([`${BASE}/order-overview/history?source=ALL&limit=25`]);
    expect(result.current.history.hasNextPage).toBe(true);

    await act(async () => {
      await result.current.history.fetchNextPage();
    });
    await waitFor(() => expect(result.current.historyRows.map((row) => row.id)).toEqual(["1", "2"]));
    expect(urls.filter((u) => u.includes("/history?")).at(-1)).toBe(
      `${BASE}/order-overview/history?source=ALL&limit=25&cursor=c-1`
    );
    expect(result.current.history.hasNextPage).toBe(false);
  });

  it("shows financial tabs and loads the order overview only for supervisors", async () => {
    type OverviewState = React.ComponentProps<typeof FactoryLoadingDispatchOverview>["state"];
    // What the overview reads; of the trips query, only the container number.
    type OverviewDouble = Partial<Omit<OverviewState, "tripsQuery">> & {
      tripsQuery: { data?: Pick<DispatchList, "containerNumber"> };
    };
    const state = (canViewFinancialDashboard: boolean): OverviewState => {
      const double: OverviewDouble = {
        canCreate: true,
        canViewFinancialDashboard,
        companyId: 1,
        completion: 0,
        filter: "all",
        formatDisplayDateTime: String,
        loadedQty: 1,
        loadedWeight: 10,
        navigate: vi.fn(),
        openTrips: 0,
        orderId: 7,
        remainingQty: 1,
        setCreateOpen: vi.fn(),
        setFilter: vi.fn(),
        trips: [],
        tripsQuery: { data: { containerNumber: "C-1" } },
        verifiedQty: 0,
        verifiedWeight: 0,
        visibleTrips: [],
      };
      return double as OverviewState;
    };

    stubFetch();
    render(<FactoryLoadingDispatchOverview state={state(false)} />, { wrapper: wrapper(new QueryClient()) });
    expect(screen.queryByTestId("dispatch-simple-tab-charges")).not.toBeInTheDocument();
    expect(screen.queryByTestId("financial-dashboard")).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(urls.some((u) => u.endsWith("/order-overview"))).toBe(false);
    cleanup();

    stubFetch();
    render(<FactoryLoadingDispatchOverview state={state(true)} />, { wrapper: wrapper(new QueryClient()) });
    expect(screen.getByTestId("dispatch-simple-tab-charges")).toBeInTheDocument();
    act(() => screen.getByTestId("dispatch-simple-tab-charges").click());
    await waitFor(() => expect(urls).toContain(`${BASE}/order-overview`));
  });
});
