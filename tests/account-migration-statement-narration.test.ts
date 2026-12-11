import { describe, expect, it } from "vitest";
import { presentAccountMigrationStatementRow } from "../server/lib/accountMigrationStatementNarration";

describe("account migration statement narration", () => {
  const migration = {
    voucherNumber: "AM-0123abcd-123",
    voucherDescription:
      "Account migration from LUBUMBASHI: Account migration from PROPERTIES: Account migration from LUBUMBASHI: JOURNAL-1769082585631",
    narration:
      "Moved from AM-abcdef12-11 - Returned from AM-abcdef12-12 - Moved from JOURNAL-1769082585631 - Cash received for property",
    debitAmount: "35000",
    creditAmount: "0",
    voucherId: 1,
    entryId: 2,
  };

  it("shows the original line narration through repeated migrations without changing accounting data", () => {
    const projected = presentAccountMigrationStatementRow(migration);
    expect(projected).toEqual({
      ...migration,
      voucherDescription: "Cash received for property",
      narration: "Cash received for property",
    });
    expect(migration.voucherDescription).toContain("Account migration from");
    expect(presentAccountMigrationStatementRow(projected)).toEqual(projected);
  });

  it("falls back to original description when no line narration was recorded", () => {
    const row = {
      ...migration,
      voucherDescription: "Account migration return from PROPERTIES: Account migration from LUBUMBASHI: OPENING CASH BALANCE",
      narration: "Returned from AM-abcdef12-11 - Moved from JOURNAL-123",
    };
    expect(presentAccountMigrationStatementRow(row).narration).toBe("OPENING CASH BALANCE");
  });

  it("retains the original voucher reference when no business narration exists", () => {
    const row = { ...migration, narration: "Moved from JOURNAL-1769082585631" };
    expect(presentAccountMigrationStatementRow(row).voucherDescription).toBe("JOURNAL-1769082585631");
  });

  it("preserves aggregated business narrations and omits provenance-only lines", () => {
    const row = {
      ...migration,
      narration: "Moved from PAYMENT-1 - First | Moved from PAYMENT-1 | Moved from PAYMENT-1 - Second",
    };
    expect(presentAccountMigrationStatementRow(row).narration).toBe("First | Second");
  });

  it("does not change non-migration vouchers or actual clearing narrations", () => {
    const ordinary = {
      ...migration,
      voucherNumber: "PAYMENT-123",
      voucherDescription: "Cash payment",
      narration: "Moved from warehouse - cash",
    };
    expect(presentAccountMigrationStatementRow(ordinary)).toBe(ordinary);
    const clearing = { ...migration, narration: "Account migration clearing for PAYMENT-123" };
    expect(presentAccountMigrationStatementRow(clearing)).toBe(clearing);
  });
});
