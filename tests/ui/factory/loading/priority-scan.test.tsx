/**
 * Priority Scan (Loadings → Priority Scan): a bale reference typed (+Enter) is
 * routed to the highest-priority loading that still needs it and allocated
 * there. The queue, today's scans (grouped or one by one), the confirmed
 * priority colour and every refusal are shown.
 */
import { screen, waitFor, within } from "@testing-library/react";
import FactoryPriorityScan from "@/pages/factory/priority-scan/FactoryPriorityScan";
import type { PendingLoad, PriorityScanConfig } from "@/pages/factory/priority-scan/FactoryPriorityScanTypes";
import type { SessionScan } from "@/pages/factory/priority-scan/priorityScanHistory";
import type { FakeApi, FakeRequest } from "../../fakeApi";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const ROUTE = "/api/factory/customer-orders/loading-list/priority-scan-route";
const CONFIGS = "/api/factory/customer-orders/loading-list/priority-scan-configs";

const configs: PriorityScanConfig[] = [
  { id: 2, orderId: 43, color: "#F28500", priority: 2, enabled: true, proformaIdUsed: 10 },
  { id: 1, orderId: 42, color: "#9400D3", priority: 1, enabled: true, proformaIdUsed: 9 },
  { id: 3, orderId: 44, color: "#FFD700", priority: 3, enabled: false, proformaIdUsed: 11 },
];
const loads: PendingLoad[] = [
  {
    id: 42,
    customerId: 8,
    customerName: "Lusaka Traders",
    totalQtyBales: 12,
    proformaIdUsed: 9,
    proformaName: "PF-9",
    status: "LOADING",
  },
];

function scanned(id: number, overrides: Partial<SessionScan>): SessionScan {
  return {
    id,
    referenceNumber: `BL-${id}`,
    productName: "Mixed shirts",
    articleCode: "SHIRT-A",
    orderId: 42,
    priority: 1,
    color: "#9400D3",
    scannedBy: "loader",
    scannedAt: `2026-12-04T0${id}:00:00Z`,
    ...overrides,
  };
}
const history = {
  businessDate: "2026-12-04",
  serverNow: "2026-12-04T12:00:00Z",
  scans: [
    scanned(3, { productName: null, articleCode: null }),
    scanned(2, { color: "#F28500", orderId: 43, priority: 2 }),
    scanned(1, { productName: "mixed shirts " }),
  ],
};

const route = {
  referenceNumber: "BL-9",
  baleId: 109,
  productName: "Mixed shirts",
  articleCode: "SHIRT-A",
  locationId: 3,
  target: { orderId: 42, priority: 1, color: "#9400D3", proformaId: 9, remainingQty: 4 },
  candidates: [],
};

type Answer = (request: FakeRequest) => unknown;

function openPriorityScan(options: RenderPageOptions & { routeAnswer?: Answer } = {}) {
  const { api, routeAnswer, ...rest } = options;
  return renderPage(<FactoryPriorityScan />, {
    appMode: "factory",
    route: "/factory/loadings",
    ...rest,
    api: (fake: FakeApi) => {
      fake.get(CONFIGS, configs);
      fake.get("/api/factory/customer-orders", loads);
      fake.get(ROUTE, (request) =>
        request.query.get("view") === "today-history" ? history : (routeAnswer?.(request) ?? route)
      );
      api?.(fake);
    },
  });
}

async function scan(page: ReturnType<typeof openPriorityScan>, code: string) {
  const input = await screen.findByTestId("input-priority-scan");
  await waitFor(() => expect(input).toBeEnabled());
  await page.user.type(input, code + "{Enter}");
}

const ALLOCATE = "/api/factory/customer-orders/42/bales";

describe("Priority Scan", () => {
  it("shows the enabled queue in priority order and today's scans", async () => {
    const page = openPriorityScan();
    const first = await screen.findByTestId("priority-queue-row-42");
    expect(first).toHaveTextContent("#1");
    expect(first).toHaveTextContent("Lusaka Traders");
    expect(first).toHaveTextContent("Loading #42 · PF-9");
    expect(first).toHaveTextContent("12scanned");
    expect(within(first).getByText("Active")).toBeInTheDocument();
    expect(screen.getByTestId("priority-queue-row-43")).toHaveTextContent("#2NLoading #43Loading #430scanned");
    expect(screen.queryByTestId("priority-queue-row-44")).toBeNull();
    expect(screen.getByText("2 active priorities")).toBeInTheDocument();

    await waitFor(() => expect(screen.getByTestId("priority-scan-today-count")).toHaveTextContent("3"));
    expect(screen.getByText("Unnamed product").parentElement?.parentElement).toHaveTextContent("1 scanned");
    expect(screen.getByText("Mixed shirts").parentElement?.parentElement).toHaveTextContent("2 scanned");
    expect(screen.getByTestId("priority-scan-total")).toHaveTextContent("3");

    await page.user.click(screen.getByTestId("button-priority-history-detailed"));
    expect(screen.getByText("BL-2").parentElement).toHaveTextContent("BL-2Mixed shirtsNPriority #2 · Loading #43");
  });

  it("routes a typed reference to the active loading and lights its colour", async () => {
    const page = openPriorityScan({ api: (api) => api.post(ALLOCATE, { priorityScanAdvance: null }) });
    await scan(page, " bl-9 ");
    await waitFor(() =>
      expect(page.sent("POST", ALLOCATE)).toEqual([{ scanCode: "BL-9", locationId: 3, priorityScan: true }])
    );
    expect(page.api.callsTo("GET", ROUTE).some((call) => call.query.get("code") === "BL-9")).toBe(true);
    expect(await screen.findByTestId("priority-scan-feedback")).toHaveTextContent(
      "BL-9Added to Priority #1 — Loading #42."
    );
    const colour = screen.getByTestId("current-priority-color");
    expect(colour).toHaveAccessibleName("Priority color #9400D3");
    expect(within(colour).getByTestId("current-priority-letter")).toHaveTextContent("D");
    expect(screen.getByTestId("input-priority-scan")).toHaveValue("");
  });

  it.each([
    [
      { completedOrderIds: [42], activeOrderId: 43, activePriority: 2 },
      "Loading #42 is satisfied. Advanced to Loading #43.",
    ],
    [
      { completedOrderIds: [42], activeOrderId: null, activePriority: null },
      "Loading #42 is satisfied. Priority queue is complete.",
    ],
  ])("says when the scan completes the loading (%#)", async (advance, message) => {
    const page = openPriorityScan({ api: (api) => api.post(ALLOCATE, { priorityScanAdvance: advance }) });
    await scan(page, "BL-9");
    expect(await screen.findByTestId("priority-scan-feedback")).toHaveTextContent(message);
  });

  it("re-routes once when the queue moved under the scan", async () => {
    let attempts = 0;
    const page = openPriorityScan({
      api: (api) =>
        api.post(ALLOCATE, () => {
          attempts += 1;
          return attempts === 1
            ? respond(409, { code: "PRIORITY_SCAN_ROUTE_CHANGED", message: "Route changed" })
            : { priorityScanAdvance: null };
        }),
    });
    await scan(page, "BL-9");
    expect(await screen.findByTestId("priority-scan-feedback")).toHaveTextContent("Added to Priority #1");
    expect(page.sent("POST", ALLOCATE)).toHaveLength(2);
  });

  it("still marks a bale no loading needs as scanned in Daily Scan", async () => {
    const page = openPriorityScan({
      api: (api) => {
        api.post(ALLOCATE, respond(409, { code: "PRIORITY_SCAN_NOT_REQUIRED", message: "No loading needs BL-9." }));
        api.post("/api/factory/daily-bale-scans", respond(201, { id: 1 }));
      },
    });
    await scan(page, "BL-9");
    expect(await screen.findByTestId("priority-scan-feedback")).toHaveTextContent(
      "No loading needs BL-9. It was still marked as scanned in Daily Scan."
    );
    expect(page.sent("POST", "/api/factory/daily-bale-scans")).toEqual([{ referenceNumber: "BL-9" }]);
  });

  it("reports when the Daily Scan fallback also fails", async () => {
    const page = openPriorityScan({
      api: (api) => {
        api.post(ALLOCATE, respond(409, { code: "PRIORITY_SCAN_NOT_REQUIRED", message: "No loading needs BL-9." }));
        api.post("/api/factory/daily-bale-scans", respond(500, { message: "down" }));
      },
    });
    await scan(page, "BL-9");
    const feedback = await screen.findByTestId("priority-scan-feedback");
    expect(feedback).toHaveTextContent("No loading needs BL-9.");
    expect(feedback).not.toHaveTextContent("Daily Scan");
  });

  it("explains a reference that cannot be routed", async () => {
    const page = openPriorityScan({
      routeAnswer: () => respond(409, { message: "BL-9 has already been scanned today" }),
    });
    await scan(page, "BL-9");
    expect(await screen.findByTestId("priority-scan-feedback")).toHaveTextContent(
      "BL-9BL-9 has already been scanned today"
    );
    expect(page.writes()).toEqual([]);
  });

  it("refuses to scan while no loading has Priority Scan enabled", async () => {
    const page = openPriorityScan({ api: (api) => api.get(CONFIGS, []) });
    expect(await screen.findByText("No loadings have Priority Scan enabled.")).toBeInTheDocument();
    await scan(page, "BL-9");
    expect(await screen.findByTestId("priority-scan-feedback")).toHaveTextContent(
      "No active Priority Scan loading is configured."
    );
    expect(page.writes()).toEqual([]);
  });

  it("says when nothing was scanned today", async () => {
    openPriorityScan({
      api: (api) =>
        api.get(ROUTE, (request) =>
          request.query.get("view") === "today-history" ? { ...history, scans: [] } : route
        ),
    });
    await screen.findByTestId("priority-queue-row-42");
    expect(screen.getAllByText("Scan a reference to begin.")).toHaveLength(2);
    expect(screen.queryByTestId("priority-scan-total")).toBeNull();
  });

  it("keeps the scanner locked for a view-only role", async () => {
    const page = openPriorityScan({ role: "View Only" });
    await screen.findByTestId("priority-queue-row-42");
    expect(screen.getByTestId("input-priority-scan")).toBeDisabled();
    expect(screen.getByTestId("button-priority-scan")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });
});
