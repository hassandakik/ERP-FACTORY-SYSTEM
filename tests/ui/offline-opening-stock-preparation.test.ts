import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contextPage, installPreparationHarness, type PreparationHarness } from "./offlinePreparationHarness";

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

let harness: PreparationHarness;

describe("Opening Stock preparation publication", () => {
  beforeEach(() => {
    harness = installPreparationHarness({
      openingStockLocationIds: [62, 61],
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it("publishes summary and every grouped detail together under one revision", async () => {
    harness.transport.mockResolvedValue(
      new Response(JSON.stringify(source()), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:actor-a" },
      })
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).resolves.toEqual({
      state: "complete",
      ready: ["openingStock"],
    });
    expect(harness.transport).toHaveBeenCalledWith(
      "/api/offline-reports/opening-stock?locationIds=61%2C62",
      expect.objectContaining({ credentials: "include", cache: "no-store" })
    );
    expect(harness.publish).toHaveBeenCalledTimes(1);
    const entries = harness.publish.mock.calls[0][0];
    expect(entries.map((entry) => [contextPage(entry.context), entry.context.url])).toEqual([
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
    harness.transport.mockResolvedValue(
      new Response(JSON.stringify(source({ totalItems: 3 })), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:actor-a" },
      })
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).rejects.toThrow(
      "OFFLINE_OPENING_STOCK_CAPTURE_INVALID"
    );
    expect(harness.publish).not.toHaveBeenCalled();
  });

  it("publishes nothing when group or grand totals do not match the minimized items", async () => {
    harness.transport.mockResolvedValue(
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
    expect(harness.publish).not.toHaveBeenCalled();

    harness.transport.mockResolvedValue(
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
    expect(harness.publish).not.toHaveBeenCalled();
  });
});
