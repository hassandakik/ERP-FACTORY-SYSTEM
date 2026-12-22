// Extracted from ./statsNetProfitRoutes.ts
import { getAccountNetBalance, type NetPositionAccount } from "../../netPositionHelper";
import { resolveErpNetPositionStock } from "../../services/accounting/erpNetPositionStockSource";
import {
  classifyAccountType,
  expenseCategory,
  isIndirectIncome,
} from "../../services/accounting/account/accountClassification";
import { minusMoney, plusMoney } from "../../lib/money";
import { statsNetProfitRoutesStep } from "./statsNetProfitRoutesStep";
import type { Request, Response } from "express";

type CachedResultProjector = (
  result: Record<string, unknown>,
  meta: { companyId: number; asOf: string }
) => Record<string, unknown>;

export async function computeNetProfitIncomeStatement(
  req: Request,
  res: Response,
  projectCachedResult?: CachedResultProjector
) {
  const snp1 = await statsNetProfitRoutesStep({ req, res, projectCachedResult });
  if (snp1.done) return { done: true as const, value: snp1.value };

  for (const acc of snp1.companyAccounts) {
    // The P&L pass leaves the fiscal closing journals out (wave 17 A), so a
    // closed year's income and expenses are still reported here.
    const netBalance = getAccountNetBalance(acc, snp1.profitAndLossBalances);
    // Expense accounts are stored in two legacy-compatible forms:
    //   accountType = "Indirect Expense" / "Direct Expense"
    //   accountType = "Expense" + subType = "Indirect Expense" / "Direct Expense"
    // expenseCategory normalizes both forms so every report classifies the same account the same way.
    const normalizedExpenseType = expenseCategory(acc.accountType, acc.subType);
    const isIncomeAccount = classifyAccountType(acc.accountType, acc.subType) === "income";
    if (isIncomeAccount) {
      const indirect = isIndirectIncome(acc.accountType, acc.subType);
      const incomeKey = buildIncomeKey(indirect);
      const incomeCategory = resolveIncomeCategory(indirect);
      const updateIncomeAccounts = () => {
        if (netBalance < 0) {
        snp1.incomeTotal = plusMoney(snp1.incomeTotal, Math.abs(netBalance));
        snp1.categoryTotals[incomeKey] = plusMoney(snp1.categoryTotals[incomeKey] || 0, Math.abs(netBalance));
        snp1.incomeAccounts.push({
          id: acc.id,
          name: acc.name,
          code: acc.code || "",
          value: Math.abs(netBalance),
          category: incomeCategory,
        });
      } else if (netBalance > 0) {
        snp1.incomeTotal = minusMoney(snp1.incomeTotal, netBalance);
        snp1.categoryTotals[incomeKey] = minusMoney(snp1.categoryTotals[incomeKey] || 0, netBalance);
        snp1.incomeAccounts.push({
          id: acc.id,
          name: acc.name,
          code: acc.code || "",
          value: -netBalance,
          category: `${incomeCategory} (Refund)`,
        });
      }
      };
      updateIncomeAccounts();
      continue;
    }
    const updateExpensesAccounts = () => {
      if (normalizedExpenseType && !snp1.excludedFromExpenses.has(acc.id)) {
      const category = normalizedExpenseType;
      if (netBalance > 0) {
        snp1.expensesTotal = plusMoney(snp1.expensesTotal, netBalance);
        snp1.categoryTotals[`exp_${category}`] = plusMoney(snp1.categoryTotals[`exp_${category}`] || 0, netBalance);
        snp1.expensesAccounts.push({ id: acc.id, name: acc.name, code: acc.code || "", value: netBalance, category });
      } else if (netBalance < 0) {
        const credit = applyExpenseCredit(netBalance, snp1, category);
        snp1.expensesAccounts.push({
          id: acc.id,
          name: acc.name,
          code: acc.code || "",
          value: -credit,
          category: category + " (Refund)",
        });
      }
    }
    };
    updateExpensesAccounts();
  }

  // Breakdown arrays — populated from categoryTotals after all extra sources are added below
  const forUsBreakdown: { name: string; value: number }[] = [];
  const onUsBreakdown: { name: string; value: number }[] = [];
  const expensesBreakdown: { name: string; value: number }[] = [];
  const incomeBreakdown: { name: string; value: number }[] = [];

  // ── ERP mode: always strip factory-specific ledger accounts (if any exist)
  // and compute Stock In Hand from location inventory.
  // Factory-specific bale/raw-material calculations belong exclusively in
  // /api/factory/net-position — this endpoint is ERP-only.
  stripFactoryLedgers(snp1);

  // ERP Stock In Hand - location inventory at weighted-average cost,
  // computed in ./netProfitStockSection.
  const { value: stockOnFloor, excludedAnomalyValue: inventoryExcludedAnomalyValue } = await resolveErpNetPositionStock(
    snp1.companyId,
    snp1.toDate,
    snp1.ledgerStock,
    snp1.retailStock,
    snp1.companyRecord?.companyType === "erp"
  );
  if (snp1.retailStock || snp1.companyRecord?.companyType === "erp" ? stockOnFloor !== 0 : stockOnFloor > 0) {
    snp1.forUsTotal = plusMoney(snp1.forUsTotal, stockOnFloor);
    snp1.categoryTotals["asset_Stock In Hand"] = stockOnFloor;
    snp1.forUsAccounts.push({
      name: "Stock In Hand (Inventory)",
      code: "COMPUTED",
      value: stockOnFloor,
      category: "Inventory",
    });
  }

  // ERP payroll has two distinct people domains in the same employees table:
  // employeeType=Employee uses the employee subledger for salary accrual/payable,
  // while employeeType=Worker is paid directly and uses the salary-advance workflow.
  // A generic Payroll Payable ledger can be legacy/duplicate, so strip it from the
  // classifier and inject the authoritative employee-subledger result exactly once.
  const isPayrollPayableAccount = buildIsPayrollPayableAccount();

  const payrollLedgerAccounts = snp1.companyAccounts.filter(isPayrollPayableAccount);
  const payrollLedgerIds = new Set(payrollLedgerAccounts.map((acc) => acc.id));

  const stripPayrollEntries = (accounts: NetPositionAccount[], side: "asset" | "liability") => {
    for (let i = accounts.length - 1; i >= 0; i--) {
      const acc = accounts[i];
      const updateAccounts = () => {
        if ((acc.id && payrollLedgerIds.has(acc.id)) || isPayrollPayableAccount(acc)) {
        const value = Number(acc.value || 0);
        if (side === "asset") snp1.forUsTotal = snp1.round2(minusMoney(snp1.forUsTotal, value));
        else snp1.onUsTotal = snp1.round2(minusMoney(snp1.onUsTotal, value));
        const catKey = `${side}_${acc.category || acc.name}`;
        if (snp1.categoryTotals[catKey] !== undefined) {
          snp1.categoryTotals[catKey] = snp1.round2(minusMoney(snp1.categoryTotals[catKey], value));
          if (Math.abs(snp1.categoryTotals[catKey]) < 0.01) delete snp1.categoryTotals[catKey];
        }
        accounts.splice(i, 1);
      }
      };
      updateAccounts();
    }
  };
  stripPayrollEntries(snp1.forUsAccounts, "asset");
  stripPayrollEntries(snp1.onUsAccounts, "liability");
  return {
    done: false as const,
    snp1,
    companyAccounts: snp1.companyAccounts,
    categoryTotals: snp1.categoryTotals,
    incomeAccounts: snp1.incomeAccounts,
    expensesAccounts: snp1.expensesAccounts,
    ledgerStock: snp1.ledgerStock,
    forUsAccounts: snp1.forUsAccounts,
    companyId: snp1.companyId,
    toDate: snp1.toDate,
    round2: snp1.round2,
    onUsAccounts: snp1.onUsAccounts,
    parties: snp1.parties,
    companyRecord: snp1.companyRecord,
    currentCfaRate: snp1.currentCfaRate,
    businessToday: snp1.businessToday,
    equityIncludedInNetPosition: snp1.equityIncludedInNetPosition,
    equity: snp1.equity,
    companySettings: snp1.companySettings,
    accountBalances: snp1.accountBalances,
    netPositionCurrency: snp1.netPositionCurrency,
    _cacheKey: snp1._cacheKey,
    forUsBreakdown,
    onUsBreakdown,
    expensesBreakdown,
    incomeBreakdown,
    inventoryExcludedAnomalyValue,
  };
}

function buildIncomeKey(indirect: boolean) {
  return indirect ? "income_Indirect Income" : "income_Sales/Revenue";
}

function buildIsPayrollPayableAccount() {
  return (acc: { name?: string | null; classificationName?: string | null; code?: string | null }) => {
    const name = (acc.classificationName ?? acc.name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    const code = (acc.code || "").trim().toUpperCase();
    return name === "payroll payable" || code === "PAYROLL_PAYABLE" || code === "PAY_PAYABLE";
  };
}

function stripFactoryLedgers(snp1: {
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

function applyExpenseCredit(
  netBalance: number,
  snp1: { expensesTotal: number; categoryTotals: Record<string, number> },
  category: string
) {
  const credit = Math.abs(netBalance);
  snp1.expensesTotal = minusMoney(snp1.expensesTotal, credit);
  snp1.categoryTotals[`exp_${category}`] = minusMoney(snp1.categoryTotals[`exp_${category}`] || 0, credit);
  return credit;
}

function resolveIncomeCategory(indirect: boolean) {
  return indirect ? "Indirect Income" : "Income";
}
