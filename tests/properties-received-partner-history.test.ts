import { describe, expect, it } from "vitest";
import { unresolvedRetainedPartnerPoIds } from "../server/services/intercompany/payment-core/receivedPartnerHistory";

const po = { id: 1, companyId: 10, supplierId: 15, containerId: 2, status: "Open" };
const container = {
  id: 2, companyId: 10, supplierId: 15, status: "OFFLOADED", deleted: false,
  offloadDate: "2026-03-27",
};
const receipt = { containerId: 2, optional: false, offloadedAt: new Date("2026-03-23T00:00:00Z") };
const input: Parameters<typeof unresolvedRetainedPartnerPoIds>[0] = {
  sourceSupplierId: 15, partnerCompanyId: 10, asOf: "2026-12-07",
  outstandingContainerIds: new Set(), pos: [po], physical: [container], receipts: [receipt],
};

describe("received separate partner PO history", () => {
  it("retains verified offloaded history despite legacy Open PO status", () => {
    expect(unresolvedRetainedPartnerPoIds(input)).toEqual([]);
    expect(unresolvedRetainedPartnerPoIds({ ...input, sourceSupplierId: 16 })).toEqual([]);
    expect(unresolvedRetainedPartnerPoIds({
      ...input, receipts: [{ ...receipt, offloadedAt: "2026-03-27 00:00:00" }],
    })).toEqual([]);
  });

  it("holds every genuinely outstanding or contradictory original PO", () => {
    const cases: Partial<typeof input>[] = [
      { asOf: "2026-03-26" },
      { asOf: "2026-02-30" },
      { outstandingContainerIds: new Set([2]) },
      { pos: [{ ...po, companyId: 1 }] },
      { physical: [] },
      { physical: [container, container] },
      { physical: [{ ...container, companyId: 1 }] },
      { physical: [{ ...container, supplierId: 16 }] },
      { physical: [{ ...container, deleted: true }] },
      { physical: [{ ...container, status: "OTW" }] },
      { physical: [{ ...container, offloadDate: null }] },
      { receipts: [] },
      { receipts: [receipt, receipt] },
      { receipts: [{ ...receipt, optional: true }] },
      { receipts: [{ ...receipt, optional: null }] },
      { receipts: [{ ...receipt, offloadedAt: null }] },
      { receipts: [{ ...receipt, offloadedAt: "2026-03-28" }] },
      { receipts: [{ ...receipt, offloadedAt: "2026-02-30" }] },
      { pos: [po, { ...po, id: 3, supplierId: 16 }] },
    ];
    for (const changes of cases) expect(unresolvedRetainedPartnerPoIds({ ...input, ...changes })).toEqual([1]);
  });
});
