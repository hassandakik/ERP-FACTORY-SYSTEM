import { expect, it } from "vitest";
import { defined } from "@shared/defined";
import { planPartialReturnLedgerAmendment } from "../server/services/intercompany/partialReturnLedgerAmendmentPlan";
import type { Diagnostic } from "../server/services/intercompany/partialReturnReplayQualification";
const day = "2026-12-28";
function leg(
  id: number,
  voucherId: number,
  companyId: number,
  ledgerAccountId: number | null,
  supplierId: number | null,
  debit: string,
  credit: string,
  voucherDate = day
) {
  return {
    id,
    voucherId,
    companyId,
    ledgerAccountId,
    supplierId,
    debit,
    credit,
    optional: false,
    deletedAt: null,
    reversalOf: null,
    voucherDate,
  };
}
/** Stored as free-form JSON, so it is read without a type. */
const nothingReleased: unknown = { released: "0.00", details: [] };
function fixture(): Diagnostic {
  return {
    companyIds: [1, 2],
    originalPostingDate: day,
    partial: { voucherIds: [16, 17], revisionId: 9, totalCredit: "25.00", inventoryRelief: "30.00" },
    plan: { landedBefore: "110.00", landedAfter: "85.00" },
    financial: {
      originalIds: [12, 11, 10],
      closedPeriods: [] as Diagnostic["financial"]["closedPeriods"],
      payments: [] as Diagnostic["financial"]["payments"],
      revision: {
        rows: [
          {
            id: 8,
            kind: "line_edit",
            state: "completed",
            amountBefore: "100.00",
            amountAfter: "110.00",
            postedVoucherIds: [13, 14],
          },
          {
            id: 9,
            kind: "partial_return",
            state: "completed",
            amountBefore: "110.00",
            amountAfter: "85.00",
            postedVoucherIds: [16, 17],
          },
        ],
        audits: [8, 9].map((id) => ({
          eventKey: "ic-trade-revision:" + id,
          releasedCredit: nothingReleased,
        })),
      },
      ledger: [
        leg(1, 10, 1, 10, null, "100.00", "0"),
        leg(2, 10, 1, null, 20, "0", "100.00"),
        leg(3, 11, 2, 11, null, "100.00", "0"),
        leg(4, 11, 2, null, 21, "0", "100.00"),
        leg(5, 12, 2, 12, null, "110.00", "0"),
        leg(6, 12, 2, 11, null, "0", "110.00"),
        leg(7, 13, 1, 10, null, "10.00", "0"),
        leg(8, 13, 1, null, 20, "0", "10.00"),
        leg(9, 14, 2, 11, null, "10.00", "0"),
        leg(10, 14, 2, null, 21, "0", "10.00"),
        leg(11, 16, 1, null, 20, "25.00", "0", "2026-12-29"),
        leg(12, 16, 1, 10, null, "0", "25.00", "2026-12-29"),
        leg(13, 17, 2, null, 21, "25.00", "0", "2026-12-29"),
        leg(14, 17, 2, 12, null, "0", "30.00", "2026-12-29"),
        leg(15, 17, 2, 13, null, "5.00", "0", "2026-12-29"),
      ],
    },
  } as Diagnostic;
}
it("plans net commercial original restatement and exact same-day revision/return supersession", () => {
  expect(planPartialReturnLedgerAmendment(fixture())).toMatchObject({
    originalVouchers: [
      { voucherId: 10, targetAmount: "85.00" },
      { voucherId: 11, targetAmount: "85.00" },
      { voucherId: 12, targetAmount: "85.00" },
    ],
    supersedeVoucherIds: [13, 14, 16, 17],
    netSourcePayable: "85.00",
    netDestinationPayable: "85.00",
    unchangedCash: true,
    applyAvailable: false,
  });
});
it("rejects a prior revision on a different historical day", () => {
  const d = fixture();
  d.financial.ledger[6].voucherDate = "2026-12-27";
  expect(() => planPartialReturnLedgerAmendment(d)).toThrow("AMENDMENT_HISTORICAL_DATE_MISMATCH");
});
it("rejects missing release evidence or real release", () => {
  const d = fixture();
  d.financial.revision.audits[1].releasedCredit = { released: "1.00", details: [{}] };
  expect(() => planPartialReturnLedgerAmendment(d)).toThrow("AMENDMENT_RELEASED_CREDIT_UNVERIFIED");
  d.financial.revision.audits = [];
  expect(() => planPartialReturnLedgerAmendment(d)).toThrow("AMENDMENT_REVISION_AUDIT_INCOMPLETE");
});
it("rejects altered supplier ledger targets", () => {
  const d = fixture();
  d.financial.ledger[7].supplierId = 99;
  expect(() => planPartialReturnLedgerAmendment(d)).toThrow("Prior net payable does not reconcile");
});

it("qualifies four exact source/destination technical adjustment journals with clearing accounts zero", () => {
  const d = fixture();
  d.financial.revision.rows[0].postedVoucherIds = [13, 18, 19, 14];
  const clearing = [
    leg(7, 13, 1, 50, null, "6.00", "0"),
    leg(8, 13, 1, null, 20, "0", "6.00"),
    leg(16, 13, 1, 50, null, "4.00", "0"),
    leg(17, 13, 1, null, 20, "0", "4.00"),
    leg(18, 18, 1, 10, null, "10.00", "0"),
    leg(19, 18, 1, 51, null, "0", "10.00"),
    leg(20, 19, 1, 52, null, "10.00", "0"),
    leg(21, 19, 1, 50, null, "0", "10.00"),
    leg(22, 19, 1, 51, null, "10.00", "0"),
    leg(23, 19, 1, 52, null, "0", "10.00"),
  ];
  d.financial.ledger = d.financial.ledger.filter((row) => row.voucherId !== 13);
  d.financial.ledger.push(...(clearing as typeof d.financial.ledger));
  expect(planPartialReturnLedgerAmendment(d).supersedeVoucherIds).toEqual([13, 18, 19, 14, 16, 17]);
  defined(
    d.financial.ledger.find((row) => row.id === 21),
    "ledger leg 21"
  ).ledgerAccountId = 555;
  expect(() => planPartialReturnLedgerAmendment(d)).toThrow("AMENDMENT_PRIOR_CLEARING_NOT_ZERO");
});
