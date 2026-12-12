import { describe, expect, it } from "vitest";
import { auditDigest, exactAmount, historicalParentLinks, supplierIdentityCandidates, validateSupplierMappings, validCutoverDate } from "../server/services/intercompany/payment-core/cutoverAuditCore";

const source = { id: 1, companyId: 10, code: "EURO", name: "Euro Gulf", taxId: "A", active: true, deleted: false };
const target = { ...source, id: 2, companyId: 20 };

describe("Properties cutover audit controls", () => {
  it("hashes equivalent object keys consistently, binds array order, and detects changed money", () => {
    expect(auditDigest({ a: "1.00", b: [1, 2] })).toBe(auditDigest({ b: [1, 2], a: "1.00" }));
    expect(auditDigest({ a: "1.00" })).not.toBe(auditDigest({ a: "1.01" }));
    expect(auditDigest([1, 2])).not.toBe(auditDigest([2, 1]));
    expect(() => auditDigest(undefined)).toThrow();
  });

  it("uses signed exact arithmetic and rejects invalid amounts/dates", () => {
    expect(exactAmount("-30000.00").plus(exactAmount("-5000.00")).toFixed(2)).toBe("-35000.00");
    expect(exactAmount("900719925474099.01").minus(exactAmount("900719925474099.00")).toFixed(2)).toBe("0.01");
    expect(() => exactAmount("NaN")).toThrow();
    expect(validCutoverDate("2026-02-30")).toBe(false);
    expect(validCutoverDate("2026-12-07")).toBe(true);
  });

  it("does not automatically merge even exact names or tax IDs", () => {
    expect(supplierIdentityCandidates(source, [target])).toEqual([{ supplierId: 2, reason: "tax-id-candidate", conflictingTaxIds: false }]);
    expect(validateSupplierMappings([source], [target], []).unresolvedSourceSupplierIds).toEqual([1]);
  });

  it("rejects duplicate, unverified, internal, and wrong-target mappings", () => {
    const approved = { sourceSupplierId: 1, action: "merge" as const, targetSupplierId: 2, evidence: "Reviewed supplier registration" };
    expect(validateSupplierMappings([source], [target], [approved]).unresolvedSourceSupplierIds).toEqual([]);
    expect(() => validateSupplierMappings([source], [target], [approved, approved])).toThrow();
    expect(() => validateSupplierMappings([source], [target], [{ ...approved, evidence: "" }])).toThrow();
    expect(() => validateSupplierMappings([source], [target], [{ ...approved, targetSupplierId: 999 }])).toThrow();
    expect(() => validateSupplierMappings([source], [target], [approved], [1])).toThrow();
    expect(() => validateSupplierMappings([source], [{ ...target, taxId: "B" }], [approved])).toThrow();
    expect(validateSupplierMappings([source], [target], [{ ...approved, action: "hold", targetSupplierId: null }], [1]).heldSourceSupplierIds).toEqual([1]);
  });

  it("binds the old parent by durable identity without using current topology", () => {
    const po = { id: 5, companyId: 10, poNumber: "PO-1", voucherId: 99 };
    const marker = { companyId: 30, voucherId: 7, sourceType: "po-import", sourceId: "10:PO-1:parent-intercompany", idempotencyKey: "infra:po-import:10:PO-1:parent-intercompany" };
    const voucher = { id: 7, companyId: 30, voucherType: "Journal", optional: false, deletedAt: null };
    const local = { id: 99, companyId: 10, voucherType: "Purchase", optional: false, deletedAt: null };
    expect(historicalParentLinks([po], [marker], [voucher, local])[0]).toMatchObject({ status: "recorded", originalParentCompanyId: 30, parentVoucherId: 7 });
    expect(historicalParentLinks([po], [marker, { ...marker, voucherId: 8 }], [voucher, local])[0].status).toBe("ambiguous-or-invalid");
    expect(historicalParentLinks([po], [marker], [{ ...voucher, companyId: 20 }, local])[0].parentVoucherId).toBeNull();
    expect(historicalParentLinks([po, { ...po, id: 6 }], [marker], [voucher, local])[0].parentVoucherId).toBeNull();
    expect(historicalParentLinks([po], [marker], [voucher])[0].parentVoucherId).toBeNull();
  });
});
