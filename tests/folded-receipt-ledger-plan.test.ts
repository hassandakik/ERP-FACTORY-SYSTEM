import { describe, expect, it } from "vitest";
import { planFoldedReceiptLedgerCompaction } from "../server/services/intercompany/foldedReceiptLedgerPlan";

type Input = Parameters<typeof planFoldedReceiptLedgerCompaction>[0];
type Voucher = Input["vouchers"][number];
type Leg = Voucher["legs"][number];
let entryId = 0;
const originalDay = "2026-12-28";
function leg(account: number | null, supplier: number | null, debit: string, credit: string): Leg {
  return { id: ++entryId, ledgerAccountId: account, supplierId: supplier, debit, credit };
}
function voucher(
  id: number,
  companyId: number,
  amount: string,
  sourceType: string,
  legs: Leg[],
  date = originalDay
): Voucher {
  return {
    id,
    companyId,
    amount,
    sourceType,
    legs,
    date,
    type: sourceType.startsWith("ic-container-") ? "Purchase" : "Journal",
    currency: "USD",
    optional: false,
    deleted: false,
    reversalOf: null,
  };
}
function fixture(): Input {
  entryId = 0;
  const returnDay = "2026-12-29";
  return {
    sourceCompanyId: 1,
    destinationCompanyId: 2,
    sourcePurchaseId: 10,
    destinationPurchaseId: 11,
    activeReceiptVoucherId: 12,
    landedCost: "85.00",
    revisions: [
      {
        id: 1,
        kind: "line_edit",
        amountBefore: "100.00",
        amountAfter: "110.00",
        postingDate: originalDay,
        voucherIds: [13, 14, 15, 16],
      },
      {
        id: 2,
        kind: "partial_return",
        amountBefore: "110.00",
        amountAfter: "85.00",
        postingDate: returnDay,
        voucherIds: [17, 18],
      },
      {
        id: 3,
        kind: "line_edit",
        foldedPartialReturnId: 2,
        amountBefore: "110.00",
        amountAfter: "85.00",
        postingDate: returnDay,
        voucherIds: [19],
      },
    ],
    vouchers: [
      voucher(10, 1, "100.00", "ic-container-source-purchase", [
        leg(101, null, "100", "0"),
        leg(null, 201, "0", "100"),
      ]),
      voucher(11, 2, "100.00", "ic-container-destination", [leg(102, null, "100", "0"), leg(null, 202, "0", "100")]),
      voucher(12, 2, "85.00", "ic-phase5-destination-receipt", [leg(103, null, "85", "0"), leg(102, null, "0", "85")]),
      voucher(13, 1, "10.00", "ic-phase3-source-adjustment", [leg(104, null, "10", "0"), leg(null, 201, "0", "10")]),
      voucher(14, 1, "10.00", "ic-phase3-source-sale", [leg(101, null, "10", "0"), leg(105, null, "0", "10")]),
      voucher(15, 1, "20.00", "ic-phase3-source-cost", [
        leg(106, null, "10", "0"),
        leg(104, null, "0", "10"),
        leg(105, null, "10", "0"),
        leg(106, null, "0", "10"),
      ]),
      voucher(16, 2, "10.00", "ic-phase3-destination-git", [leg(102, null, "10", "0"), leg(null, 202, "0", "10")]),
      voucher(
        17,
        1,
        "25.00",
        "ic-partial-return-source",
        [leg(null, 201, "25", "0"), leg(101, null, "0", "25")],
        returnDay
      ),
      voucher(
        18,
        2,
        "30.00",
        "ic-partial-return-destination",
        [leg(null, 202, "25", "0"), leg(103, null, "0", "30"), leg(107, null, "5", "0")],
        returnDay
      ),
      voucher(
        19,
        2,
        "30.00",
        "ic-return-reopen-git",
        [leg(103, null, "30", "0"), leg(102, null, "0", "25"), leg(107, null, "0", "5")],
        returnDay
      ),
    ],
  };
}
describe("folded linked receipt financial consolidation", () => {
  it("proves the return and its transit journal net down both original purchases while the replacement offload stays unchanged", () => {
    expect(planFoldedReceiptLedgerCompaction(fixture())).toEqual({
      originalPurchases: [
        { voucherId: 10, targetAmount: "85.00" },
        { voucherId: 11, targetAmount: "85.00" },
      ],
      activeReceiptVoucherId: 12,
      retireVoucherIds: [13, 14, 15, 16, 17, 18, 19],
      createsVouchers: false,
      changesStock: false,
      applyAvailable: false,
    });
  });
  it("refuses a missing journal or duplicated posting ID", () => {
    const input = fixture();
    input.vouchers.pop();
    expect(() => planFoldedReceiptLedgerCompaction(input)).toThrow("FOLDED_RETURN_VOUCHER_MEMBERSHIP_CHANGED");
    const repeated = fixture();
    repeated.revisions[2].voucherIds = [18];
    expect(() => planFoldedReceiptLedgerCompaction(repeated)).toThrow("FOLDED_RETURN_VOUCHER_MEMBERSHIP_CHANGED");
  });
  it("refuses a wrong supplier or an uncancelled variance, even where debit and credit totals balance", () => {
    const wrongSupplier = fixture();
    wrongSupplier.vouchers[8].legs[0].supplierId = 999;
    expect(() => planFoldedReceiptLedgerCompaction(wrongSupplier)).toThrow("Folded net credit");
    const wrongVariance = fixture();
    wrongVariance.vouchers[9].legs[2].ledgerAccountId = 108;
    expect(() => planFoldedReceiptLedgerCompaction(wrongVariance)).toThrow("FOLDED_RETURN_NONZERO_CLEARING_ACCOUNT");
  });
  it("refuses a mislinked fold or a changed active offload amount", () => {
    const wrongFold = fixture();
    wrongFold.revisions[2].foldedPartialReturnId = 9;
    expect(() => planFoldedReceiptLedgerCompaction(wrongFold)).toThrow("FOLDED_RETURN_REVISION_CHAIN_UNSUPPORTED");
    const wrongReceipt = fixture();
    wrongReceipt.vouchers[2].amount = "84.00";
    wrongReceipt.vouchers[2].legs[0].debit = "84";
    wrongReceipt.vouchers[2].legs[1].credit = "84";
    expect(() => planFoldedReceiptLedgerCompaction(wrongReceipt)).toThrow("Active replacement receipt");
  });
});
