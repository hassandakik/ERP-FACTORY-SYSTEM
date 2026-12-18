import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPreparationHarness, type PreparationHarness } from "./offlinePreparationHarness";

import { prepareSelectedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";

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

let harness: PreparationHarness;

describe("Stock Transfer History preparation", () => {
  beforeEach(() => {
    harness = installPreparationHarness({
      transferHistory: { startDate: "2026-12-02", endDate: "2026-12-09" },
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it("publishes only the exact selected range under the normal route key", async () => {
    harness.transport.mockResolvedValue(
      new Response(JSON.stringify([row]), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:actor-a" },
      })
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).resolves.toEqual({
      state: "complete",
      ready: ["transferHistory"],
    });
    const url = "/api/stock-transfers/list?startDate=2026-12-02&endDate=2026-12-09";
    expect(harness.transport).toHaveBeenCalledWith(
      url,
      expect.objectContaining({ credentials: "include", cache: "no-store" })
    );
    expect(harness.pageReadContext).toHaveBeenCalledWith(
      url,
      expect.anything(),
      expect.anything(),
      "/sales-tools?tab=transfers"
    );
    expect(harness.publish).toHaveBeenCalledTimes(1);
  });

  it("rejects an oversized response without publishing partial history", async () => {
    harness.transport.mockResolvedValue(
      new Response(JSON.stringify(Array.from({ length: 5_001 }, () => row)), {
        status: 200,
        headers: { "Content-Type": "application/json", "X-ERP-Offline-Read-Scope": "7:actor-a" },
      })
    );

    await expect(prepareSelectedSingleCaptures({ companyId: 7, userId: "actor-a" })).rejects.toThrow(
      "OFFLINE_TRANSFERHISTORY_CAPTURE_INVALID"
    );
    expect(harness.publish).not.toHaveBeenCalled();
  });
});
