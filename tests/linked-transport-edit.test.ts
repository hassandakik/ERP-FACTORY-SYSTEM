import { describe, expect, it } from "vitest";
import { planTransportEdit } from "../server/services/intercompany/editLinkedTransport";
import { linkedReceiptStockEvidence } from "../server/services/intercompany/linkedReceiptStockEvidence";

const original = linkedReceiptStockEvidence({
  companyId: 1,
  locationId: 1,
  receiptId: 1,
  stockItemId: 1,
  movementId: 1,
  receivedQuantity: "10.000",
  receivedValue: "350.00",
  image: {
    existedBefore: false,
    before: { quantity: "0.000", totalValue: "0.00", costMemory: "0.0000000" },
    after: { quantity: "10.000", totalValue: "350.00", costMemory: "35.0000000" },
  },
});
const receipt = {
  receiptId: 1,
  locationId: 1,
  tradeId: 1,
  relationshipId: 1,
  sourceCompanyId: 2,
  position: 0,
  canonicalContainerId: 1,
  localChargeVoucherId: 1,
  goods: "250.00",
  discount: "0.00",
  landedCost: "250.00",
  previous: "100.00",
  localChargeTotal: "100.00",
  lines: [{ stockItemId: 1, quantity: "10.000", lineTotal: "250.00" }],
  localCharges: [{ kind: "transport", amount: "100.00", creditAccountId: 11 }],
  stockEvidence: [original],
};
describe("posted transport amount edits", () => {
  it("recalculates from the original goods on increases and decreases", () => {
    const up = planTransportEdit(receipt, 1, "120.00", 11);
    expect(up.receivedLines[0].value).toBe("370.00");
    expect(up.stockEvidence[0].after.costMemory).toBe("37.0000000");
    const down = planTransportEdit({ ...receipt, ...up, previous: "120.00" }, 1, "100.00", 11);
    expect(down.stockEvidence).toEqual([original]);
    expect(receipt.localCharges[0].amount).toBe("100.00");
  });
  it("refuses changed accounts, invalid evidence and foreign receipts", () => {
    expect(() => planTransportEdit(receipt, 1, "120.00", 9)).toThrow();
    expect(() => planTransportEdit(receipt, 2, "120.00", 11)).toThrow();
    expect(() =>
      planTransportEdit({ ...receipt, stockEvidence: [{ ...original, digest: "changed" }] }, 1, "120.00", 11)
    ).toThrow();
  });
});
