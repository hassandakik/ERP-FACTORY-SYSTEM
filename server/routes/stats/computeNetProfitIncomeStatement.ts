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
  const {
    companyAccounts,
    profitAndLossBalances,
    categoryTotals,
    incomeAccounts,
    excludedFromExpenses,
    expensesAccounts,
    ledgerStock,
    forUsAccounts,
    companyId,
    toDate,
    round2,
    onUsAccounts,
    parties,
    companyRecord,
    currentCfaRate,
    businessToday,
    equityIncludedInNetPosition,
    equity,
    companySettings,
    accountBalances,
    netPositionCurrency,
    _cacheKey,
  } = snp1;

  for (const acc of companyAccounts) {
    // The P&L pass leaves the fiscal closing journals out (wave 17 A), so a
    // closed year's income and expenses are still reported here.
    const netBalance = getAccountNetBalance(acc, profitAndLossBalances);
    // Expense accounts are stored in two legacy-compatible forms:
    //   accountType = "Indirect Expense" / "Direct Expense"
    //   accountType = "Expense" + subType = "Indirect Expense" / "Direct Expense"
    // expenseCategory normalizes both forms so every report classifies the same account the same way.
    const normalizedExpenseType = expenseCategory(acc.accountType, acc.subType);
    const isIncomeAccount = classifyAccountType(acc.accountType, acc.subType) === "income";

    if (isIncomeAccount) {
      const indirect = isIndirectIncome(acc.accountType, acc.subType);
      const incomeKey = indirect ? "income_Indirect Income" : "income_Sales/Revenue";
      const incomeCategory = indirect ? "Indirect Income" : "Income";
      if (netBalance < 0) {
        snp1.incomeTotal = plusMoney(snp1.incomeTotal, Math.abs(netBalance));
        categoryTotals[incomeKey] = plusMoney(categoryTotals[incomeKey] || 0, Math.abs(netBalance));
        incomeAccounts.push({
          id: acc.id,
          name: acc.name,
          code: acc.code || "",
          value: Math.abs(netBalance),
          category: incomeCategory,
        });
      } else if (netBalance > 0) {
        snp1.incomeTotal = minusMoney(snp1.incomeTotal, netBalance);
        categoryTotals[incomeKey] = minusMoney(categoryTotals[incomeKey] || 0, netBalance);
        incomeAccounts.push({
          id: acc.id,
          name: acc.name,
          code: acc.code || "",
          value: -netBalance,
          category: `${incomeCategory} (Refund)`,
        });
      }
    } else if (normalizedExpenseType && !excludedFromExpenses.has(acc.id)) {
      const category = normalizedExpenseType;
      if (netBalance > 0) {
        snp1.expensesTotal = plusMoney(snp1.expensesTotal, netBalance);
        categoryTotals[`exp_${category}`] = plusMoney(categoryTotals[`exp_${category}`] || 0, netBalance);
        expensesAccounts.push({ id: acc.id, name: acc.name, code: acc.code || "", value: netBalance, category });
      } else if (netBalance < 0) {
        const credit = Math.abs(netBalance);
        snp1.expensesTotal = minusMoney(snp1.expensesTotal, credit);
        categoryTotals[`exp_${category}`] = minusMoney(categoryTotals[`exp_${category}`] || 0, credit);
        expensesAccounts.push({
          id: acc.id,
          name: acc.name,
          code: acc.code || "",
          value: -credit,
          category: category + " (Refund)",
        });
      }
    }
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
  const factoryLedgerCodesToStrip = new Set(["FACTORY_RAW_MATERIAL_STOCK", "FACTORY_STOCK_IN_HAND"]);
  const factoryLedgerNamesToStrip = ["factory raw material stock", "factory stock in hand"];
  if (!ledgerStock) {
    let i = forUsAccounts.length - 1;
    while (i >= 0) {
      const acc = forUsAccounts[i];
      const code = (acc.code || "").toUpperCase();
      const nameLower = (acc.name || "").toLowerCase();
      if (factoryLedgerCodesToStrip.has(code) || factoryLedgerNamesToStrip.some((p) => nameLower.includes(p))) {
        snp1.forUsTotal = minusMoney(snp1.forUsTotal, acc.value);
        const catKey = `asset_${acc.category || acc.name}`;
        if (categoryTotals[catKey] !== undefined) delete categoryTotals[catKey];
        forUsAccounts.splice(i, 1);
      }
      i--;
    }
  }

  // ERP Stock In Hand - location inventory at weighted-average cost,
  // computed in ./netProfitStockSection.
  const { value: stockOnFloor, excludedAnomalyValue: inventoryExcludedAnomalyValue } = await resolveErpNetPositionStock(companyId, toDate, ledgerStock, snp1.retailStock, companyRecord?.companyType === "erp");
  if (snp1.retailStock || companyRecord?.companyType === "erp" ? stockOnFloor !== 0 : stockOnFloor > 0) {
    snp1.forUsTotal = plusMoney(snp1.forUsTotal, stockOnFloor);
    categoryTotals["asset_Stock In Hand"] = stockOnFloor;
    forUsAccounts.push({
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
  const isPayrollPayableAccount = (acc: { name?: string | null; code?: string | null }) => {
    const name = (acc.name || "").trim().toLowerCase().replace(/\s+/g, " ");
    const code = (acc.code || "").trim().toUpperCase();
    return name === "payroll payable" || code === "PAYROLL_PAYABLE" || code === "PAY_PAYABLE";
  };

  const payrollLedgerAccounts = companyAccounts.filter(isPayrollPayableAccount);
  const payrollLedgerIds = new Set(payrollLedgerAccounts.map((acc) => acc.id));

  const stripPayrollEntries = (accounts: NetPositionAccount[], side: "asset" | "liability") => {
    for (let i = accounts.length - 1; i >= 0; i--) {
      const acc = accounts[i];
      if ((acc.id && payrollLedgerIds.has(acc.id)) || isPayrollPayableAccount(acc)) {
        const value = Number(acc.value || 0);
        if (side === "asset") snp1.forUsTotal = round2(minusMoney(snp1.forUsTotal, value));
        else snp1.onUsTotal = round2(minusMoney(snp1.onUsTotal, value));
        const catKey = `${side}_${acc.category || acc.name}`;
        if (categoryTotals[catKey] !== undefined) {
          categoryTotals[catKey] = round2(minusMoney(categoryTotals[catKey], value));
          if (Math.abs(categoryTotals[catKey]) < 0.01) delete categoryTotals[catKey];
        }
        accounts.splice(i, 1);
      }
    }
  };
  stripPayrollEntries(forUsAccounts, "asset");
  stripPayrollEntries(onUsAccounts, "liability");
  return {
    done: false as const,
    snp1,
    companyAccounts,
    categoryTotals,
    incomeAccounts,
    expensesAccounts,
    ledgerStock,
    forUsAccounts,
    companyId,
    toDate,
    round2,
    onUsAccounts,
    parties,
    companyRecord,
    currentCfaRate,
    businessToday,
    equityIncludedInNetPosition,
    equity,
    companySettings,
    accountBalances,
    netPositionCurrency,
    _cacheKey,
    forUsBreakdown,
    onUsBreakdown,
    expensesBreakdown,
    incomeBreakdown,
    inventoryExcludedAnomalyValue,
  };
}
