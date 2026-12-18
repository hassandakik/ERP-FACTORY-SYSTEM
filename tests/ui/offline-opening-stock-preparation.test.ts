import { beforeEach, describe, expect, it } from "vitest";
import { prepareSelectedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";
import {
  offlineReadHeaders,
  verifiedOfflineWorkspace,
  type OfflinePreparationWorld,
} from "./offline/offlinePreparationWorld";

const actor = { companyId: 7, userId: "actor-a" };
let world: OfflinePreparationWorld;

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
  beforeEach(async () => {
    world = await verifiedOfflineWorkspace(actor, { openingStockLocationIds: [62, 61] });
  });

  it("publishes summary and every grouped detail together under one revision", async () => {
    world.transport.mockResolvedValue(
      new Response(JSON.stringify(source()), { status: 200, headers: offlineReadHeaders(actor) })
    );

    await expect(prepareSelectedSingleCaptures(actor)).resolves.toEqual({
      state: "complete",
      ready: ["openingStock"],
    });
    expect(world.transport).toHaveBeenCalledWith(
      "/api/offline-reports/opening-stock?locationIds=61%2C62",
      expect.objectContaining({ credentials: "include", cache: "no-store" })
    );
    // One atomic generation holds the summary and every grouped detail.
    expect(world.publications()).toBe(1);
    expect(world.store.offlineReadSnapshots.bulkPuts.at(-1)).toHaveLength(3);
    const bodies = (await Promise.all([
      world.page("/api/reports/opening-stock-summary", "/opening-stock"),
      world.page("/api/reports/opening-stock-summary/4/items", "/opening-stock/4"),
      world.page("/api/reports/opening-stock-summary/5/items", "/opening-stock/5"),
    ])) as Array<{ offlineScope: { revision: string }; stockGroups?: unknown[]; items?: unknown[] }>;
    expect(bodies.map((body) => body.offlineScope.revision)).toEqual(["901:901:", "901:901:", "901:901:"]);
    expect(bodies[0].stockGroups).toHaveLength(2);
    expect(bodies[1].items).toEqual([
      { id: 41, code: "A", name: "Alpha", uom: "EA", opening: { quantity: 2 }, closing: { quantity: 5 } },
    ]);
    expect(JSON.stringify(bodies)).not.toContain("openingRate");
    expect(JSON.stringify(bodies)).not.toContain("999");
  });

  it("publishes nothing when group and item counts are inconsistent", async () => {
    world.transport.mockResolvedValue(
      new Response(JSON.stringify(source({ totalItems: 3 })), { status: 200, headers: offlineReadHeaders(actor) })
    );

    await expect(prepareSelectedSingleCaptures(actor)).rejects.toThrow("OFFLINE_OPENING_STOCK_CAPTURE_INVALID");
    expect(world.publications()).toBe(0);
  });

  it("publishes nothing when group or grand totals do not match the minimized items", async () => {
    world.transport.mockResolvedValue(
      new Response(
        JSON.stringify(
          source({
            grandTotal: { opening: { quantity: 999 }, closing: { quantity: 12 } },
          })
        ),
        { status: 200, headers: offlineReadHeaders(actor) }
      )
    );

    await expect(prepareSelectedSingleCaptures(actor)).rejects.toThrow("OFFLINE_OPENING_STOCK_CAPTURE_INVALID");
    expect(world.publications()).toBe(0);

    world.transport.mockResolvedValue(
      new Response(
        JSON.stringify(
          source({
            groups: [{ ...source().groups[0], opening: { quantity: 99 } }, source().groups[1]],
          })
        ),
        { status: 200, headers: offlineReadHeaders(actor) }
      )
    );

    await expect(prepareSelectedSingleCaptures(actor)).rejects.toThrow("OFFLINE_OPENING_STOCK_CAPTURE_INVALID");
    expect(world.publications()).toBe(0);
  });
});
