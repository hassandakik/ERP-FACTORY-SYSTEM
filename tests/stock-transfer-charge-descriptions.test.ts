import { describe, expect, it } from "vitest";
import { stockChargeJournalDescription } from "../server/services/inventory/stock-transfer-charges/chargeJournalDescriptions";

describe("Stock Transfer accounting descriptions", () => {
  it("keeps posted, revised and reversed journal descriptions stable", () => {
    expect(stockChargeJournalDescription("STO-42")).toBe("Stock Transfer Order charges - STO-42");
    expect(stockChargeJournalDescription("STO-42", "revise")).toBe("Stock Transfer Order charge revision - STO-42");
    expect(stockChargeJournalDescription("STO-42", "reverse")).toBe("Stock Transfer Order charge reversal - STO-42");
  });
});
