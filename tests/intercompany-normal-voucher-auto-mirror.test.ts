import { describe, expect, it } from "vitest";
import {
  matchNormalIntercompanyVoucher,
  type NormalVoucherPolicy,
} from "../server/services/intercompany/normalVoucherMatching";
import { INTERCOMPANY_CANONICAL_DESTINATIONS } from "../client/src/pages/intercompany/intercompanyLegacyNavigation";

const pair: NormalVoucherPolicy = {
  id: 44,
  relationshipType: "container_trade",
  sourceCompanyId: 10,
  destinationCompanyId: 20,
  tradeEnabled: true,
  sourceReceivableAccountId: 101,
  destinationPayableAccountId: 202,
  destinationSupplierId: 303,
};
function matching(
  companyId: number,
  voucherType: string,
  accountType: string,
  accountId: number,
  overrides: {
    policies?: NormalVoucherPolicy[];
    entries?: { accountType: string; accountId: number }[];
    paymentAccount?: { accountType: string; accountId: number };
  } = {}
) {
  return matchNormalIntercompanyVoucher({
    companyId,
    voucherType,
    paymentAccount: overrides.paymentAccount ?? { accountType: "bank", accountId: 888 },
    entries: overrides.entries ?? [{ accountType, accountId }],
    policies: overrides.policies ?? [pair],
  });
}

// The route interception (offline, draft and unmatched refusals, paired posting) is
// exercised over HTTP in tests/intercompany-normal-voucher-routes-coverage.test.ts and
// the client check, mirror and save in tests/ui/normal-intercompany-voucher.test.tsx.
describe("Phase 6 normal voucher linked-account auto-mirror", () => {
  it("detects destination supplier and payable aliases without doubling liability", () => {
    expect(matching(20, "Payment", "supplier", 303)?.role).toBe("destination-payment");
    expect(matching(20, "Payment", "ledger", 202)?.role).toBe("destination-payment");
  });
  it("detects Properties linked receivable on a normal Receipt", () => {
    expect(matching(10, "Receipt", "ledger", 101)).toEqual({
      relationshipId: 44,
      sourceCompanyId: 10,
      destinationCompanyId: 20,
      role: "source-receipt",
    });
  });
  it("leaves non-linked suppliers and unrelated companies alone", () => {
    expect(matching(20, "Payment", "supplier", 999)).toBeNull();
    expect(matching(10, "Receipt", "ledger", 500)).toBeNull();
    expect(matching(21, "Payment", "supplier", 303)).toBeNull();
    expect(matching(20, "Payment", "supplier", 303, { policies: [] })).toBeNull();
  });
  it("refuses opposite-direction or ambiguous postings", () => {
    expect(() => matching(20, "Receipt", "supplier", 303)).toThrow("Reverse an existing transfer");
    expect(() => matching(10, "Payment", "ledger", 101)).toThrow("Reverse an existing transfer");
    expect(() => matching(20, "Payment", "supplier", 303, { policies: [pair, { ...pair, id: 45 }] })).toThrow(
      "exactly one linked company entry"
    );
  });
  it("requires actual bank/cash and forbids multiple entries in a single mirrored transfer", () => {
    expect(() =>
      matching(20, "Payment", "supplier", 303, {
        paymentAccount: { accountType: "ledger", accountId: 202 },
      })
    ).toThrow("cash or bank account");
    expect(() =>
      matching(20, "Payment", "supplier", 303, {
        entries: [
          { accountType: "supplier", accountId: 303 },
          { accountType: "supplier", accountId: 999 },
        ],
      })
    ).toThrow("exactly one linked company entry");
    expect(() =>
      matching(20, "Payment", "supplier", 303, {
        paymentAccount: { accountType: "supplier", accountId: 777 },
      })
    ).toThrow("actual active cash ledger or bank");
  });
  it("never falls through when the mapped trading relation was disabled", () => {
    expect(() =>
      matching(20, "Payment", "supplier", 303, {
        policies: [{ ...pair, tradeEnabled: false }],
      })
    ).toThrow("disabled");
  });
  it("redirects old intercompany payment links into the normal Payment voucher", () => {
    expect(INTERCOMPANY_CANONICAL_DESTINATIONS.propertiesVouchers).toBe("/properties/vouchers?tab=payment");
    expect(INTERCOMPANY_CANONICAL_DESTINATIONS.erpVouchers).toBe("/vouchers?tab=payment");
  });
});
