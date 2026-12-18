import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { transport, publish, pageReadContext } = vi.hoisted(() => ({
  transport: vi.fn(),
  publish: vi.fn(),
  pageReadContext: vi.fn((url: string, _init: unknown, _company: unknown, page: string) => ({ url, page })),
}));

beforeEach(async () => {
  const companyCacheScope = await import("@/lib/companyCacheScope");
  vi.spyOn(companyCacheScope, "captureCompanyReadSnapshot").mockImplementation(
    vi.fn().mockImplementation(() => ({ companyId: 7, transitioning: false }))
  );
  const offlineBackgroundTransport = await import("@/lib/offline/offlineBackgroundTransport");
  vi.spyOn(offlineBackgroundTransport, "getOfflineBackgroundTransport").mockImplementation(
    vi.fn().mockImplementation(() => transport)
  );
  const offlinePreparationSelections = await import("@/lib/offline/offlinePreparationSelections");
  vi.spyOn(offlinePreparationSelections, "loadOfflinePreparationSelections").mockImplementation(
    vi.fn().mockImplementation(() => ({
      singleCapture: {
        containers: false,
        accounts: false,
        parties: false,
        posCustomers: false,
        priceListLocationId: null,
        combinedInventory: false,
        netPositionToDate: null,
        netProfitStartDate: null,
        netProfitEndDate: null,
        supplierProfit: null,
        salesComparison: null,
        salesSummary: null,
        openingStockLocationIds: [62, 61],
      },
    }))
  );
  const offlinePageSnapshots = await import("@/lib/offline/offlinePageSnapshots");
  vi.spyOn(offlinePageSnapshots, "discardPageResponse").mockImplementation(vi.fn());
  vi.spyOn(offlinePageSnapshots, "pageReadContext").mockImplementation(vi.fn().mockImplementation(pageReadContext));
  vi.spyOn(offlinePageSnapshots, "readPageResponse").mockImplementation(vi.fn());
  vi.spyOn(offlinePageSnapshots, "savePageResponsesAtomically").mockImplementation(publish);
});

import { prepareSelectedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";

const source = (overrides: Record<string, unknown> = {}) => ({
  basisVersion: "opening-stock-atomic-v1",
  companyId: 7,
  locationIds: [61, 62],
  capturedAt: "2026-12-11T12:00:00.000Z",
  revision: "901:901:",
  complete: true,
  totalGroups: 2,
  totalItems: 2,
  grandTotal: { opening: { quantity: 5 }, closing: { quantity: 12 } },
  groups: [
    {
      id: 4,
      code: "G4",
      name: "Group four",
      itemCount: 1,
      opening: { quantity: 2 },
      closing: { quantity: 5 },
      items: [
        {
          id: 41,
          code: "A",
          name: "Alpha",
          uom: "EA",
          opening: { quantity: 2 },
          closing: { quantity: 5 },
          openingRate: 999,
        },
      ],
    },
    {
      id: 5,
      code: "G5",
      name: "Group five",
      itemCount: 1,
      opening: { quantity: 3 },
      closing: { quantity: 7 },
      items: [{ id: 51, code: "B", name: "Beta", uom: "EA", opening: { quantity: 3 }, closing: { quantity: 7 } }],
    },
  ],
  ...overrides,
});

describe("Opening Stock preparation publication", () => {
  beforeEach(() => {
    transport.mockReset();
    publish.mockReset();
    pageReadContext.mockClear();
    publish.mockResolvedValue(true);
  });

  it("publishes summary and every grouped detail together under one revision", async () => {
    transport.mockResolvedValue(
      new Response(JSON.stringify(source()), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:actor-a" },
      })
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).resolves.toEqual({
      state: "complete",
      ready: ["openingStock"],
    });
    expect(transport).toHaveBeenCalledWith(
      "/api/offline-reports/opening-stock?locationIds=61%2C62",
      expect.objectContaining({ credentials: "include", cache: "no-store" })
    );
    expect(publish).toHaveBeenCalledTimes(1);
    const entries = publish.mock.calls[0][0] as Array<{ context: { url: string; page: string }; response: Response }>;
    expect(entries.map((entry) => [entry.context.page, entry.context.url])).toEqual([
      ["/opening-stock", "/api/reports/opening-stock-summary"],
      ["/opening-stock/4", "/api/reports/opening-stock-summary/4/items"],
      ["/opening-stock/5", "/api/reports/opening-stock-summary/5/items"],
    ]);
    const bodies = await Promise.all(entries.map((entry) => entry.response.clone().json()));
    expect(bodies.map((body) => body.offlineScope.revision)).toEqual(["901:901:", "901:901:", "901:901:"]);
    expect(bodies[0].stockGroups).toHaveLength(2);
    expect(bodies[1].items).toEqual([
      { id: 41, code: "A", name: "Alpha", uom: "EA", opening: { quantity: 2 }, closing: { quantity: 5 } },
    ]);
    expect(JSON.stringify(bodies)).not.toContain("openingRate");
    expect(JSON.stringify(bodies)).not.toContain("999");
  });

  it("publishes nothing when group and item counts are inconsistent", async () => {
    transport.mockResolvedValue(
      new Response(JSON.stringify(source({ totalItems: 3 })), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:actor-a" },
      })
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).rejects.toThrow(
      "OFFLINE_OPENING_STOCK_CAPTURE_INVALID"
    );
    expect(publish).not.toHaveBeenCalled();
  });

  it("publishes nothing when group or grand totals do not match the minimized items", async () => {
    transport.mockResolvedValue(
      new Response(
        JSON.stringify(
          source({
            grandTotal: { opening: { quantity: 999 }, closing: { quantity: 12 } },
          })
        ),
        {
          status: 200,
          headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:actor-a" },
        }
      )
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).rejects.toThrow(
      "OFFLINE_OPENING_STOCK_CAPTURE_INVALID"
    );
    expect(publish).not.toHaveBeenCalled();

    transport.mockResolvedValue(
      new Response(
        JSON.stringify(
          source({
            groups: [{ ...source().groups[0], opening: { quantity: 99 } }, source().groups[1]],
          })
        ),
        {
          status: 200,
          headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:actor-a" },
        }
      )
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).rejects.toThrow(
      "OFFLINE_OPENING_STOCK_CAPTURE_INVALID"
    );
    expect(publish).not.toHaveBeenCalled();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
