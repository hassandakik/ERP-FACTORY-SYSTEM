// Extracted from ./statsNetProfitRoutes.ts: a stage of statsNetProfitRoutes.
import { erpNetPositionPartyOptions, isSupplierPartnerCompany } from "../../services/accounting/netPositionRules";
import { classifyErpNetPosition } from "../../services/accounting/erpNetPositionClassifier";
import { db } from "../../db";
import { latestQuote } from "../../services/fx/exchangeRateService";
import { _getCached } from "../../services/shared/ttlCache";
import { loadNetProfitData } from "../../services/stats/netProfitDataLoad";
import { getNetPositionCurrencySummary } from "../../services/accounting/netPositionCurrency";
import { loadNetPositionParties } from "../../services/accounting/balances/netPositionParties";
import { storage } from "../../storage";
import { isInventoryValuationOnlyAccount } from "../../lib/inventoryPnlAccounts";
import { minusMoney, roundCents, toMoney } from "../../lib/money";
import type { Request, Response } from "express";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

function loadNetProfitPartiesAndSettings(
  companyId: number,
  toDate: string | null,
  isSupplierPartner: boolean,
  canonicalErpPayroll: boolean
) {
  return Promise.all([
    loadNetPositionParties(companyId, {
      ...erpNetPositionPartyOptions("live", toDate, isSupplierPartner),
      canonicalErpPayroll,
    }),
    isSupplierPartner ? storage.getCompanySettings(companyId) : undefined,
  ]);
}

type CachedResultProjector = (
  result: Record<string, unknown>,
  meta: { companyId: number; asOf: string }
) => Record<string, unknown>;

type PositionAccount = Awaited<ReturnType<typeof classifyErpNetPosition>>["classified"]["onUsAccounts"][number];

function isAccruedRent(a: PositionAccount) {
  const code = (a.code || "").toUpperCase();
  return (
    (a.classificationName ?? a.name ?? "").toLowerCase().includes("accrued rent") ||
    /^(?:ACCR-RENT-PAY|ACC-RENT-PAY|ACCRUED_RENT_PAYABLE)(?:-|$)/.test(code)
  );
}

function isPrepaidRent(a: PositionAccount) {
  return (
    (a.classificationName ?? a.name ?? "").toLowerCase().includes("prepaid rent") ||
    /^(?:PREPAID-RENT|PREP-RENT)(?:-|$)/i.test(a.code || "")
  );
}

/** Takes the accounts the rule applies to out of the list and its category totals, and returns the remaining total. */
function excludeAccounts(
  accounts: PositionAccount[],
  total: number,
  categoryTotals: Record<string, number>,
  round2: typeof roundCents,
  rule: { applies: (a: PositionAccount) => boolean; categoryKey: (a: PositionAccount) => string }
) {
  let remaining = total;
  for (let i = accounts.length - 1; i >= 0; i--) {
    const a = accounts[i];
    if (!rule.applies(a)) continue;
    remaining = round2(minusMoney(remaining, a.value));
    const catKey = rule.categoryKey(a);
    if (categoryTotals[catKey] !== undefined) {
      categoryTotals[catKey] = round2(minusMoney(categoryTotals[catKey], a.value));
      if (Math.abs(categoryTotals[catKey]) < 0.01) delete categoryTotals[catKey];
    }
    accounts.splice(i, 1);
  }
  return remaining;
}

export async function statsNetProfitRoutesStep({
  req,
  res,
  projectCachedResult,
}: {
  req: Request;
  res: Response;
  projectCachedResult?: CachedResultProjector;
}) {
  const companyId = req.session.currentCompanyId;
  if (!companyId) {
    return { done: true as const, value: sendNoCompanySelected(res) };
  }

  // Balance-sheet "as of" date — cumulative approach (everything up to toDate)
  // fromDate is accepted but intentionally ignored for balance-sheet accounts;
  // the balance sheet is always a point-in-time snapshot (as of toDate), not a period.
  const toDate = req.query.toDate ? String(req.query.toDate) : null;

  // Rounding helper — defined early so it is available throughout the handler
  const round2 = roundCents;

  // Fetch company to know its base currency (CFA vs USD)
  // Check the 30-second TTL cache before touching the DB
  // Monthly SP display uses the business day rather than the Render server's
  // UTC midnight. GC operates in Lebanon unless a company timezone is set.
  const businessToday = currentBusinessDate();
  const { _cacheKey, freshStockRead, _cached } = resolveNetProfitCache(companyId, toDate, businessToday, req);
  if (_cached) {
    const cachedResult = _cached as Record<string, unknown>;
    return {
      done: true as const,
      value: res.json(
        projectCachedResult
          ? projectCachedResult(cachedResult, { companyId, asOf: toDate || businessToday })
          : cachedResult
      ),
    };
  }
  if (!toDate || freshStockRead) res.setHeader?.("Cache-Control", "private, no-store");

  // All the report's raw inputs - company row, ledger accounts and the three
  // grouped balance maps - are loaded in ./netProfitDataLoad.
  const [netPositionCurrency, reportData] = await Promise.all([
    getNetPositionCurrencySummary(companyId, toDate),
    // Live P&L is as-of the Beirut business day. All-time supplier/creditor
    // and balance-sheet maps remain unchanged in the data loader.
    loadNetProfitData(companyId, toDate, businessToday),
  ]);
  const { companyRecord, companyAccounts, companyBaseCurrency, accountBalances, profitAndLossBalances } = reportData;

  // ============ NET POSITION CALCULATION ============
  // Uses shared helper (netPositionHelper.ts) – single source of truth for
  // the asset vs liability classification formula used by both ERP and Factory.

  // One supplier-inclusion rule (wave 13, owner decision 2): supplier payables
  // count in the posting company, parent link or not.
  // Build excluded-from-expenses set (needed for the P&L expense pass below)
  const excludedFromExpenses = expenseExcludedAccountIds(companyAccounts);

  // 1. Classify balance-sheet accounts (assets vs liabilities) via shared helper.
  // SP formula: What We Have = Cash + Customer A/R + Stock (from inventory table); What We Owe includes supplier cash payable and Loan/Loans balances.
  // Other SP ledger accounts (OTW, prepaid, intercompany, clearing accounts, etc.) remain excluded unless explicitly part of the formula.
  // For non-SP: exclude sp_stock (inventory table is authoritative) and sp_cost_clearing (double-counts).
  // All of it is the "live" profile of netPositionRules.ts.
  const isSupplierPartner = isSupplierPartnerCompany(companyRecord?.companyType);
  const equityIncludedInNetPosition = isSupplierPartner;
  // Customers, suppliers and employees come from the one balance engine
  // (services/accounting/balances/netPositionParties.ts): effective-date
  // basis, master openings with their side, each line counted once.
  // Supplier-partner companies exclude customers by design. Amounts not in
  // the ledger are reported in `notInLedger`, never in the totals.
  const [parties, companySettings] = await loadNetProfitPartiesAndSettings(
    companyId,
    toDate,
    isSupplierPartner,
    companyRecord?.companyType === "erp"
  );
  // Ledger accounts a customer owns are left out: the engine rolls them
  // into the customer line added below.
  const { classified, equity, ledgerStock, retailStock } = await classifyErpNetPosition({
    companyId,
    companyType: companyRecord?.companyType,
    companyName: companyRecord?.name,
    toDate,
    companyAccounts,
    accountBalances,
    customerLedgerIds: parties.customerLedgerIds,
    report: "live",
  });
  let forUsTotal = classified.forUsTotal;
  let onUsTotal = classified.onUsTotal;
  const forUsAccounts = classified.forUsAccounts;
  const onUsAccounts = classified.onUsAccounts;
  const categoryTotals = classified.categoryTotals;

  // Exclude ledger-based "Accrued Rent Payable" — the computed rentPayable
  // (expected − paid up to asOf) is always more accurate than the accrual-
  // scheduler-dependent ledger account. Strip it here before any totals are used.

  onUsTotal = excludeAccounts(onUsAccounts, onUsTotal, categoryTotals, round2, {
    applies: isAccruedRent,
    categoryKey: (a) => `liability_${a.category || a.name}`,
  });

  // Exclude ledger-based "Prepaid Rent" accounts — the rental-shops calculation
  // below (propertyContracts: paid − expected) is always the authoritative source
  // for prepaid rent. Keeping both would double-count it.

  forUsTotal = excludeAccounts(forUsAccounts, forUsTotal, categoryTotals, round2, {
    applies: isPrepaidRent,
    categoryKey: (a) => `asset_${a.category}`, // whichever bucket it landed in, typically "asset_Asset"
  });

  // CFA revaluation: Cash accounts hold physical CFA units whose USD worth changes with the rate.
  // Expenses, loans, receivables are locked at their historical CFA values — do NOT revalue them.
  // Only revalue if this company's base currency IS CFA (not a USD company that happens to have
  // a CFA exchange rate stored for reference/inter-company purposes).
  // The latest saved USD→CFA quote (exact pair, any date), from the one rate store (audit 4.5).
  const cfaQuote =
    companyBaseCurrency === "CFA"
      ? await latestQuote(db, { companyId, store: "company", quotedCurrency: "CFA", direction: "UNITS_PER_USD" })
      : null;
  const currentCfaRate = cfaQuote ? toMoney(cfaQuote.storedRate).toNumber() : 0;

  // Legacy non-base balances are intentionally not revalued here. Only the
  // dedicated cash/bank middleware may apply the current rate, and it
  // exposes null/provisional values when the native history is unresolved.

  // 2. Process income and expense accounts for the P&L breakdown (ERP-specific)
  //    The helper skips expense/income types; we handle them here, classified
  //    by the shared classifier (Indirect Income in either storage form,
  //    Revenue and mis-cased types are income; Government Taxes is an expense).
  const expensesTotal = 0;
  const incomeTotal = 0;
  const expensesAccounts: { id: number; name: string; code: string; value: number; category: string }[] = [];
  const incomeAccounts: { id: number; name: string; code: string; value: number; category: string }[] = [];

  return {
    done: false as const,
    companyId,
    toDate,
    round2,
    businessToday,
    _cacheKey,
    netPositionCurrency,
    companySettings,
    companyRecord,
    companyAccounts,
    accountBalances,
    profitAndLossBalances,
    excludedFromExpenses,
    equityIncludedInNetPosition,
    parties,
    ledgerStock,
    retailStock,
    equity,
    forUsTotal,
    onUsTotal,
    forUsAccounts,
    onUsAccounts,
    categoryTotals,
    currentCfaRate,
    expensesTotal,
    incomeTotal,
    expensesAccounts,
    incomeAccounts,
  };
}

function buildLocalDateParts() {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Beirut",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
}

function currentBusinessDate() {
  const localDateParts = buildLocalDateParts();
  const localPart = (key: string) => localDateParts.find((part) => part.type === key)?.value || "";
  return `${localPart("year")}-${localPart("month")}-${localPart("day")}`;
}

function expenseExcludedAccountIds(companyAccounts: Awaited<ReturnType<typeof loadNetProfitData>>["companyAccounts"]) {
  const importChargesParent = companyAccounts.find((acc) => acc.code === "IMPORT_CHARGES");
  const excludedFromExpenses = new Set<number>();
  if (importChargesParent) {
    excludedFromExpenses.add(importChargesParent.id);
    for (const acc of companyAccounts) {
      if (acc.parentId === importChargesParent.id) excludedFromExpenses.add(acc.id);
    }
  }
  for (const acc of companyAccounts) {
    if (acc.code === "PURCHASES" || acc.code?.startsWith("PURCHASES_") || isInventoryValuationOnlyAccount(acc)) {
      excludedFromExpenses.add(acc.id);
    }
  }
  return excludedFromExpenses;
}

function resolveNetProfitCache(companyId: number, toDate: string | null, businessToday: string, req: Request) {
  const reconciliationCacheSuffix = req.query.reconcile === "1" ? ":reconciliation" : "";
  const _cacheKey = `net-profit:${companyId}:${toDate || ""}:${toDate ? "historical" : businessToday.slice(0, 7)}${reconciliationCacheSuffix}`;
  // Live financial USD presentation depends on a company-specific dated
  // rate that may have been saved on another Render worker. A process-
  // local TTL is not a reliable rate revision fence; rebuild live reads.
  // Dated historical snapshots use locked posted USD and may remain cached.
  const freshStockRead = req.query.stockAdjustments === "1";
  const _cached = toDate && !freshStockRead ? _getCached(_cacheKey) : null;
  return { _cacheKey, freshStockRead, _cached };
}
