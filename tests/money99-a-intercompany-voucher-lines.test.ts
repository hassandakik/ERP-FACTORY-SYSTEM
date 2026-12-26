/** Altered journals of a linked receipt are never reversed. */
import { describe, expect, it } from "vitest";

import { verifyLinkedReceiptCorrectionJournals } from "../server/services/intercompany/verifyLinkedReceiptCorrectionJournals";

type Input = Parameters<typeof verifyLinkedReceiptCorrectionJournals>[0];

const line = (ledgerAccountId: number, accountType: string, debit: string, credit: string) => ({
  ledgerAccountId,
  code: `A${ledgerAccountId}`,
  accountType,
  debit,
  credit,
  companyId: 2,
  active: true,
  ledgerOnly: true,
});
const journal = (id: number, total: string, lines: ReturnType<typeof line>[]) => ({
  id,
  total,
  lines,
  companyId: 2,
  date: "2026-12-09",
  available: true,
  sourceModule: "INTERCOMPANY_CONTAINER",
  type: "Journal",
  currency: "USD",
});
const receipt: Input = {
  companyId: 2,
  date: "2026-12-09",
  basis: "git",
  landedCost: "100.00",
  inventoryAccountId: 10,
  gitAccountId: 11,
  receiptVoucherId: 7,
  localVoucherId: 8,
  localVoucherIds: [8],
  localSplit: false,
  localChargeTotal: "20.00",
  charges: [{ kind: "transport", amount: "20.00", creditAccountId: 22 }],
  receipt: journal(7, "100.00", [line(10, "Asset", "100.00", "0.00"), line(11, "Asset", "0.00", "100.00")]),
  local: [journal(8, "20.00", [line(10, "Asset", "20.00", "0.00"), line(22, "Loans", "0.00", "20.00")])],
};
const verified = (over: Partial<Input>) => verifyLinkedReceiptCorrectionJournals({ ...receipt, ...over });

describe("the journals of a linked receipt that may be reversed", () => {
  it("are the receipt's own and its local charges'", () => {
    expect(verified({}).map((row) => row.id)).toEqual([7, 8]);
  });
  it.each<[string, Partial<Input>, string]>([
    ["one account is both inventory and goods in transit", { gitAccountId: 10 }, "Invalid or duplicated"],
    ["the receipt voucher is also a charge voucher", { localVoucherIds: [7] }, "Invalid or duplicated"],
    ["the charges do not add up", { localChargeTotal: "21.00" }, "does not reconcile with the journal"],
    ["the charge journal is missing", { local: [] }, "Missing linked local charge journal"],
    ["split payments do not match the charges", { localSplit: true, local: [] }, "do not match the charge evidence"],
    [
      "a charge journal exists without charges",
      { localChargeTotal: "0.00", charges: [], local: receipt.local },
      "Unexpected linked local charge journal",
    ],
    [
      "a charge is of an unknown kind",
      { charges: [{ kind: "tips", amount: "20.00", creditAccountId: 22 }] },
      "Unsupported local charge evidence",
    ],
  ])("are refused when %s", (_name, over, message) => {
    expect(() => verified(over)).toThrow(message);
  });
});
