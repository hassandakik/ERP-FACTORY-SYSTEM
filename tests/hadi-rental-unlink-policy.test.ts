import { describe, expect, it } from "vitest";
import {
  HADI_UNLINK_CONTRACT_IDS,
  RENTAL_HISTORY_STATUS,
  historyGroupId,
  isReviewedHadiLegacyPayment,
} from "../server/services/rental/hadiRentalUnlinkPolicy";

const payment = {
  id: 210,
  contractId: 8,
  ledgerRowId: 1887,
  voucherId: 8571,
  cashAccountId: 439,
  amount: "5000.00",
  paymentDate: "2026-06-02",
  forYear: 2026,
  forMonth: 1,
  currency: "USD",
  exchangeRate: "1.000000",
  companyId: 13,
  module: "ERP",
  postingStatus: "POSTED",
  paymentGroupId: null,
};

describe("reviewed HADI unlink history policy", () => {
  it("limits the operation to the five reviewed contracts", () => {
    expect(HADI_UNLINK_CONTRACT_IDS).toEqual([2, 7, 8, 29, 30]);
  });

  it("accepts only the exact legacy allocation identity", () => {
    expect(isReviewedHadiLegacyPayment(payment)).toBe(true);
    expect(isReviewedHadiLegacyPayment({ ...payment, amount: "4999.99" })).toBe(false);
    expect(isReviewedHadiLegacyPayment({ ...payment, voucherId: 8572 })).toBe(false);
    expect(isReviewedHadiLegacyPayment({ ...payment, ledgerRowId: 1888 })).toBe(false);
    expect(isReviewedHadiLegacyPayment({ ...payment, cashAccountId: 440 })).toBe(false);
    expect(isReviewedHadiLegacyPayment({ ...payment, companyId: 1 })).toBe(false);
    expect(isReviewedHadiLegacyPayment({ ...payment, module: "PROPERTIES" })).toBe(false);
    expect(isReviewedHadiLegacyPayment({ ...payment, paymentDate: "2026-06-03" })).toBe(false);
    expect(isReviewedHadiLegacyPayment({ ...payment, postingStatus: "VOID" })).toBe(false);
    expect(isReviewedHadiLegacyPayment({ ...payment, forMonth: 2 })).toBe(false);
    expect(isReviewedHadiLegacyPayment({ ...payment, exchangeRate: "1.01" })).toBe(false);
  });

  it("uses a non-posting status and preserves original payment and voucher identity", () => {
    expect(RENTAL_HISTORY_STATUS).toBe("HISTORICAL");
    expect(historyGroupId(210, 8571)).toBe("UNLINK-HISTORY:210:8571");
    expect(historyGroupId(211, 8571)).not.toBe(historyGroupId(210, 8571));
  });
});
