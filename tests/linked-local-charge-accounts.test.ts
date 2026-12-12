import { describe, expect, it } from "vitest";
import { isLinkedLocalChargeCreditAccount } from "@shared/linkedLocalChargeAccounts";
import { normalizeLinkedLocalCharges } from "../server/services/intercompany/receipt/linkedReceiptLocalCharges";
import { IntercompanyEditError } from "../server/services/intercompany/tradeSyncLoadTradeTx";

describe("linked local charge paid-from accounts", () => {
  it("offers cash, bank, agent Loans and payables but not expense or purchase ledgers", () => {
    expect(isLinkedLocalChargeCreditAccount({ id: 1, accountType: "Cash" })).toBe(true);
    expect(isLinkedLocalChargeCreditAccount({ id: 2, accountType: "Loans" })).toBe(true);
    expect(isLinkedLocalChargeCreditAccount({ id: 3, accountType: "Current Liability" })).toBe(true);
    expect(isLinkedLocalChargeCreditAccount({ id: 4, accountType: "Purchase Accounts" })).toBe(false);
    expect(isLinkedLocalChargeCreditAccount({ id: 5, accountType: "Direct Expense" })).toBe(false);
    expect(isLinkedLocalChargeCreditAccount({ id: 6, accountType: null })).toBe(false);
    expect(isLinkedLocalChargeCreditAccount({ id: 7, accountType: "Cash", active: false })).toBe(false);
  });

  it("excludes the linked inventory account", () => {
    expect(isLinkedLocalChargeCreditAccount({ id: "9", accountType: "Current Asset" }, [9])).toBe(false);
    expect(isLinkedLocalChargeCreditAccount({ id: "9", accountType: "Current Asset" }, [null])).toBe(true);
  });

  it("refuses invalid charge input as a 422 the operator can read, not a 500", () => {
    try {
      normalizeLinkedLocalCharges([{ kind: "additional", description: "", amount: "1", creditAccountId: 1 }]);
      throw new Error("expected refusal");
    } catch (error) {
      expect(error).toBeInstanceOf(IntercompanyEditError);
      expect((error as IntercompanyEditError).status).toBe(422);
    }
  });
});
