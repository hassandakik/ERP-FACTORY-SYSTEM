import { describe, expect, it } from "vitest";
import { globalLedgerAccountKey, isGlobalLedgerCompanyType, parseGlobalLedgerAccountKey } from "../../shared/globalLedgerPolicy";

describe("Global Ledger company isolation", () => {
  it("permits ERP, Properties and Supplier Partner only", () => {
    for (const type of ["erp", "properties", "supplier_partner"]) expect(isGlobalLedgerCompanyType(type)).toBe(true);
    for (const type of ["factory", "factory_v2", "retail", null, undefined, "unknown"]) expect(isGlobalLedgerCompanyType(type)).toBe(false);
  });
  it("accepts only canonical positive integer company and account identifiers", () => {
    expect(parseGlobalLedgerAccountKey("1:fixed-asset:42")).toEqual({ companyId: 1, type: "fixedAsset", accountId: 42, key: "1:fixedAsset:42" });
    for (const key of ["01:ledger:42", "1:unknown:42", "1:ledger:0", "1:ledger:2147483648", "1:ledger:42:extra", "1:ledger:42\n", null]) {
      expect(parseGlobalLedgerAccountKey(key)).toBeNull();
    }
  });
  it("distinguishes the same account identifiers in different companies and account types", () => {
    expect(globalLedgerAccountKey(1, "ledger", 42)).not.toBe(globalLedgerAccountKey(2, "ledger", 42));
    expect(globalLedgerAccountKey(1, "ledger", 42)).not.toBe(globalLedgerAccountKey(1, "supplier", 42));
  });
});
