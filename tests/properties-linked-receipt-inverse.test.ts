import { describe, expect, it } from "vitest";
import {
  planLinkedReceiptInverse,
  type LinkedReceiptInverseFacts,
} from "../server/services/intercompany/planLinkedReceiptInverse";

function journal(id: number, amount: string) {
  return {
    id,
    companyId: 1,
    active: true,
    verifiedSourceAndOpposingAccounts: true,
    hasLaterCorrection: false,
    lines: [
      { companyId: 1, ledgerAccountId: 5, debit: amount, credit: "0" },
      { companyId: 1, ledgerAccountId: 9, debit: "0", credit: amount },
    ],
  };
}

const item = {
  stockItemId: 32,
  receiptId: 1,
  companyId: 1,
  locationId: 8,
  latestMovementId: 53,
  originalMovementId: 53,
  hasDownstreamReference: false,
  hasUnresolvedLegacyMovement: false,
  beforeImageVerified: true,
  quantity: "647",
  value: "80920.86",
  beforeQuantity: "4",
  beforeValue: "400.00",
  currentQuantity: "651",
  currentValue: "81320.86",
};

const base: LinkedReceiptInverseFacts = {
  companyId: 1,
  destinationCompanyId: 1,
  locationId: 8,
  activeReceiptId: 1,
  expectedReceiptId: 1,
  alreadyReversed: false,
  periodOpen: true,
  actualPaymentNotReversed: true,
  basis: "historical-periodic",
  landedCost: "60920.86",
  localCharges: "20000.00",
  receiptJournal: null,
  localJournal: journal(18165, "20000.00"),
  items: [item],
};

describe("linked receipt inverse arithmetic (verified-facts fixtures)", () => {
  it("keeps the exact stock value and reverses only the local journal for periodic stock", () => {
    expect(planLinkedReceiptInverse(base)).toEqual({
      stock: [
        { stockItemId: 32, movementId: 53, quantity: "647", value: "80920.86" },
      ],
      receipt: null,
      charges: {
        originalVoucherId: 18165,
        lines: [
          { ledgerAccountId: 5, debit: "0", credit: "20000.00" },
          { ledgerAccountId: 9, debit: "20000.00", credit: "0" },
        ],
      },
    });
  });
  it("includes the separately proven GIT journal where applicable", () => {
    expect(
      planLinkedReceiptInverse({
        ...base,
        basis: "git",
        receiptJournal: journal(18166, "60920.86"),
      }).receipt?.originalVoucherId,
    ).toBe(18166);
  });
  it.each([
    ["tenant", { companyId: 2 }],
    ["stale receipt", { activeReceiptId: 2 }],
    ["replay", { alreadyReversed: true }],
    ["fiscal lock", { periodOpen: false }],
    ["unreviewed cash", { actualPaymentNotReversed: false }],
    [
      "fabricated periodic journal",
      { receiptJournal: journal(18166, "60920.86") },
    ],
    ["one cent wrong journal", { localJournal: journal(18165, "19999.99") }],
    ["one cent wrong landed total", { landedCost: "60920.85" }],
    ["later movement", { items: [{ ...item, latestMovementId: 56 }] }],
    [
      "explicit downstream use",
      { items: [{ ...item, hasDownstreamReference: true }] },
    ],
    [
      "unresolved legacy movement",
      { items: [{ ...item, hasUnresolvedLegacyMovement: true }] },
    ],
    [
      "unverified before-image",
      { items: [{ ...item, beforeImageVerified: false }] },
    ],
    [
      "one cent wrong post-image",
      { items: [{ ...item, currentValue: "81320.85" }] },
    ],
    ["duplicated source row", { items: [item, { ...item }] }],
  ] satisfies [string, Partial<LinkedReceiptInverseFacts>][])(
    "holds %s",
    (_name, change) => {
      expect(() => planLinkedReceiptInverse({ ...base, ...change })).toThrow();
    },
  );
});
