/**
 * Overview screens poll every 30 s: dispatch and shipping changes already arrive
 * through live update events, and punch-clock readings are a report. Live scanning
 * keeps its short interval.
 */
import { waitFor } from "@testing-library/react";
import { Route } from "wouter";
import { queryClient } from "@/lib/queryClient";
import { useFactoryLoadingDispatchState } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchStateAndTripRows";
import { useFactoryLoadingDispatchScannerState } from "@/pages/factory/loading-dispatch/useFactoryLoadingDispatchScannerState";
import { useFactoryLoadingDispatchCompareState } from "@/pages/factory/loading-dispatch-compare/useFactoryLoadingDispatchCompareState";
import { useShippingAvailabilityTableState } from "@/pages/factory/factoryshippingcontainers/components/useShippingAvailabilityTableState";
import { useMachineAttendanceReport } from "@/pages/factory/factoryattendance/machine/useMachineAttendance";
import { queryMatchesPendingInvalidation, createPendingInvalidation } from "@/hooks/queryMatchesPendingInvalidation";
import { renderPage } from "./pageHarness";

const ORDER = "/api/factory/customer-orders/15";
const TRIP = `${ORDER}/loading-dispatches/3`;

function interval(url: string) {
  const query = queryClient
    .getQueryCache()
    .getAll()
    .find((entry) => entry.queryKey[0] === url);
  return query && (query.options as { refetchInterval?: unknown }).refetchInterval;
}

function mount(useScreen: () => unknown, route: string, path: string) {
  const Screen = () => {
    useScreen();
    return null;
  };
  return renderPage(
    <Route path={path}>
      <Screen />
    </Route>,
    {
      appMode: "factory",
      route,
      role: "Admin",
      // Only the intervals matter here, so no screen gets an answer to render.
      api: (api) => api.get(/^\/api\/factory\//, () => new Promise(() => undefined)),
    }
  );
}

describe("fallback refresh", () => {
  it.each([
    [
      "loading dispatch",
      useFactoryLoadingDispatchState,
      "/factory/sales/loading/dispatch/15/3",
      "/factory/sales/loading/dispatch/:orderId/:dispatchId",
      [`${ORDER}/loading-dispatches`, ORDER, TRIP],
    ],
    [
      "trip comparison",
      useFactoryLoadingDispatchCompareState,
      "/factory/sales/loading/dispatch/15/compare",
      "/factory/sales/loading/dispatch/:orderId/compare",
      [`${ORDER}/loading-dispatches/comparison`, `${ORDER}/loading-dispatches/order-reconciliation`],
    ],
    [
      "shipping availability",
      useShippingAvailabilityTableState,
      "/factory/containers",
      "/factory/containers",
      ["/api/factory/shipping-availability"],
    ],
  ])("polls %s every 30 s, behind live Factory events", async (_name, useScreen, route, path, urls) => {
    mount(useScreen, route, path);
    const live = { ...createPendingInvalidation(), topics: new Set(["factory" as const]) };
    for (const url of urls) {
      await waitFor(() => expect(interval(url)).toBe(30_000));
      expect(queryMatchesPendingInvalidation({ queryKey: [url] }, live)).toBe(true);
    }
  });

  it("polls the punch-clock report every 30 s", async () => {
    mount(() => useMachineAttendanceReport(1, true, "2026-12-01", "2026-12-23"), "/", "/");
    await waitFor(() => expect(interval("/api/factory/settings/machine-attendance")).toBe(30_000));
  });

  it("keeps trip scanning at 5 s", async () => {
    mount(
      () =>
        useFactoryLoadingDispatchScannerState({
          orderId: 15,
          dispatchId: 3,
          companyId: 1,
          status: "OPEN",
          role: "Admin",
          onChanged: () => undefined,
        }),
      "/",
      "/"
    );
    await waitFor(() => expect(interval(`${TRIP}/scans`)).toBe(5000));
  });
});
