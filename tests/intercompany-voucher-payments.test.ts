import { describe, expect, it } from "vitest";
import {
  canAccessPairedCash,
  type PaymentMemberRole,
} from "../server/services/intercompany/pairedPaymentAuthorization";
import {
  canOpenIntercompanyVoucherTransfer,
  intercompanyVoucherDetailPath,
} from "../client/src/pages/vouchers/intercompanyTransferPolicy";
import { INTERCOMPANY_VOUCHER_EN } from "../client/src/i18n/intercompanyVoucherTranslations";
import { MoneyDecimal } from "../server/lib/money";
import {
  paymentBaseAmount,
  exactManualAllocation,
  oldestAvailableCredits,
} from "../server/services/intercompany/payment-core/paymentMoney";

const pair = { sourceCompanyId: 10, destinationCompanyId: 20 };
const memberships: PaymentMemberRole[] = [
  { companyId: 10, role: "Owner" },
  { companyId: 20, role: "Admin" },
];
const actor = (initiatingCompanyId = 10, actorRole = "Owner") => ({
  initiatingCompanyId,
  actorUserId: "owner-test",
  actorRole,
});

// The voucher screens, mirrored save, history and reversal are exercised in
// tests/ui/normal-intercompany-voucher.test.tsx; the paired posting, replay, duplicate
// transfer reference and edit lock over HTTP in
// tests/intercompany-normal-voucher-routes-coverage.test.ts.
describe("Phase 6 — normal Vouchers intercompany payment isolation", () => {
  it("allows paired cash only with verified finance roles in both Properties and ERP", () => {
    expect(canAccessPairedCash(pair, actor(), memberships)).toBe(true);
    expect(canAccessPairedCash(pair, actor(20, "Admin"), memberships)).toBe(true);
    expect(
      canAccessPairedCash(pair, actor(10, "Developer"), [
        { companyId: 10, role: "Developer" },
        { companyId: 20, role: "Developer" },
      ])
    ).toBe(true);
  });

  it("refuses one-sided finance access and cross-pair bank posting", () => {
    expect(canAccessPairedCash(pair, actor(), memberships.slice(0, 1))).toBe(false);
    expect(canAccessPairedCash(pair, actor(), memberships.slice(1))).toBe(false);
    expect(canAccessPairedCash(pair, actor(30), memberships)).toBe(false);
    expect(canAccessPairedCash(pair, actor(10, "Admin"), memberships)).toBe(false);
    expect(canAccessPairedCash(pair, actor(10, "View Only"), memberships)).toBe(false);
    expect(canAccessPairedCash(pair, actor(20, "Worker"), memberships)).toBe(false);
    expect(
      canAccessPairedCash(pair, actor(20, "Admin"), [
        { companyId: 10, role: "Admin" },
        { companyId: 20, role: "Admin" },
      ])
    ).toBe(false);
    expect(
      canAccessPairedCash(pair, actor(20, "Admin"), [
        { companyId: 10, role: "Owner" },
        { companyId: 20, role: "View Only" },
      ])
    ).toBe(false);
  });

  it("exposes the transfer only to finance-capable Properties/ERP users, never POS or read-only", () => {
    expect(canOpenIntercompanyVoucherTransfer({ companyType: "properties", role: "Owner" }, false, false)).toBe(true);
    expect(canOpenIntercompanyVoucherTransfer({ companyType: "properties", role: "Developer" }, false, false)).toBe(
      true
    );
    expect(canOpenIntercompanyVoucherTransfer({ companyType: "properties", role: "Admin" }, false, false)).toBe(false);
    expect(canOpenIntercompanyVoucherTransfer({ companyType: "erp", role: "Admin" }, false, false)).toBe(true);
    expect(canOpenIntercompanyVoucherTransfer({ companyType: "erp", role: "Owner" }, false, false)).toBe(true);
    expect(canOpenIntercompanyVoucherTransfer({ companyType: "erp", role: "View Only" }, false, false)).toBe(false);
    expect(canOpenIntercompanyVoucherTransfer({ companyType: "erp", role: "Owner" }, true, false)).toBe(false);
    expect(canOpenIntercompanyVoucherTransfer({ companyType: "erp", role: "Owner" }, false, true)).toBe(false);
    for (const companyType of ["factory", "factory_v2", "retail", "supplier_partner"]) {
      expect(canOpenIntercompanyVoucherTransfer({ companyType, role: "Owner" }, false, false)).toBe(false);
    }
  });

  it("links only to the actual signed-in company's own posted voucher", () => {
    expect(intercompanyVoucherDetailPath("properties", 10, 20, 10, 51, 62)).toBe("/properties/voucher-detail/51");
    expect(intercompanyVoucherDetailPath("erp", 10, 20, 20, 51, 62)).toBe("/voucher-detail/62");
    expect(intercompanyVoucherDetailPath("erp", 10, 20, 10, 51, 62)).toBeNull();
    expect(intercompanyVoucherDetailPath("properties", 10, 20, 20, 51, 62)).toBeNull();
    expect(intercompanyVoucherDetailPath("erp", 10, 20, 20, 51, 0)).toBeNull();
  });

  it("preserves historical rates, partial PO allocations and unapplied credits", () => {
    expect(paymentBaseAmount("USD", "100.00", "1").toFixed(2)).toBe("100.00");
    expect(paymentBaseAmount("CFA", "60500.00", "605").toFixed(2)).toBe("100.00");
    exactManualAllocation(
      new MoneyDecimal("100"),
      [new MoneyDecimal("35.00"), new MoneyDecimal("20.00")],
      [new MoneyDecimal("40"), new MoneyDecimal("80")]
    );
    expect(() =>
      exactManualAllocation(new MoneyDecimal("50"), [new MoneyDecimal("41.00")], [new MoneyDecimal("40")])
    ).toThrow();
    expect(
      oldestAvailableCredits(
        [
          { id: 4, available: new MoneyDecimal("10") },
          { id: 9, available: new MoneyDecimal("20") },
        ],
        new MoneyDecimal("15")
      ).map((x) => x.amount.toFixed(2))
    ).toEqual(["10.00", "5.00"]);
  });
  it("explains the supplier payment distinction and the single-posting guarantee", () => {
    expect(INTERCOMPANY_VOUCHER_EN.supplierExplanation).toContain("Normal supplier payments");
    expect(INTERCOMPANY_VOUCHER_EN.transferSafety).toContain("cannot be posted twice");
  });
});
