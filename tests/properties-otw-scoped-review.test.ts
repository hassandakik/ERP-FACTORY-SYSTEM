import { describe, expect, it } from "vitest";
import type { CutoverBaseline } from "../server/services/intercompany/payment-core/supplierTransferPlan";
import { buildPropertiesOtwScopedReview } from "../server/services/intercompany/historical-otw-conversion/buildPropertiesOtwScopedReview";

const fixture = () => ({
  schemaVersion: "fixture-v1",
  propertiesCompanyId: 13,
  erpCompanyId: 1,
  asOf: "2026-12-08",
  topology: [{ id: 1 }, { id: 12 }, { id: 13 }],
  documents: {
    supplierMasters: [{ id: 140, companyId: 1 }],
    creditAccountIds: [31],
    policies: [{ destinationGitAccountId: 99 }],
    physical: [{ id: 122, grandTotal: "5638609.13", status: "OTW" }],
    lines: [{ line: { poId: 5, quantity: "3", articleCode: "EG001" } }],
    stockAliases: [{ id: 8, aliasCode: "EG001" }],
    pos: [{ id: 5, voucherId: 200 }],
    entries: [{ id: 201, voucherId: 200 }],
  },
  phase2Review: {
    creditReview: [{ companyId: 12, childCreditAccountId: 55, originalParentReceivableAccountId: 31 }],
    supplierReview: [{ sourceSupplierId: 140, signedClosing: "-5814029.86" }],
    parentReview: [{ poId: 5, parentVoucherId: 200 }],
    evidenceDigests: { companyControls: "full" },
  },
  analysis: { closedCompanyIds: [] as number[] },
  controls: [
    {
      companyId: 12,
      ledger: [
        { id: 75, kind: "ledger", historicalBaseClosing: "999.00" },
        { id: 140, kind: "supplier", historicalBaseClosing: "-5814029.86" },
        { id: 55, kind: "ledger", historicalBaseClosing: "100.00" },
        { id: 99, kind: "ledger", historicalBaseClosing: "50.00" },
      ],
      pnl: [{ amount: "35.00" }],
      stock: [{ quantity: "10" }],
      totals: { stockValue: "350.00" },
      closedPeriods: [] as { status: string }[],
    },
  ],
  stockMovements: [{ quantity: "10" }],
});
type TestData = ReturnType<typeof fixture>;
const scope = (data: TestData) => buildPropertiesOtwScopedReview(data as unknown as CutoverBaseline["data"]);

describe("read-only Properties OTW scope evidence", () => {
  it("does not expire a scoped review for an unrelated Factory stock posting or account", () => {
    const data = fixture();
    const baseline = scope(data);
    data.controls[0].stock[0].quantity = "11";
    data.controls[0].totals.stockValue = "385.00";
    data.controls[0].pnl[0].amount = "40.00";
    data.controls[0].ledger[0].historicalBaseClosing = "1000.00";
    data.stockMovements.push({ quantity: "1" });
    data.phase2Review.evidenceDigests.companyControls = "changed-full";
    expect(scope(data)).toEqual(baseline);
    expect(baseline.postingAuthorized).toBe(false);
    expect(baseline.productionActivationAuthorized).toBe(false);
  });

  it.each<[string, (data: TestData) => void]>([
    [
      "freight/landed cost",
      (d) => {
        d.documents.physical[0].grandTotal = "5638610.13";
      },
    ],
    [
      "PO line",
      (d) => {
        d.documents.lines[0].line.quantity = "4";
      },
    ],
    [
      "linked alias",
      (d) => {
        d.documents.stockAliases[0].aliasCode = "EG002";
      },
    ],
    [
      "original journal",
      (d) => {
        d.documents.entries[0].voucherId = 210;
      },
    ],
    [
      "supplier",
      (d) => {
        d.controls[0].ledger[1].historicalBaseClosing = "-5814028.86";
      },
    ],
    [
      "legacy parent credit",
      (d) => {
        d.controls[0].ledger[2].historicalBaseClosing = "110.00";
      },
    ],
    [
      "GIT ledger",
      (d) => {
        d.controls[0].ledger[3].historicalBaseClosing = "51.00";
      },
    ],
    [
      "company topology",
      (d) => {
        d.topology[1].id = 19;
      },
    ],
    [
      "fiscal closure",
      (d) => {
        d.controls[0].closedPeriods.push({ status: "CLOSED" });
      },
    ],
  ])("changes the scope digest when %s changes", (_, change) => {
    const data = fixture();
    const previous = scope(data).digest;
    change(data);
    expect(scope(data).digest).not.toBe(previous);
  });
});
