import { readManagementLockState } from "../../services/accounting/managementPeriodLockState";
import { readMaliNetPositionBasis } from "../../services/accounting/readMaliNetPositionBasis";
import { readBeiraNetPositionBasis } from "../../services/accounting/readBeiraNetPositionBasis";
import { sendInventoryReconciliation } from "./readInventoryReconciliation";
import { readStockAdjustmentNet } from "../../services/stats/stockAdjustmentNetPosition";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth, requireNonPOS } from "../../auth";

import { _setCached } from "../../services/shared/ttlCache";
import { getSupplierPartnerPosProfit } from "./realizedProfit";
import { minusMoney, plusMoney, toMoney } from "../../lib/money";
import { computeNetProfitIncomeStatement } from "./computeNetProfitIncomeStatement";
import { computeNetProfitBalances } from "./computeNetProfitBalances";
import { isRentalRateRequiredError } from "../../services/rental/rentalPaymentRate";
import {
  rebuildBreakdown,
  readNetProfitErpReconciliation,
  buildSpPosProfitPeriodStartDate,
  mergeStockAccounts,
} from "./netProfitReconciliationRows";

/**
 * Missing FX for a non-zero rental balance returns its structured rate error;
 * anything else is an unhandled 500.
 */
function sendNetProfitError(res: Response, error: unknown): void {
  if (isRentalRateRequiredError(error)) {
    res.status(error.status).json({
      message: error.message,
      code: error.code,
      currency: error.currency,
      date: error.date,
    });
    return;
  }
  logger.error("[/api/stats/net-profit] Unhandled error:", { error });
  res.status(500).json({ message: getErrorMessage(error) });
}

/** The locked management baseline answers its own opening read exactly;
 * returns whether the response was sent. */
async function sendManagementBaselineOpening(req: Request, res: Response): Promise<boolean> {
  if (req.query.baselineOpening !== "1" || !req.session.currentCompanyId || typeof req.query.toDate !== "string")
    return false;
  const lock = await readManagementLockState(req.session.currentCompanyId);
  if (lock?.lockedThrough !== req.query.toDate || !lock.baseline) return false;
  res.setHeader?.("Cache-Control", "private, no-store");
  res.json({
    ...lock.baseline,
    managementBaseline: { date: lock.lockedThrough, revision: lock.revision },
  });
  return true;
}
function calculateOwnersCapital(
  companyAccounts: ReadonlyArray<{ id: number; accountType: string | null; openingBalance: string | number | null }>,
  accountBalances: ReadonlyMap<number, { debit: number; credit: number }>
) {
  // Owner's Capital for backward compatibility
  const profitAccounts = companyAccounts.filter((acc) => acc.accountType === "Profit");
  let ownersCapital = 0;
  for (const acc of profitAccounts) {
    const opening = toMoney(acc.openingBalance);
    const balance = accountBalances.get(acc.id) || { debit: 0, credit: 0 };
    ownersCapital = plusMoney(ownersCapital, opening.plus(balance.credit).minus(balance.debit));
  }

  return ownersCapital;
}

export function registerStatsNetProfitRoutes(app: Express) {
  app.get("/api/stats/net-profit", requireAuth, requireNonPOS, async (req, res) => {
    try {
      if (req.query.inventoryReconciliation === "1") {
        try {
          return await sendInventoryReconciliation(req, res);
        } catch (error: unknown) {
          logger.warn("Inventory reconciliation evidence unavailable", { error });
          return res.status(503).json({ message: "Inventory reconciliation unavailable" });
        }
      }
      if (await sendManagementBaselineOpening(req, res)) return;
      const netProfitIncomeStatementResult = await computeNetProfitIncomeStatement(req, res);
      if (netProfitIncomeStatementResult.done) return netProfitIncomeStatementResult.value;
      const {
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
      } = netProfitIncomeStatementResult;

      const netProfitBalancesResult = await computeNetProfitBalances({
        parties,
        categoryTotals,
        round2,
        forUsAccounts,
        onUsAccounts,
        snp1,
        companyRecord,
        ledgerStock,
        toDate,
        companyId,
        currentCfaRate,
        businessToday,
        forUsBreakdown,
        onUsBreakdown,
        expensesBreakdown,
        incomeBreakdown,
        expensesAccounts,
        incomeAccounts,
      });
      const { isSpCompany } = netProfitBalancesResult;

      mergeStockAccounts(forUsAccounts, round2);

      // Net Position remains Assets - Liabilities for regular companies.
      // Supplier-partner companies also include signed partner equity directly:
      // debit equity increases the position, while credit equity reduces it.
      // The rows are rounded at the accounting display boundary. The totals
      // must sum those same rows, not a separately rounded accumulator.
      if (companyRecord?.companyType === "erp") {
        snp1.forUsTotal = round2(forUsAccounts.reduce((sum, row) => plusMoney(sum, row.value), 0));
        snp1.onUsTotal = round2(onUsAccounts.reduce((sum, row) => plusMoney(sum, row.value), 0));
        rebuildBreakdown(forUsAccounts, forUsBreakdown, round2);
        rebuildBreakdown(onUsAccounts, onUsBreakdown, round2);
      }
      const equityNetPositionContribution = equityIncludedInNetPosition ? equity.total : 0;
      const netPosition = round2(toMoney(snp1.forUsTotal).minus(snp1.onUsTotal).plus(equityNetPositionContribution));

      const netPositionLabel = netPosition >= 0 ? "We have more than we owe" : "We owe more than we have";

      const erpReconciliation =
        req.query.reconcile === "1" && companyRecord?.companyType === "erp"
          ? await readNetProfitErpReconciliation({
              companyId,
              toDate,
              businessToday,
              ledgerStock,
              companyAccounts,
              excludedFromExpenses: snp1.excludedFromExpenses,
              inventoryExcludedAnomalyValue,
            })
          : undefined;

      const stockAdjustmentNet =
        req.query.stockAdjustments === "1" && companyRecord?.companyType === "erp"
          ? await readStockAdjustmentNet(companyId, toDate || businessToday)
          : undefined;

      // SP companies: calculate realized POS profit from salesItems.profit
      // (source of truth: totalSales − totalCost per line, stored at sale time).
      // This is displayed as an informational P&L section — it is NOT added to
      // forUsTotal because the balance-sheet entries (Dr Cash, Dr clearing,
      // Cr Payable) already mathematically reflect the profit in the net position.
      // Adding it again would double-count.
      let spPosProfit = 0;
      const spPosProfitBaselineDate =
        isSpCompany && companySettings?.spPosProfitBaselineDate ? companySettings.spPosProfitBaselineDate : null;
      // The tile is a month-to-date measure, never an accumulated balance.
      // Selecting an historical as-of date shows that month's profit without
      // deleting or rewriting any earlier sales or accounting records.
      const { spPosProfitPeriodStartDate, spPosProfitAsOfDate } = buildSpPosProfitPeriodStartDate(
        toDate,
        businessToday,
        spPosProfitBaselineDate
      );
      if (isSpCompany) {
        spPosProfit = round2(
          await getSupplierPartnerPosProfit(companyId, spPosProfitPeriodStartDate, spPosProfitAsOfDate)
        );
      }

      const ownersCapital = calculateOwnersCapital(companyAccounts, accountBalances);

      // Net Worth and Profit for backward compatibility
      const netWorth = netPosition;
      const netProfit = round2(minusMoney(snp1.incomeTotal, snp1.expensesTotal));

      // Breakdown for display
      const netPositionBreakdown = {
        assets: {
          total: snp1.forUsTotal,
          breakdown: forUsBreakdown,
        },
        liabilities: {
          total: snp1.onUsTotal,
          breakdown: onUsBreakdown,
        },
        income: {
          total: snp1.incomeTotal,
          breakdown: incomeBreakdown,
        },
        expenses: {
          total: snp1.expensesTotal,
          breakdown: expensesBreakdown,
        },
        equity: {
          total: equity.total,
          accounts: equity.accounts,
          includedInNetPosition: equityIncludedInNetPosition,
        },
        netPosition,
      };

      const beiraReconciliationBasis =
        companyId === 7 && companyRecord?.companyType === "erp" && req.query.stockAdjustments === "1"
          ? await readBeiraNetPositionBasis(companyId, companyAccounts, accountBalances).catch((error: unknown) => {
              logger.warn("Beira reconciliation inputs unavailable", { error });
              return undefined;
            })
          : undefined;

      const maliLedgerBasis =
        companyId === 9 && companyRecord?.companyType === "erp" && req.query.stockAdjustments === "1"
          ? await readMaliNetPositionBasis(companyId, toDate).catch((error: unknown) => {
              logger.warn("Mali reconciliation inputs unavailable", { error });
              return undefined;
            })
          : undefined;

      const _result = {
        totalIncome: snp1.incomeTotal,
        totalExpenses: snp1.expensesTotal,
        netProfit,
        spPosProfit,
        ...(isSpCompany ? { spPosProfitPeriodStartDate, spPosProfitAsOfDate } : {}),
        ...(spPosProfitBaselineDate ? { spPosProfitBaselineDate } : {}),
        forUs: {
          total: snp1.forUsTotal,
          breakdown: forUsBreakdown,
          accounts: forUsAccounts,
        },
        onUs: {
          total: snp1.onUsTotal,
          breakdown: onUsBreakdown,
          accounts: onUsAccounts,
        },
        income: {
          total: snp1.incomeTotal,
          breakdown: incomeBreakdown,
          accounts: incomeAccounts,
        },
        expenses: {
          total: snp1.expensesTotal,
          breakdown: expensesBreakdown,
          accounts: expensesAccounts,
        },
        equity: {
          ...equity,
          includedInNetPosition: equityIncludedInNetPosition,
        },
        ownersCapital,
        netWorth,
        netPosition,
        netPositionLabel,
        netPositionBreakdown,
        ...(erpReconciliation ? { erpReconciliation } : {}),
        ...(maliLedgerBasis !== undefined ? { maliLedgerBasis } : {}),
        ...(beiraReconciliationBasis ? { beiraReconciliationBasis } : {}),
        ...(stockAdjustmentNet !== undefined ? { stockAdjustmentNet } : {}),
        forUsTotal: snp1.forUsTotal,
        onUsTotal: snp1.onUsTotal,
        incomeTotal: snp1.incomeTotal,
        expensesTotal: snp1.expensesTotal,
        notInLedger: parties.notInLedger,
        currency: {
          ...netPositionCurrency,
          currentCashBankTranslationApplied: false,
          historicalValuesLocked: true,
        },
        currencyRevaluation: {
          reportTotalsProvisional: netPositionCurrency.totalsProvisional,
        },
      };
      if (toDate && req.query.stockAdjustments !== "1") _setCached(_cacheKey, _result);
      res.json(_result);
    } catch (error: unknown) {
      sendNetProfitError(res, error);
    }
  });

  // Net Position Excel Export
}
