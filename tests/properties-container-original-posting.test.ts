import { describe, expect, it } from "vitest";
import {
  CHILD,
  ERP,
  account,
  entry,
  parentProof,
  prepareOtw,
  voucher,
  type HistoricalOtwData,
  type OtwChange,
} from "./helpers/historicalOtwBaseline";

type Request = Parameters<typeof prepareOtw>[1];
/** Hold reasons of the directly owned (30) or subsidiary (31) container after one change. */
const held = (containerId: 30 | 31, change: OtwChange, request: Request = {}, prior: number[] = []) =>
  prepareOtw(change, request, prior).rows.find((row) => row.containerId === containerId)?.heldReasons;
const docs =
  (change: (d: HistoricalOtwData["documents"]) => void): OtwChange =>
  (data) =>
    change(data.documents);
const confirmation = (change: object = {}) => ({
  containerId: 30,
  cost: "100.00",
  evidence: "Original invoice",
  ...change,
});

describe("original transit posting", () => {
  /** Purchases first, then a journal from purchases to goods in transit. */
  const purchaseThenGit = docs((d) => {
    d.entries[0].ledgerAccountId = 61;
    d.voucherRows.push(voucher(55, ERP, "Journal", "GIT-PO-40"));
    d.entries.push(
      entry(ERP, 55, { ledgerAccountId: 60 }, "100.00", "0"),
      entry(ERP, 55, { ledgerAccountId: 61 }, "0", "100.00")
    );
  });
  const both =
    (change: OtwChange): OtwChange =>
    (data) => {
      purchaseThenGit(data);
      change(data);
    };
  it("accepts a purchase with its transit journal, found by number or by marker", () => {
    const git = { mode: "purchase-and-git", purchaseVoucherId: 50, gitVoucherId: 55 };
    expect(prepareOtw(purchaseThenGit).rows[0]).toMatchObject({ capitalization: git, heldReasons: [] });
    const marked = both(
      docs((d) => {
        d.voucherRows[3].voucherNumber = "J-9";
        d.postingMarkers.push({ companyId: ERP, voucherId: 55, sourceType: "perpetual-po-git", sourceId: "40" });
      })
    );
    expect(prepareOtw(marked).rows[0]).toMatchObject({ capitalization: git, heldReasons: [] });
  });
  /** With an inventory cutover on record the periodic basis is closed, so the transit failure itself is shown. */
  const perpetual = docs((d) => (d.inventoryCutovers[0].cutover = "2025-01-01"));
  it.each<[string, OtwChange, string]>([
    ["no purchase voucher", docs((d) => (d.pos[0].voucherId = null)), "Original PO purchase voucher is missing"],
    [
      "a reversed purchase",
      docs((d) => d.voucherRows.push({ ...voucher(56, ERP, "Journal", "R"), reversalOfVoucherId: 50 })),
      "missing, reversed or mismatched",
    ],
    ["an optional purchase", docs((d) => (d.voucherRows[0].optional = true)), "missing, reversed or mismatched"],
    [
      "a later purchase",
      docs((d) => (d.voucherRows[0].effectiveDate = "2026-03-01")),
      "missing, reversed or mismatched",
    ],
    ["another amount", docs((d) => (d.voucherRows[0].totalAmount = "99")), "missing, reversed or mismatched"],
    [
      "a voucher shared by two orders",
      docs((d) => d.pos.push({ ...d.pos[0], id: 46, containerId: 78 })),
      "Original voucher is shared by multiple POs",
    ],
    [
      "a transit journal on top of a direct posting",
      docs((d) => d.voucherRows.push(voucher(55, ERP, "Journal", "GIT-PO-40"))),
      "Direct GIT posting also has a linked GIT journal",
    ],
    [
      "a posting to another account",
      docs((d) => (d.entries[0].ledgerAccountId = 63)),
      "not a verified external payable/GIT posting",
    ],
    [
      "a third line",
      docs((d) => d.entries.push(entry(ERP, 50, { ledgerAccountId: 60 }, "1", "0"))),
      "not a verified external payable/GIT posting",
    ],
    [
      "a missing transit journal",
      docs((d) => (d.entries[0].ledgerAccountId = 61)),
      "Unique existing GIT capitalization journal is required",
    ],
    [
      "a transit journal that is optional",
      both(docs((d) => (d.voucherRows[3].optional = true))),
      "Unique existing GIT capitalization journal is required",
    ],
    [
      "a transit journal of another type",
      both(docs((d) => (d.voucherRows[3].voucherType = "Payment"))),
      "Existing GIT journal does not reconcile",
    ],
    [
      "a transit journal to another account",
      both(docs((d) => (d.entries[7].ledgerAccountId = 63))),
      "Existing GIT journal does not reconcile",
    ],
    ["a line on two accounts", docs((d) => (d.entries[0].bankAccountId = 3)), "only unambiguous single-target lines"],
    [
      "a line with both sides",
      docs((d) => (d.entries[0].creditAmount = "5")),
      "Unsupported original voucher currency or line",
    ],
    ["an empty line", docs((d) => (d.entries[0].debitAmount = null)), "Unsupported original voucher currency or line"],
    [
      "a negative line",
      docs((d) => (d.entries[0].creditAmount = "-5")),
      "Unsupported original voucher currency or line",
    ],
    [
      "a line in euros",
      docs((d) => (d.entries[0].transactionCurrency = "EUR")),
      "Unsupported original voucher currency or line",
    ],
    [
      "another base debit",
      docs((d) => (d.entries[0].baseDebitAmount = "99")),
      "Unsupported original voucher currency or line",
    ],
    [
      "another base credit",
      docs((d) => (d.entries[1].baseCreditAmount = "99")),
      "Unsupported original voucher currency or line",
    ],
  ])("holds %s", (_name, change, reason) => {
    const reasons = held(30, (data) => {
      perpetual(data);
      change(data);
    });
    expect(reasons).toContainEqual(expect.stringContaining(reason));
  });
  it("falls back to the periodic purchase of a company that never capitalized transit", () => {
    const periodic = docs((d) => (d.entries[0].ledgerAccountId = 61));
    expect(prepareOtw(periodic).rows[0]).toMatchObject({
      capitalization: null,
      periodicEvidence: { purchaseVoucherId: 50, purchaseAccountId: 61, supplierCredit: "100.00" },
      heldReasons: [],
    });
    const asset: OtwChange = (data) => {
      periodic(data);
      data.documents.ledgerMasters[1].accountType = "Asset";
    };
    expect(held(30, asset)).toEqual(["periodic-purchases-account-mapping-unavailable"]);
  });
});

describe("subsidiary containers", () => {
  const review =
    (change: Partial<HistoricalOtwData["phase2Review"]["parentReview"][number]>): OtwChange =>
    (data) =>
      void Object.assign(data.phase2Review.parentReview[0], change);
  const noProof = { confirmations: [confirmation(), confirmation({ containerId: 31 })] };
  const proposal = (change: OtwChange) => prepareOtw(change).rows[1].parentProofProposal;
  it.each<[string, OtwChange]>([
    ["no review", (data) => data.phase2Review.parentReview.splice(0, 1)],
    ["a held review", review({ status: "held" })],
    ["another company", review({ companyId: ERP })],
    ["another former parent", review({ originalParentCompanyId: 5 })],
    ["no parent journal", review({ parentVoucherId: null })],
    ["no receivable account", review({ parentReceivableAccountId: null })],
    ["no candidate", review({ candidates: [] })],
    [
      "a candidate without container evidence",
      review({ candidates: [{ voucherId: 52, receivableAccountId: 63, recorded: true, containerEvidence: false }] }),
    ],
    ["another landed cost", review({ landed: "99.00" })],
    ["a parent journal that no longer agrees", docs((d) => (d.voucherRows[2].totalAmount = "99.00"))],
    [
      "a correction review without a container number",
      review({ localCorrectionReviewRequired: true, containerNumber: null }),
    ],
    ["a correction review without journals", review({ localCorrectionReviewRequired: true })],
  ])("proposes no parent proof for %s", (_name, change) => {
    expect(proposal(change)).toBeNull();
  });
  it("applies one explicit review to every matched parent journal", () => {
    const matched = prepareOtw(undefined, { ...noProof, matchedParentEvidenceReview: " Reviewed by the owner " });
    expect(matched.rows[1].confirmation).toMatchObject({
      parentProof: { ...parentProof, evidence: "Reviewed by the owner" },
    });
    expect(matched.rows[1].heldReasons).toEqual([]);
  });
  it("holds a subsidiary without a purchase basis and a parent journal used twice", () => {
    expect(
      held(
        31,
        docs((d) => (d.inventoryCutovers[1].cutover = "2025-01-01"))
      )
    ).toEqual(["original-accounting-basis-unresolved"]);
    const marked = docs((d) =>
      d.postingMarkers.push({ companyId: CHILD, voucherId: 1, sourceType: "perpetual-po-git", sourceId: "41" })
    );
    expect(held(31, marked)).toEqual(["original-accounting-basis-unresolved"]);
    expect(
      held(
        31,
        docs((d) => (d.physical[1].companyId = null))
      )
    ).toContain("unsupported-original-po-accounting");
  });

  /** The child first owed the supplier and a freight account; two journals moved both to the parent. */
  const corrected: OtwChange = (data) => {
    const d = data.documents;
    d.ledgerMasters.push(account(64, ERP, "FREIGHT", "Liability"));
    Object.assign(d.pos[1], { freightPaidBy: "parent", freightParentAccountId: 64 });
    const [first, second] = [voucher(56, CHILD, "Journal", "FIX-1"), voucher(57, CHILD, "Journal", "FIX-2", "10.00")];
    d.voucherRows.push({ ...first, description: "Move CONT31" }, second);
    d.entries = [
      ...d.entries.filter((e) => e.voucherId === 50),
      entry(CHILD, 51, { ledgerAccountId: 70 }, "100.00", "0"),
      entry(CHILD, 51, { supplierId: 7 }, "0", "100.00"),
      entry(ERP, 52, { ledgerAccountId: 63 }, "100.00", "0"),
      entry(ERP, 52, { supplierId: 7 }, "0", "90.00"),
      entry(ERP, 52, { ledgerAccountId: 64 }, "0", "10.00"),
    ];
    review({ localCorrectionReviewRequired: true })(data);
  };
  it("refuses a correction chain other than the one on record", () => {
    const chain = { ...parentProof, localCorrectionVoucherIds: [56, 57] };
    const confirmations = [confirmation(), confirmation({ containerId: 31, parentProof: chain })];
    expect(held(31, corrected, { confirmations })).toEqual([
      "Reviewed local correction journals must match the unique original container-specific correction chain",
    ]);
  });
});
