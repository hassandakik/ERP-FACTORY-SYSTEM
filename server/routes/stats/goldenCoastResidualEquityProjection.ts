import type { Express } from "express";
import { round2, type AccountBalance } from "../../netPositionHelper";
import { logger } from "../../lib/logger";
import { storage } from "../../storage";
import { loadNetProfitData } from "../../services/stats/netProfitDataLoad";
import {
  separateGoldenCoastSalesCash,
  numberValue,
  goldenCoastRoles,
  type LedgerRow,
  type DisplayAccount,
  type NetProfitResponse,
} from "./separateGoldenCoastSalesCash";
import { projectGoldenCoastPartnerEquity } from "./projectGoldenCoastPartnerEquity";
export { goldenCoastPartnerClaim } from "./projectGoldenCoastPartnerEquity";

function addBreakdown(accounts: DisplayAccount[]): Array<{ name: string; value: number }> {
  const totals = new Map<string, number>();
  for (const account of accounts) {
    const category = account.category || "Other";
    totals.set(category, round2((totals.get(category) || 0) + numberValue(account.value)));
  }
  return [...totals.entries()]
    .filter(([, value]) => Math.abs(value) >= 0.005)
    .map(([name, value]) => ({ name, value: round2(value) }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Golden Coast Net Position is an Excel-style presentation of the live ledger:
 *
 *   GC Sales Cash is shown as debit-side Cash under What We Have
 *   HADI Intercompany is hidden on this view to avoid double-counting that cash
 *   Customer balances are excluded from this Supplier Partner Net Position view
 *   Fresh Start FZ Equity = Net Position - Hassan Dakik Equity
 *
 * The canonical GC Sales Cash ledger remains a credit-normal liability for
 * posting, settlement, and every non-Net-Position accounting workflow. This
 * projection only flips its display side and never mutates ledger data.
 *
 * Fresh Start is intentionally the balance-sheet residual. No synthetic
 * "Current Period Earnings (Unclosed)" line is manufactured to force the
 * partner-capital ledgers to reconcile with the balance sheet.
 */
export function projectGoldenCoastResidualEquity(input: {
  body: NetProfitResponse;
  companyAccounts: LedgerRow[];
  accountBalances: Map<number, AccountBalance>;
}): NetProfitResponse {
  const goldenCoastSalesCashResult = separateGoldenCoastSalesCash(input);
  if (goldenCoastSalesCashResult.done) return goldenCoastSalesCashResult.value;
  const { body, accountBalances, roles, forUsAccounts, onUsAccounts, gcSalesCashNetPositionValue, gcSalesCashPayable } =
    goldenCoastSalesCashResult;
  let { forUsTotal, onUsTotal } = goldenCoastSalesCashResult;

  const goldenCoastPartnerEquityResult = projectGoldenCoastPartnerEquity({
    forUsAccounts,
    onUsAccounts,
    body,
    roles,
    accountBalances,
    onUsTotal,
    forUsTotal,
    gcSalesCashPayable,
    gcSalesCashNetPositionValue,
  });
  const { netPosition, equity } = goldenCoastPartnerEquityResult;
  onUsTotal = goldenCoastPartnerEquityResult.onUsTotal;
  forUsTotal = goldenCoastPartnerEquityResult.forUsTotal;

  // Defensive final presentation filter. A correction journal retains its
  // original suspense line for audit, while Net Position excludes that line
  // both from the visible account groups AND from its balance-sheet totals.
  const correctionSuspenseIds = new Set(
    roles.active.filter((account) => account.subType === "sp_profit_correction_suspense").map((account) => account.id)
  );
  const isCorrectionSuspense = (account: DisplayAccount): boolean =>
    (account.id != null && correctionSuspenseIds.has(account.id)) ||
    (account.code || "").toUpperCase() === "SP-PROFIT-ADJ-SUSPENSE" ||
    account.name.trim().toLowerCase() === "sp profit correction suspense";
  const visibleForUsAccounts = forUsAccounts.filter((account) => !isCorrectionSuspense(account));
  const visibleOnUsAccounts = onUsAccounts.filter((account) => !isCorrectionSuspense(account));

  const forUsBreakdown = addBreakdown(visibleForUsAccounts);
  const onUsBreakdown = addBreakdown(visibleOnUsAccounts);
  const netPositionBreakdown = {
    ...(body.netPositionBreakdown || {}),
    assets: { total: forUsTotal, breakdown: forUsBreakdown },
    liabilities: { total: onUsTotal, breakdown: onUsBreakdown },
    equity,
    netPosition,
  };

  return {
    ...body,
    forUs: {
      ...body.forUs,
      total: forUsTotal,
      breakdown: forUsBreakdown,
      accounts: visibleForUsAccounts,
    },
    onUs: {
      ...body.onUs,
      total: onUsTotal,
      breakdown: onUsBreakdown,
      accounts: visibleOnUsAccounts,
    },
    equity,
    netPosition,
    netWorth: netPosition,
    netPositionLabel: netPosition >= 0 ? "Net Assets" : "Net Liabilities",
    netPositionBreakdown,
    forUsTotal,
    onUsTotal,
  };
}

/**
 * Installs a response projection immediately before the existing Net Profit
 * route. The accounting engine stays unchanged for every other company type.
 */
export function registerGoldenCoastResidualEquityProjection(app: Express): void {
  app.use("/api/stats/net-profit", async (req, res, next) => {
    if (req.method !== "GET" || req.query.inventoryReconciliation === "1") return next();
    const companyId = req.session.currentCompanyId;
    if (!companyId) return next();

    try {
      // Every company passes here: load the ledger only for the type this projection is for.
      const company = await storage.getCompanyById(companyId);
      if (company?.companyType !== "supplier_partner") return next();
      const toDate = req.query.toDate ? String(req.query.toDate) : null;
      const reportData = await loadNetProfitData(companyId, toDate);
      if (!goldenCoastRoles(reportData.companyAccounts as LedgerRow[])) return next();

      const originalJson = res.json.bind(res);
      res.json = ((body: NetProfitResponse) =>
        originalJson(
          projectGoldenCoastResidualEquity({
            body,
            companyAccounts: reportData.companyAccounts as LedgerRow[],
            accountBalances: reportData.accountBalances,
          })
        )) as typeof res.json;
    } catch (error) {
      logger.warn("Golden Coast balance-sheet projection unavailable; using base Net Position response", { error });
    }

    return next();
  });
}
