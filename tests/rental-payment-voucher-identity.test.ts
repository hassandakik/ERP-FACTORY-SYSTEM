import { describe, expect, it } from "vitest";
import {
  legacyRentalPaymentVoucherSuffix,
  rentalPaymentGroupIdentity,
  rentalPaymentVoucherSuffix,
} from "../server/services/rental/rentalPostingIdentity";
import { recognitionVoucherNumber } from "../server/services/rental/rentalPaymentDeletionServiceHelpers";
import { defined } from "@shared/defined";

describe("rental payment voucher identity", () => {
  const financialPayload = { amount: "5000", paymentDate: "2026-12-01", currency: "USD" };
  const base = { companyId: 13, module: "PROPERTIES" as const, contractId: 8, requestId: "test", financialPayload };
  const group = (changes: Partial<typeof base> = {}) =>
    defined(rentalPaymentGroupIdentity({ ...base, ...changes }).groupId, "changes }).groupId");
  const date = "2026-12-01";

  it("separates equal financial payloads by contract, company and request scope", () => {
    const groups = [group(), group({ contractId: 30 }), group({ companyId: 14 }), group({ requestId: "another" })];
    expect(new Set(groups.map(legacyRentalPaymentVoucherSuffix)).size).toBe(1);
    expect(new Set(groups.map(rentalPaymentVoucherSuffix)).size).toBe(groups.length);
    expect(rentalPaymentVoucherSuffix(group())).toBe(rentalPaymentVoucherSuffix(group()));
    for (const id of groups) {
      expect(rentalPaymentVoucherSuffix(id)).toMatch(/^[0-9a-f]{32}-[0-9a-f]{20}$/);
      expect(`ADV-REC-20261201-${rentalPaymentVoucherSuffix(id)}`.length).toBeLessThanOrEqual(100);
    }
  });

  it("uses the complete PG2 group identity, without renumbering historical vouchers", () => {
    for (const id of [
      "PG2-11111111111111111111111111111111-aaaaaaaaaaaaaaaaaaaa",
      "PG2-22222222222222222222222222222222-bbbbbbbbbbbbbbbbbbbb",
    ]) {
      expect(rentalPaymentVoucherSuffix(id)).toBe(id.slice(4));
      expect(legacyRentalPaymentVoucherSuffix(id)).toBe(id.slice(-20));
    }
  });

  it("resolves new and historical recognition numbers from the actual linked cash voucher", () => {
    const id = group();
    for (const suffix of [rentalPaymentVoucherSuffix(id), legacyRentalPaymentVoucherSuffix(id)]) {
      expect(recognitionVoucherNumber(date, id, `RENT-20261201-${suffix}`)).toBe(`ADV-REC-20261201-${suffix}`);
    }
    expect(
      recognitionVoucherNumber(date, id, `RENT-20261201-${rentalPaymentVoucherSuffix(group({ contractId: 30 }))}`)
    ).toBeNull();
    expect(recognitionVoucherNumber(date, id, "RENT-20261201-unrelated")).toBeNull();
    expect(recognitionVoucherNumber(date, id, "")).toBeNull();
  });

  it("retains pre-PG2 numbering", () => {
    const id = "PG-123-abcdef";
    expect(rentalPaymentVoucherSuffix(id)).toBe("abcdef");
    expect(recognitionVoucherNumber(date, id, "RENT-20261201-abcdef")).toBe("ADV-REC-20261201-abcdef");
  });
});
