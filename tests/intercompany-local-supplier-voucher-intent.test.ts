import { describe, expect, it } from "vitest";
import { inferLocalSupplierVoucher, localVoucherAccountId } from "../server/services/intercompany/localSupplierVoucherIntent";
import type { NormalVoucherPolicy } from "../server/services/intercompany/normalVoucherMatching";

const policy: NormalVoucherPolicy = {
  id: 44, relationshipType: "container_trade", sourceCompanyId: 10, destinationCompanyId: 20,
  tradeEnabled: true, sourceReceivableAccountId: 101, destinationPayableAccountId: 202, destinationSupplierId: 303,
};
const mixed = {
  companyId: 20, voucherType: "Payment", paymentAccountType: "ledger", paymentAccountId: 8,
  entries: [{ accountType: "ledger", accountId: 111 }, { accountType: "ledger", accountId: 111 }, { accountType: "supplier", accountId: 303 }],
  policies: [policy], mode: "write" as const, mirrorProvided: false,
};

describe("server-owned local supplier intent", () => {
  it("accepts the ordinary mixed voucher in write and preview without a frontend flag", () => {
    expect(inferLocalSupplierVoucher(mixed)).toBe(true);
    expect(inferLocalSupplierVoucher({ ...mixed, mode: "preview" })).toBe(true);
    expect(inferLocalSupplierVoucher({ ...mixed, voucherType: "Receipt" })).toBe(true);
  });
  it("keeps actual two-company transfers, other companies, and non-supplier ledger targets on their existing paths", () => {
    expect(inferLocalSupplierVoucher({ ...mixed, mirrorProvided: true })).toBe(false);
    expect(inferLocalSupplierVoucher({ ...mixed, companyId: 10 })).toBe(false);
    expect(inferLocalSupplierVoucher({ ...mixed, entries: [{ accountType: "ledger", accountId: 202 }] })).toBe(false);
    expect(inferLocalSupplierVoucher({ ...mixed, entries: [{ accountType: "supplier", accountId: 999 }] })).toBe(false);
  });
  it("preserves single-supplier payment previews for explicitly chosen paired transfers", () => {
    const single = { ...mixed, entries: [{ accountType: "supplier", accountId: 303 }] };
    expect(inferLocalSupplierVoucher(single)).toBe(true);
    expect(inferLocalSupplierVoucher({ ...single, mode: "preview" })).toBe(false);
    expect(inferLocalSupplierVoucher({ ...single, mode: "preview", voucherType: "Receipt" })).toBe(true);
  });
  it("normalizes decimal-string IDs and refuses invalid IDs or unsupported funding targets", () => {
    expect(localVoucherAccountId("303")).toBe(303);
    for (const id of [null, true, 0, -1, "", "1e2", "1.5", " 2", Infinity, {}, "9007199254740992"]) {
      expect(localVoucherAccountId(id)).toBe(0);
    }
    expect(inferLocalSupplierVoucher({ ...mixed, paymentAccountId: "8" })).toBe(true);
    expect(inferLocalSupplierVoucher({ ...mixed, paymentAccountType: "supplier" })).toBe(false);
    expect(inferLocalSupplierVoucher({ ...mixed, paymentAccountId: 0 })).toBe(false);
  });
});
