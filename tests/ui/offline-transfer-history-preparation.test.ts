import { beforeEach, describe, expect, it } from "vitest";
import { prepareSelectedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";
import {
  offlineReadHeaders,
  verifiedOfflineWorkspace,
  type OfflinePreparationWorld,
} from "./offline/offlinePreparationWorld";

const actor = { companyId: 7, userId: "actor-a" };
let world: OfflinePreparationWorld;

const row = {
  transferId: 8,
  voucherId: 9,
  voucherNumber: "ST-9",
  voucherDate: "2026-12-04",
  notes: "private note",
  inventoryApplied: true,
  sourceLocationName: "A",
  destinationLocationName: "B",
  itemCount: 1,
  totalAmount: 999,
  stockItemNames: ["Fabric"],
  createdAt: "2026-12-04T10:00:00.000Z",
};

describe("Stock Transfer History preparation", () => {
  beforeEach(async () => {
    world = await verifiedOfflineWorkspace(actor, {
      transferHistory: { startDate: "2026-12-02", endDate: "2026-12-09" },
    });
  });

  it("publishes only the exact selected range under the normal route key", async () => {
    world.transport.mockResolvedValue(
      new Response(JSON.stringify([row]), { status: 200, headers: offlineReadHeaders(actor) })
    );

    await expect(prepareSelectedSingleCaptures(actor)).resolves.toEqual({
      state: "complete",
      ready: ["transferHistory"],
    });
    const url = "/api/stock-transfers/list?startDate=2026-12-02&endDate=2026-12-09";
    expect(world.transport).toHaveBeenCalledWith(
      url,
      expect.objectContaining({ credentials: "include", cache: "no-store" })
    );
    expect(world.publications()).toBe(1);
    expect(await world.page(url, "/sales-tools?tab=transfers")).toEqual([
      expect.objectContaining({ voucherNumber: "ST-9", voucherDate: "2026-12-04", itemCount: 1 }),
    ]);
  });

  it("rejects an oversized response without publishing partial history", async () => {
    world.transport.mockResolvedValue(
      new Response(JSON.stringify(Array.from({ length: 5_001 }, () => row)), {
        status: 200,
        headers: offlineReadHeaders(actor),
      })
    );

    await expect(prepareSelectedSingleCaptures(actor)).rejects.toThrow("OFFLINE_TRANSFERHISTORY_CAPTURE_INVALID");
    expect(world.publications()).toBe(0);
  });
});
