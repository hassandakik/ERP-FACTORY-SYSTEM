import { describe, expect, it } from "vitest";
import { erpNetPositionPartyOptions } from "../server/services/accounting/erpNetPositionPartyOptions";

describe("canonical ERP net-position party options", () => {
  it("includes posted suppliers, customers, employees and banks for ordinary ERP reports", () => {
    const options = erpNetPositionPartyOptions("live", "2026-11-27", false);
    expect(options).toEqual({
      asOf: "2026-11-27",
      customers: true,
      suppliers: true,
      factorySuppliers: false,
      employees: "erp",
      codes: "erp",
      payrollCurrentBalanceMemo: true,
      banks: true,
      missingAccounts: false,
    });
    expect(erpNetPositionPartyOptions("excel", "2026-11-27", false)).toEqual(options);
  });

  it("excludes supplier-partner customers consistently while retaining supplier liabilities", () => {
    for (const report of ["live", "historical", "excel"] as const) {
      expect(erpNetPositionPartyOptions(report, null, true)).toMatchObject({
        asOf: null,
        customers: false,
        suppliers: true,
      });
    }
  });

  it("preserves the historical payroll memo profile and does not share mutable options", () => {
    const historical = erpNetPositionPartyOptions("historical", "2026-11-27", false);
    expect(historical).not.toHaveProperty("payrollCurrentBalanceMemo");
    historical.customers = false;
    expect(erpNetPositionPartyOptions("historical", "2026-11-27", false).customers).toBe(true);
  });
});
