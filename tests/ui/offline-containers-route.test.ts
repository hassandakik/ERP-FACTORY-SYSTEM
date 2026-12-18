import { describe, expect, it } from "vitest";
import { isOfflineContainersRoute, parseSavedContainers } from "@/pages/containers/savedContainers";

const read = {
  page: "/containers",
  label: "/api/containers/active",
  variants: [],
  cachedAt: 10,
  expiresAt: 100,
  body: JSON.stringify([
    {
      id: 51,
      companyId: 7,
      containerNumber: "MSCU-SYN-051",
      status: "OTW",
      importDate: "2026-12-01",
      eta: "2026-12-20",
      itemName: "Synthetic cloth",
      itemsTotal: "9000.00",
      trackingLink: "https://example.invalid/private",
    },
  ]),
};

describe("saved ERP Containers at its normal URL", () => {
  it("projects only safe active-directory fields", () => {
    expect(isOfflineContainersRoute("/containers", "")).toBe(true);
    expect(parseSavedContainers(read, 20)).toMatchObject({
      containers: [
        {
          id: 51,
          containerNumber: "MSCU-SYN-051",
          status: "OTW",
          importDate: "2026-12-01",
          eta: "2026-12-20",
          itemName: "Synthetic cloth",
        },
      ],
    });
    expect(parseSavedContainers(read, 20)?.containers[0]).not.toHaveProperty("itemsTotal");
    expect(parseSavedContainers(read, 20)?.containers[0]).not.toHaveProperty("trackingLink");
    expect(parseSavedContainers(read, 20)?.containers[0]).not.toHaveProperty("companyId");
  });
  it("fails closed for sold, Supplier Partner, filtered, expired, header-varied, oversized, and malformed data", () => {
    expect(isOfflineContainersRoute("/containers", "?tab=sold")).toBe(false);
    expect(parseSavedContainers({ ...read, label: "/api/containers/sold" }, 20)).toBeNull();
    expect(parseSavedContainers({ ...read, label: "/api/sp/containers" }, 20)).toBeNull();
    expect(parseSavedContainers({ ...read, variants: [["x-mode", "costs"]] }, 20)).toBeNull();
    expect(parseSavedContainers({ ...read, body: JSON.stringify(new Array(1001).fill({})) }, 20)).toBeNull();
    expect(parseSavedContainers({ ...read, body: JSON.stringify([{ id: 1 }]) }, 20)).toBeNull();
    expect(parseSavedContainers({ ...read, cachedAt: 21 }, 20)).toBeNull();
    expect(parseSavedContainers(read, 100)).toBeNull();
  });
});
