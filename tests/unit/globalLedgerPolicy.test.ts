import { describe, expect, it } from "vitest";
import { globalLedgerAccountKey, isGlobalLedgerCompanyType } from "../../shared/globalLedgerPolicy";

describe("Global Ledger company isolation", () => {
  it("permits ERP, Properties and Supplier Partner only", () => {
    for (const type of ["erp", "properties", "supplier_partner"]) expect(isGlobalLedgerCompanyType(type)).toBe(true);
    for (const type of ["factory", "factory_v2", "retail", null, undefined, "unknown"]) expect(isGlobalLedgerCompanyType(type)).toBe(false);
  });
  it("distinguishes the same account identifiers in different companies and account types", () => {
    expect(globalLedgerAccountKey(1, "ledger", 42)).not.toBe(globalLedgerAccountKey(2, "ledger", 42));
    expect(globalLedgerAccountKey(1, "ledger", 42)).not.toBe(globalLedgerAccountKey(1, "supplier", 42));
  });
});
