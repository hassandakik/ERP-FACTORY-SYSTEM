import type { NetPositionAccount } from "../../netPositionHelper";
import { minusMoney } from "../../lib/money";

export type CachedResultProjector = (
  result: Record<string, unknown>,
  meta: { companyId: number; asOf: string }
) => Record<string, unknown>;

export function buildIncomeKey(indirect: boolean) {
  return indirect ? "income_Indirect Income" : "income_Sales/Revenue";
}

export function buildIsPayrollPayableAccount() {
  return (acc: { name?: string | null; classificationName?: string | null; code?: string | null }) => {
    const name = (acc.classificationName ?? acc.name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    const code = (acc.code || "").trim().toUpperCase();
    return name === "payroll payable" || code === "PAYROLL_PAYABLE" || code === "PAY_PAYABLE";
  };
}

export function stripFactoryLedgers(snp1: {
  ledgerStock: boolean;
  forUsAccounts: NetPositionAccount[];
  forUsTotal: number;
  categoryTotals: Record<string, number>;
}) {
  const factoryLedgerCodesToStrip = new Set(["FACTORY_RAW_MATERIAL_STOCK", "FACTORY_STOCK_IN_HAND"]);
  const factoryLedgerNamesToStrip = ["factory raw material stock", "factory stock in hand"];
  if (!snp1.ledgerStock) {
    let i = snp1.forUsAccounts.length - 1;
    while (i >= 0) {
      const acc: NetPositionAccount = snp1.forUsAccounts[i];
      const code = (acc.code || "").toUpperCase();
      const nameLower = (acc.classificationName ?? acc.name ?? "").toLowerCase();
      if (factoryLedgerCodesToStrip.has(code) || factoryLedgerNamesToStrip.some((p) => nameLower.includes(p))) {
        snp1.forUsTotal = minusMoney(snp1.forUsTotal, acc.value);
        const catKey = `asset_${acc.category || acc.name}`;
        if (snp1.categoryTotals[catKey] !== undefined) delete snp1.categoryTotals[catKey];
        snp1.forUsAccounts.splice(i, 1);
      }
      i--;
    }
  }
}

export function applyExpenseCredit(
  netBalance: number,
  snp1: { expensesTotal: number; categoryTotals: Record<string, number> },
  category: string
) {
  const credit = Math.abs(netBalance);
  snp1.expensesTotal = minusMoney(snp1.expensesTotal, credit);
  snp1.categoryTotals[`exp_${category}`] = minusMoney(snp1.categoryTotals[`exp_${category}`] || 0, credit);
  return credit;
}

export function resolveIncomeCategory(indirect: boolean) {
  return indirect ? "Indirect Income" : "Income";
}
