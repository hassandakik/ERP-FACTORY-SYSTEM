import { describe, expect, it } from "vitest";
import {
  destinationPurchaseNarration,
  isLegacyLinkedPurchase,
  projectLegacyLinkedPurchases,
} from "../server/services/intercompany/shared/destinationPurchaseNarration";

const item = {
  _type: "voucher",
  data: {
    id: 42,
    companyId: 8,
    voucherType: "Purchase",
    description: "PROPERTIES linked container purchase - TEST123",
    totalAmount: "40510.80",
  },
};
const proof = { voucherId: 42, containerNumber: "TEST123", supplierCode: "EG" };
describe("destination-linked purchase narration", () => {
  it("formats new destination vouchers with the original external supplier code", () => {
    expect(destinationPurchaseNarration(" TEST123 ", " EG ")).toBe("TEST123 - EG");
  });
  it("displays the short narration without mutating the original posted data", () => {
    expect(projectLegacyLinkedPurchases([item], 8, [proof])).toEqual([
      { ...item, data: { ...item.data, description: "TEST123 - EG" } },
    ]);
    expect(item.data.description).toBe("PROPERTIES linked container purchase - TEST123");
  });
  it("does not change a missing, ambiguous, different-container or different-company match", () => {
    for (const candidates of [[], [proof, proof], [{ ...proof, containerNumber: "OTHER" }]]) {
      expect(projectLegacyLinkedPurchases([item], 8, candidates)).toEqual([item]);
    }
    expect(projectLegacyLinkedPurchases([item], 1, [proof])).toEqual([item]);
  });
  it("does not project ordinary vouchers, sales, offloads or already-short narrations", () => {
    for (const row of [
      { ...item, _type: "offload" },
      { ...item, data: { ...item.data, voucherType: "Sales" } },
      { ...item, data: { ...item.data, description: "TEST123 - EG" } },
    ])
      expect(isLegacyLinkedPurchase(row, 8)).toBe(false);
  });
});
