import { describe, expect, it } from "vitest";
import { nonzeroPoImportEntries } from "../server/services/import/poImportPostingEntries";

describe("PO import ledger entries", () => {
  const zeroDebit = { ledgerAccountId: 10, debitAmount: "0.00", creditAmount: "0" };
  const zeroCredit = { supplierId: 20, debitAmount: "0", creditAmount: "0.00" };
  const freightDebit = { ledgerAccountId: 10, debitAmount: "10.00", creditAmount: "0" };
  const freightCredit = { ledgerAccountId: 30, debitAmount: "0", creditAmount: "10.00" };

  it("omits both empty legs while retaining a balanced freight posting", () => {
    expect(nonzeroPoImportEntries([zeroDebit, zeroCredit, freightDebit, freightCredit])).toEqual([
      freightDebit,
      freightCredit,
    ]);
  });

  it("writes no ledger lines for a completely zero-valued order", () => {
    expect(nonzeroPoImportEntries([zeroDebit, zeroCredit])).toEqual([]);
    expect(nonzeroPoImportEntries([{ debitAmount: "-0.00", creditAmount: "0.00" }])).toEqual([]);
  });

  it("does not hide invalid negative amounts or remove actual goods postings", () => {
    const negative = { debitAmount: "-1.00", creditAmount: "0" };
    expect(nonzeroPoImportEntries([freightDebit, freightCredit, negative])).toEqual([
      freightDebit,
      freightCredit,
      negative,
    ]);
  });
});
