import { describe, expect, it } from "vitest";
import {
  openAllocationContainers,
  openAllocationQuantities,
  visibleAllocationProformas,
} from "../client/src/pages/factory/factorystockallocationv5/openAllocationDetails";
import type { ProformaDetail } from "../client/src/pages/factory/factorystockallocationv5/types";

function proforma(proformaId: number, statuses: string[]): ProformaDetail {
  return {
    proformaId, proformaName: "Test proforma", customerId: 1, customerName: "Test",
    lineQty: 5, containerCount: statuses.length, totalExpected: statuses.length * 5,
    containers: statuses.map((status, index) => ({
      orderId: index + 1, containerName: "Order " + (index + 1), status,
      expectedQty: 5, loadedQty: status === "LOADING" ? 2 : 0,
      remainingQty: status === "LOADING" ? 3 : 5,
    })),
  };
}

describe("Stock allocation open loading details", () => {
  it("does not present ten finalized containers as an open allocation", () => {
    const historical = proforma(1, Array(10).fill("FINALIZED"));
    expect(visibleAllocationProformas([historical], null)).toEqual([]);
    expect(openAllocationContainers(historical)).toEqual([]);
    expect(historical.containerCount).toBe(10);
  });
  it("uses only the real open containers for detail counts and quantities", () => {
    const mixed = proforma(2, ["DRAFT", "LOADING", "FINALIZED", "CANCELLED", "VERIFIED", "PENDING_VERIFICATION"]);
    const open = openAllocationContainers(mixed);
    expect(open.map((c) => c.status)).toEqual(["DRAFT", "LOADING"]);
    expect(openAllocationQuantities(open)).toEqual({ expected: 10, remaining: 8 });
    expect(visibleAllocationProformas([mixed], null)).toEqual([mixed]);
  });
  it("allows explicitly focused proformas to remain editable without showing phantom open quantities", () => {
    const unlinked = proforma(3, []);
    expect(visibleAllocationProformas([unlinked], null)).toEqual([]);
    expect(visibleAllocationProformas([unlinked], 3)).toEqual([unlinked]);
    expect(openAllocationQuantities(openAllocationContainers(unlinked))).toEqual({ expected: 0, remaining: 0 });
  });
});
