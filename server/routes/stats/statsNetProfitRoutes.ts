import { readManagementLockState } from "../../services/accounting/managementPeriodLockState";
import { readMaliNetPositionBasis } from "../../services/accounting/readMaliNetPositionBasis";
import { readBeiraNetPositionBasis } from "../../services/accounting/readBeiraNetPositionBasis";
import { sendInventoryReconciliation } from "./readInventoryReconciliation";
import { readErpNetPositionReconciliation } from "./erpNetPositionReconciliation";
import { readStockAdjustmentNet } from "../../services/stats/stockAdjustmentNetPosition";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth, requireNonPOS } from "../../auth";
import { type NetPositionAccount } from "../../netPositionHelper";

import { _setCached } from "../../services/shared/ttlCache";
import { getSupplierPartnerPosProfit } from "./realizedProfit";
import { expenseCategory } from "../../services/accounting/account/accountClassification";
import { minusMoney, plusMoney, toMoney } from "../../lib/money";
import { computeNetProfitIncomeStatement } from "./computeNetProfitIncomeStatement";
import { computeNetProfitBalances } from "./computeNetProfitBalances";
import { isRentalRateRequiredError } from "../../services/rental/rentalPaymentRate";
import { requirePageAccess, requirePermission } from "../../lib/permissionMiddleware";
import { requireErpFinancialReportAccess } from "../../services/security/filterReportReadAccess";

// #3868 changed the canonical ERP period/reconciliation result. Keep the
// persisted basis explicit so a pre-3868 encrypted summary cannot be shown as
// though it were calculated by the current accounting rules.
export const OFFLINE_NET_POSITION_BASIS = "net-position-canonical-v3-3868" as const;

export function parseOfflineNetPositionSummaryQuery(query: Record<string, unknown>) {
  if (Object.keys(query).some((key) => !["currency", "toDate"].includes(key)) || query.currency !== "USD") return null;
  if (query.toDate === undefined) return { currency: "USD" as const };
  if (typeof query.toDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(query.toDate)) return null;
  const parsed = new Date(`${query.toDate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== query.toDate) return null;
  return { currency: "USD" as const, toDate: query.toDate };
}

export function projectOfflineNetPositionSummary(
  result: Record<string, unknown>,
  meta: { companyId: number; asOf: string },
  capturedAt = new Date().toISOString()
) {
  return {
    basisVersion: OFFLINE_NET_POSITION_BASIS,
    companyId: meta.companyId,
    currency: "USD" as const,
    asOf: meta.asOf,
    forUsTotal: result.forUsTotal,
    onUsTotal: result.onUsTotal,
    netPosition: result.netPosition,
    netPositionLabel: result.netPositionLabel,
    capturedAt,
  };
}

type NetPositionProjector = typeof projectOfflineNetPositionSummary;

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

/** Use the same final rows in dashboard breakdowns and exported subtotals. */
function rebuildBreakdown(
  accounts: NetPositionAccount[],
  breakdown: { name: string; value: number }[],
  round2: (value: number) => number
) {
  const sums = new Map<string, number>();
  for (const row of accounts) sums.set(row.category, plusMoney(sums.get(row.category) ?? 0, row.value));
  breakdown.splice(
    0,
    breakdown.length,
    ...[...sums]
      .filter(([, value]) => value !== 0)
      .map(([name, value]) => ({ name, value: round2(value) }))
      .sort((a, b) => b.value - a.value)
  );
}

/** Show source-backed operating/mixing evidence, without adding a second
 * inventory adjustment to the balance sheet. */
async function readNetProfitErpReconciliation(p: {
  companyId: number;
  toDate: string | null | undefined;
  businessToday: string;
  ledgerStock: boolean;
  companyAccounts: { id: number; accountType: string; subType: string | null }[];
  excludedFromExpenses: Set<number>;
  inventoryExcludedAnomalyValue: number | undefined;
}) {
  const { companyId, toDate } = p;
  return {
    ...(await readErpNetPositionReconciliation(
      companyId,
      toDate || p.businessToday,
      !p.ledgerStock,
      !toDate,
      p.companyAccounts
        .filter((acc) => expenseCategory(acc.accountType, acc.subType) && !p.excludedFromExpenses.has(acc.id))
        .map((acc) => acc.id)
    )),
    inventoryExcludedAnomalyValue: toDate ? p.inventoryExcludedAnomalyValue : undefined,
  };
}

export function registerStatsNetProfitRoutes(app: Express) {
  app.get("/api/stats/net-profit", requireAuth, requireNonPOS, (req, res) => sendNetPositionResult(req, res));
  app.get(
    "/api/offline-reports/net-position-summary",
    requireAuth,
    requireNonPOS,
    requirePermission("mod_analytics"),
    requirePageAccess("page_dashboard"),
    async (req, res) => {
      if (!parseOfflineNetPositionSummaryQuery(req.query))
        return res.status(400).json({ message: "Use currency=USD and an optional ISO toDate" });
      if (!(await requireErpFinancialReportAccess(req, res, "sales", true))) return;
      if (!(await requireErpFinancialReportAccess(req, res, "stock", true))) return;
      return sendNetPositionResult(req, res, projectOfflineNetPositionSummary);
    }
  );
}

async function sendNetPositionResult(req: Request, res: Response, project?: NetPositionProjector) {
    try {
      if (req.query.inventoryReconciliation === "1") {
        try {
          return await sendInventoryReconciliation(req, res);
        } catch (error: unknown) {
          logger.warn("Inventory reconciliation evidence unavailable", { error });
          return res.status(503).json({ message: "Inventory reconciliation unavailable" });
        }
      }
      if (!project && await sendManagementBaselineOpening(req, res)) return;
      const netProfitIncomeStatementResult = await computeNetProfitIncomeStatement(req, res, project);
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

      // ── Merge stock accounts into one combined Inventory line ────────────────
      // "Stock In Hand (Inventory)" (computed from inventory table) and ledger
      // accounts like "Stock on Floor" (accountType: Asset) represent the same
      // physical stock and should appear as a single line in the breakdown.
      {
        const isStockEntry = (a: NetPositionAccount) => {
          const nl = (a.name || "").toLowerCase();
          const cat = (a.category || "").toLowerCase();
          return cat === "inventory" || nl.includes("stock in hand") || nl.includes("stock on floor");
        };
        const stockEntries = forUsAccounts.filter(isStockEntry);
        if (stockEntries.length > 1) {
          const combined = round2(stockEntries.reduce((s: number, a) => plusMoney(s, a.value), 0));
          for (let i = forUsAccounts.length - 1; i >= 0; i--) {
            if (isStockEntry(forUsAccounts[i])) forUsAccounts.splice(i, 1);
          }
          if (combined !== 0) {
            forUsAccounts.push({
              name: "Stock In Hand / Stock on Floor",
              code: "COMPUTED",
              value: combined,
              category: "Inventory",
            });
          }
        } else if (stockEntries.length === 1 && stockEntries[0].name !== "Stock In Hand / Stock on Floor") {
          stockEntries[0].name = "Stock In Hand / Stock on Floor";
        }
      }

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
      const spPosProfitAsOfDate = toDate || businessToday;
      const monthStart = `${spPosProfitAsOfDate.slice(0, 7)}-01`;
      const spPosProfitPeriodStartDate =
        spPosProfitBaselineDate && spPosProfitBaselineDate > monthStart ? spPosProfitBaselineDate : monthStart;
      if (isSpCompany) {
        spPosProfit = round2(
          await getSupplierPartnerPosProfit(companyId, spPosProfitPeriodStartDate, spPosProfitAsOfDate)
        );
      }

      // Owner's Capital for backward compatibility
      const profitAccounts = companyAccounts.filter((acc) => acc.accountType === "Profit");
      let ownersCapital = 0;
      for (const acc of profitAccounts) {
        const opening = toMoney(acc.openingBalance);
        const balance = accountBalances.get(acc.id) || { debit: 0, credit: 0 };
        ownersCapital = plusMoney(ownersCapital, opening.plus(balance.credit).minus(balance.debit));
      }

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
      res.json(project ? project(_result, { companyId, asOf: toDate || businessToday }) : _result);
    } catch (error: unknown) {
      sendNetProfitError(res, error);
    }
}
