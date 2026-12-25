/** Moving open purchases to the parent company: an incomplete, repeated or changed record stops the move. */
import { describe, expect, it } from "vitest";

import { selectedTransferRows } from "../server/services/intercompany/payment-core/applySupplierTransferRehearsalSteps";
import { collectAuditPartitions } from "../server/services/intercompany/payment-core/collectAuditPartitions";
import { supplierIdentityCandidates } from "../server/services/intercompany/payment-core/cutoverAuditCore";
import { assertHistoricalPairBridge } from "../server/services/intercompany/payment-core/historicalGroupBridge";
import { holdHistoricalGroupConflicts } from "../server/services/intercompany/payment-core/historicalOtwGroupConflicts";
import { assertHistoricalOtwControls } from "../server/services/intercompany/payment-core/historicalOtwPostChecks";
import { assertCompleteOtwRow } from "../server/services/intercompany/payment-core/historicalOtwRowChecks";
import { buildPhase2SupplierReview } from "../server/services/intercompany/payment-core/phase2ReviewEvidence";
import { assertPropertiesCutoverConsolidation } from "../server/services/intercompany/payment-core/propertiesCutoverConsolidation";
import { buildPropertiesCutoverWorkpaper } from "../server/services/intercompany/payment-core/propertiesCutoverWorkpaper";
import { assertProtectedContainerHistory } from "../server/services/intercompany/payment-core/protectedContainerHistory";
import { verifyOtwPoReferenceScope } from "../server/services/intercompany/payment-core/verifyOtwPoReferenceScope";

describe("moving open purchases to the parent company", () => {
  it("transfers only distinct suppliers that are not held", () => {
    const row = (sourceSupplierId: number, heldReasons: string[]) => ({ sourceSupplierId, heldReasons, mapping: {} });
    const plan = { data: { rows: [row(1, []), row(2, ["name differs"])] } } as object;
    const select = (ids: number[]) => () =>
      selectedTransferRows(plan as Parameters<typeof selectedTransferRows>[0], ids);
    expect(select([1])().wanted).toEqual([1]);
    expect(select([1, 1])).toThrow("Choose 1–100 distinct suppliers");
    expect(select([1, 2])).toThrow("Selected suppliers include held/unverified records");
  });

  it("refuses an incomplete container, a repeated purchase, a changed history and invalid page sizes", async () => {
    const row = { cost: null, originalPoIds: [1] } as object as Parameters<typeof assertCompleteOtwRow>[0];
    expect(() => assertCompleteOtwRow(row)).toThrow("Incomplete OTW plan");
    const po = { id: 1, companyId: 2, containerId: 3 };
    const scope = { original: [po, po], enrolledCompanyIds: [2], retainedCompanyIds: [], selectedContainerIds: [3] };
    expect(() => verifyOtwPoReferenceScope({ ...scope, convertedPoIds: [], archivedPoIds: [] })).toThrow(
      "Original PO review has duplicate references"
    );
    type History = Parameters<typeof assertProtectedContainerHistory>[0];
    expect(() => assertProtectedContainerHistory([], [{ companyId: 1 }] as object as History)).toThrow(
      "entire OTW cutover must roll back"
    );
    await expect(
      collectAuditPartitions(
        "x",
        async () => [],
        () => 1,
        0
      )
    ).rejects.toThrow("Invalid audit partition bounds");
  });

  it("journals that two containers claim hold both", () => {
    const row = () => ({
      ...{ stock: [], sourcePoNumber: null, heldReasons: [] as string[] },
      periodicEvidence: { mode: "legacy-subsidiary-periodic", localCorrectionVoucherIds: [5], parentVoucherId: 9 },
    });
    const rows = [row(), row()];
    type Args = Parameters<typeof holdHistoricalGroupConflicts>;
    holdHistoricalGroupConflicts({} as Args[0], 10, rows as object as Args[2], false);
    const both = ["shared-historical-correction-journal", "shared-original-parent-journal"];
    expect(rows.map((held) => held.heldReasons)).toEqual([both, both]);
  });

  it("company totals and account openings stay as they were", () => {
    const control = (openingNet: string, masterOpening: string) => ({
      ...{ companyId: 1, stock: [], totals: { closingNet: "0.00", openingNet, pnlByClass: {} } },
      ledger: [{ kind: "ledger", id: 4, historicalBaseClosing: "5.00", masterOpening }],
    });
    const compare = (after: object) => () => {
      type Controls = Parameters<typeof assertHistoricalOtwControls>[0];
      const as = (value: object) => [value] as object as Controls;
      assertHistoricalOtwControls(as(control("0.00", "1.00")), as(after), []);
    };
    expect(compare(control("0.00", "1.00"))).not.toThrow();
    expect(compare(control("1.00", "1.00"))).toThrow("changed inventory, trial balance, opening or net P&L");
    expect(compare(control("0.00", "2.00"))).toThrow("Unexpected account or opening change: 1:ledger:4");
  });

  it("a resale that moved another amount than its container is refused", () => {
    const pair = {
      ...{ companyId: 7, landed: "25.00", erpClearingDelta: "0.00", propertiesClearingDelta: "0.00" },
      ...{ propertiesReceivableDelta: "25.00", erpPayableDelta: "-25.00" },
    } as Parameters<typeof assertHistoricalPairBridge>[0];
    const still = { before: "0.00", after: "0.00" };
    const receivable = { before: "0.00", after: "24.00" };
    const payable = { before: "0.00", after: "-25.00" };
    expect(() => assertHistoricalPairBridge(pair, still, still, { receivable, payable })).toThrow(
      "Resale pair does not reconcile: 7"
    );
  });

  it("suppliers and trading partners are proposed in a steady order", () => {
    const one = { id: 1, companyId: 1, name: "Hadi Mills", code: "H", taxId: null, active: true, deleted: false };
    const twins = [9, 4].map((id) => ({ ...one, id, companyId: 2 }));
    expect(supplierIdentityCandidates(one, twins).map((found) => found.supplierId)).toEqual([4, 9]);
    const documents = {
      supplierMasters: [one],
      pos: [31, 30].map((companyId) => ({ companyId, supplierId: 1 })),
      entries: [{ supplierId: 1, narration: "Sale to Hadi" }],
    } as object as Parameters<typeof buildPhase2SupplierReview>[0];
    const types = new Map([31, 30].map((id) => [id, "supplier_partner"]));
    const names = new Map([31, 30].map((id) => [id, "Hadi"]));
    const [review] = buildPhase2SupplierReview(documents, [], 1, 2, types, [], names);
    expect(review).toMatchObject({ partnerCompanyIds: [30, 31], partnerJournalCompanyIds: [30, 31] });
  });
});

describe("the report pairs of two companies", () => {
  const pair = (over: object = {}) => ({
    ...{ id: 1, erpCompanyId: 7, pairKind: "legacy-credit", leftCompanyId: 13, leftLedgerAccountId: 8 },
    ...{ rightCompanyId: 7, rightLedgerAccountId: 20, rightSupplierId: null },
    ...over,
  });
  const books = (left: string, right: string) => [
    { companyId: 13, ledger: [{ id: 8, kind: "ledger", historicalBaseClosing: left }] },
    { companyId: 7, ledger: [{ id: 20, kind: "ledger", historicalBaseClosing: right }] },
  ];
  const paper = (pairs: ReturnType<typeof pair>[], before = books("5.00", "-5.00"), after = before) =>
    buildPropertiesCutoverWorkpaper(pairs, before, after);

  it("name each account once and keep an old credit unchanged", () => {
    expect(paper([pair()])).toMatchObject({ matched: "5.00", allPairsMatched: true });
    expect(() => paper([pair()], books("5.00", "-5.00"), books("6.00", "-6.00"))).toThrow(
      "Legacy credit balance changed"
    );
    expect(() => paper([pair({ rightSupplierId: 3 })])).toThrow("Reporting account kind mismatch");
    expect(() => paper([pair(), pair()])).toThrow("Invalid or repeated reporting pair");
  });

  it("agree with the consolidation of the same companies and period", () => {
    type Args = Parameters<typeof assertPropertiesCutoverConsolidation>;
    const zero = { grossUnbalancedUsd: "0.00", adjustedUnbalancedUsd: "0.00", equityUsd: "0.00" };
    const report = (booked: string, over: object = {}) => ({
      ...{ asOfDate: "2026-06-02", fromDate: "2026-01-01", currency: "USD", eliminations: [] },
      companies: [{ companyId: 13 }, { companyId: 7 }],
      certification: { historicalFxResolved: true, unknownBalanceRows: 0, unknownAmountUsd: "0.00" },
      totals: { ...zero, periodResultBeforeInternalSalesEliminationUsd: "0.00", assetsUsd: "0", liabilitiesUsd: "0" },
      pairs: [
        {
          ...{ exactPairKey: "properties-cutover:1", exactPairKind: "legacy-credit", status: "matched", reason: null },
          ...{ differenceUsd: "0.00", matchedUsd: "5.00", appliedUsd: "5.00" },
        },
      ],
      rows: [{ companyId: 13, accountKind: "ledger", accountId: 8, bookedUsd: booked, adjustedUsd: "0.00" }],
      ...over,
    });
    const check =
      (after: object, ids = [7, 13]) =>
      () =>
        assertPropertiesCutoverConsolidation(
          report("5.00") as object as Args[0],
          after as Args[1],
          paper([pair()]),
          ids
        );
    expect(check(report("5.00"), [7, 7])).toThrow("Invalid independent report company scope");
    expect(check(report("5.00", { fromDate: "2026-02-01" }))).toThrow("Independent consolidation period changed");
    const unknown = { historicalFxResolved: true, unknownBalanceRows: 1, unknownAmountUsd: "0.00" };
    expect(check(report("5.00", { certification: unknown }))).toThrow("consolidation unknown balances changed");
    expect(check(report("4.00"))).toThrow("differs from cutover workpaper: 13:ledger:8");
  });
});
