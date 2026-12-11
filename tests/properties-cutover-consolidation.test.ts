import { describe, expect, it } from "vitest";
import type { ConsolidationReport, ConsolidatedRow } from "../server/services/accounting/group-consolidation/groupConsolidationService";
import { assertPropertiesCutoverConsolidation } from "../server/services/intercompany/payment-core/propertiesCutoverConsolidation";
import { buildPropertiesCutoverWorkpaper } from "../server/services/intercompany/payment-core/propertiesCutoverWorkpaper";

const row = (companyId: number, accountKind: "ledger" | "supplier", accountId: number, bookedUsd: string): ConsolidatedRow => ({
  companyId, companyName: "Company " + companyId, companyCode: "C" + companyId,
  accountKind, accountId, code: null, name: "Cutover account", accountType: null,
  financialClass: accountKind === "supplier" ? "liability" : "asset", openingSideAssumed: false,
  bookedUsd, periodMovementUsd: "0.00",
  eliminationUsd: bookedUsd === "100.00" ? "-100.00" : bookedUsd === "-100.00" ? "100.00" : "0.00",
  adjustedUsd: "0.00",
});

const companies = [1, 2].map(companyId => ({
  companyId, companyName: "Company " + companyId, companyCode: "C" + companyId, companyType: "erp",
  baseCurrency: "USD", parentCompanyId: null, balances: 1, historicalFxReady: true, unresolvedCurrencyCount: 0,
}));
const totals = {
  grossDebitUsd: "0.00", grossCreditUsd: "0.00", grossUnbalancedUsd: "0.00",
  eliminationDebitUsd: "0.00", eliminationCreditUsd: "0.00",
  adjustedDebitUsd: "0.00", adjustedCreditUsd: "0.00", adjustedUnbalancedUsd: "0.00",
  assetsUsd: "0.00", liabilitiesUsd: "0.00", equityUsd: "0.00",
  periodIncomeUsd: "0.00", periodCostOfSalesUsd: "0.00", periodOperatingExpensesUsd: "0.00",
  periodResultBeforeInternalSalesEliminationUsd: "0.00", unmatchedIntercompanyUsd: "0.00",
};

function fixture() {
  const before: ConsolidationReport = {
    asOfDate: "2026-06-02", fromDate: "2026-01-01", currency: "USD", mode: "PROVISIONAL_LEDGER_CONSOLIDATION",
    companies, rows: [row(1, "ledger", 9, "0.00"), row(2, "supplier", 9, "0.00")],
    pairs: [], eliminations: [], totals: { ...totals },
    certification: { historicalFxResolved: true, unknownBalanceRows: 0, unknownAmountUsd: "0.00",
      unpairedOrMismatchedPairs: 0, blockedEliminationPairs: 0, bookBalanced: true, certified: false, blockers: [] },
    policy: { balanceBasis: "", eliminationBasis: "", unmatched: "", internalSales: "", fx: "", ownership: "", netPosition: "", period: "", status: "" },
  };
  const after: ConsolidationReport = {
    ...before, rows: [row(1, "ledger", 9, "100.00"), row(2, "supplier", 9, "-100.00")],
    totals: { ...totals, grossDebitUsd: "100.00", grossCreditUsd: "100.00", eliminationDebitUsd: "100.00", eliminationCreditUsd: "100.00" },
    pairs: [{ companyIds: [1, 2], companyNames: ["Company 1", "Company 2"], exactPairKey: "properties-cutover:1",
      exactPairKind: "resale", status: "matched", receivables: "100.00", payables: "100.00", matchedUsd: "100.00",
      differenceUsd: "0.00", appliedUsd: "100.00", reason: null }],
    eliminations: [{ pairCompanyIds: [1, 2], debitCompanyId: 2, debitAccountId: 9, debitAccountKind: "supplier",
      creditCompanyId: 1, creditAccountId: 9, creditAccountKind: "ledger", exactPairKey: "properties-cutover:1",
      exactPairKind: "resale", amountUsd: "100.00", narrative: "Presentation only", kind: "intercompany_balance", posted: false }],
  };
  const controls = (rows: ConsolidatedRow[]) => companies.map(c => ({ companyId: c.companyId,
    ledger: rows.filter(r => r.companyId === c.companyId).map(r => ({
      id: r.accountId, kind: r.accountKind, historicalBaseClosing: r.bookedUsd,
    })) }));
  const workpaper = buildPropertiesCutoverWorkpaper([{ id: 1, erpCompanyId: 2, pairKind: "resale",
    leftCompanyId: 1, leftLedgerAccountId: 9, rightCompanyId: 2, rightLedgerAccountId: null, rightSupplierId: 9 }],
    controls(before.rows), controls(after.rows));
  return { before, after, workpaper };
}

describe("Independent Properties cutover consolidation", () => {
  it("requires exact account-kind and pair identity, preserving the same net assets and result", () => {
    const { before, after, workpaper } = fixture();
    expect(assertPropertiesCutoverConsolidation(before, after, workpaper, [1, 2])).toMatchObject({
      passed: true, checkedPairCount: 1, statutoryCertification: false, postingAuthorized: false,
    });
  });
  it("rejects missing pairs and the same numeric ID attributed to the wrong account kind", () => {
    const { before, after, workpaper } = fixture();
    expect(() => assertPropertiesCutoverConsolidation(before, { ...after, pairs: [] }, workpaper, [1, 2])).toThrow(/omitted or duplicated/);
    expect(() => assertPropertiesCutoverConsolidation(before, { ...after, eliminations: [
      { ...after.eliminations[0], debitAccountKind: "ledger" },
    ] }, workpaper, [1, 2])).toThrow(/identity mismatch/);
  });
  it("rejects new differences, FX holds, changed scope, and net assets drift", () => {
    const { before, after, workpaper } = fixture();
    expect(() => assertPropertiesCutoverConsolidation(before, { ...after, pairs: [
      { ...after.pairs[0], differenceUsd: "1.00" },
    ] }, workpaper, [1, 2])).toThrow(/reporting pair failed/);
    expect(() => assertPropertiesCutoverConsolidation(before, { ...after, certification: {
      ...after.certification, historicalFxResolved: false,
    } }, workpaper, [1, 2])).toThrow(/historical FX/);
    expect(() => assertPropertiesCutoverConsolidation(before, after, workpaper, [1])).toThrow(/company scope/);
    expect(() => assertPropertiesCutoverConsolidation(before, { ...after, totals: {
      ...after.totals, assetsUsd: "0.01",
    } }, workpaper, [1, 2])).toThrow(/net assets changed/);
  });
});
