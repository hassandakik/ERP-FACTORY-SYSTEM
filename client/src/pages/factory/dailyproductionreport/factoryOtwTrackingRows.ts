// Extracted from ./FactoryOtwTrackingTabModel.ts: filtering, sorting and summary totals of the OTW containers.
import { currencySymbol } from "@shared/currencyCatalog";
import { searchAny } from "@shared/searchNormalization";
import type { ContainerWithSupplier } from "../factoryotwtrackingtab/types";
import { calcDelayDays, containerCost, isOverdue, num } from "../factoryotwtrackingtab/utils";

export interface OtwFilters {
  supplierFilter: string;
  freightFilter: string;
  weightFilter: string;
  docsFilter: string;
  delayedFilter: string;
  search: string;
}

type CurrencyTotals = Record<string, { symbol: string; amount: number }>;

function matchesQuantityFilters(c: ContainerWithSupplier, freightFilter: string, weightFilter: string): boolean {
  if (freightFilter === "has_freight" && !(num(c.freight) > 0)) return false;
  if (freightFilter === "no_freight" && num(c.freight) > 0) return false;
  if (weightFilter === "has_weight" && !(num(c.totalKg) > 0)) return false;
  if (weightFilter === "no_weight" && num(c.totalKg) > 0) return false;
  return true;
}

function matchesDelayFilter(c: ContainerWithSupplier, delayedFilter: string): boolean {
  if (delayedFilter === "delayed" && calcDelayDays(c) === 0) return false;
  if (delayedFilter === "overdue" && !isOverdue(c)) return false;
  if (delayedFilter === "on_time" && (!c.arrivalDate || isOverdue(c))) return false;
  if (delayedFilter === "eta_missing" && !!c.arrivalDate) return false;
  return true;
}

function matchesDocsFilter(c: ContainerWithSupplier, docsFilter: string): boolean {
  if (docsFilter === "received" && !c.otwDocsReceived) return false;
  if (docsFilter === "not_received" && !!c.otwDocsReceived) return false;
  return true;
}

function matchesOtwFilters(c: ContainerWithSupplier, filters: OtwFilters): boolean {
  const { supplierFilter, search } = filters;
  if (supplierFilter !== "all" && String(c.supplierId ?? "none") !== supplierFilter) return false;
  if (!matchesQuantityFilters(c, filters.freightFilter, filters.weightFilter)) return false;
  if (!matchesDocsFilter(c, filters.docsFilter)) return false;
  if (!matchesDelayFilter(c, filters.delayedFilter)) return false;
  if (search.trim()) {
    if (!searchAny(search, c.containerNumber, c.supplierName)) return false;
  }
  return true;
}

function etaSortValue(c: ContainerWithSupplier, sortOrder: string): number {
  return c.arrivalDate ? new Date(c.arrivalDate).getTime() : sortOrder === "ETA_ASC" ? Infinity : -Infinity;
}

/** Filtered containers in the chosen order (ETA when asked, then supplier name). */
export function filterAndSortOtwContainers(
  otwContainers: ContainerWithSupplier[],
  filters: OtwFilters,
  sortOrder: string
): ContainerWithSupplier[] {
  const filtered = otwContainers.filter((c) => matchesOtwFilters(c, filters));
  return [...filtered].sort((a, b) => {
    if (sortOrder === "ETA_ASC" || sortOrder === "ETA_DESC") {
      const da = etaSortValue(a, sortOrder);
      const db = etaSortValue(b, sortOrder);
      if (da !== db) return sortOrder === "ETA_ASC" ? da - db : db - da;
    }
    const sa = (a.supplierName || "").toLowerCase();
    const sb = (b.supplierName || "").toLowerCase();
    return sa.localeCompare(sb);
  });
}

// Cost totals grouped by currency
function costByCurrencyOf(filtered: ContainerWithSupplier[]): CurrencyTotals {
  return filtered.reduce<Record<string, { symbol: string; amount: number }>>((acc, c) => {
    const { symbol, amount } = containerCost(c);
    const ccy = c.currencyCode || "USD";
    if (amount > 0) {
      if (!acc[ccy]) acc[ccy] = { symbol, amount: 0 };
      acc[ccy].amount += amount;
    }
    return acc;
  }, {});
}

// Freight totals grouped by currency
function freightByCurrencyOf(filtered: ContainerWithSupplier[]): CurrencyTotals {
  return filtered.reduce<Record<string, { symbol: string; amount: number }>>((acc, c) => {
    const freightAmt = num(c.freight);
    if (freightAmt <= 0) return acc;
    const ccy = c.freightCurrencyCode || c.currencyCode || "USD";
    const sym = currencySymbol(ccy);
    if (!acc[ccy]) acc[ccy] = { symbol: sym, amount: 0 };
    acc[ccy].amount += freightAmt;
    return acc;
  }, {});
}

// Commission totals grouped by currency — there's no dedicated Commission KPI card;
// instead its USD portion is folded into the "Total (USD)" card below so that card
// represents the full USD balance (container cost + freight + commission), matching
// how "Total (USD)" already implicitly combines cost-in-USD across containers.
function commissionByCurrencyOf(filtered: ContainerWithSupplier[]): CurrencyTotals {
  return filtered.reduce<Record<string, { symbol: string; amount: number }>>((acc, c) => {
    const commAmt = num(c.commissionAmount);
    if (commAmt <= 0) return acc;
    const ccy = c.commissionCurrencyCode || "USD";
    const sym = currencySymbol(ccy);
    if (!acc[ccy]) acc[ccy] = { symbol: sym, amount: 0 };
    acc[ccy].amount += commAmt;
    return acc;
  }, {});
}

/** Freight totals and the Total cards for the filtered containers. */
export function otwCurrencyTotals(filtered: ContainerWithSupplier[]) {
  const costByCurrency = costByCurrencyOf(filtered);
  const freightByCurrency = freightByCurrencyOf(filtered);
  const commissionByCurrency = commissionByCurrencyOf(filtered);
  // "Total (USD)" = USD-priced container cost + USD freight + USD commission.
  // Other currencies' Total cards are left as cost-only (freight/commission for those
  // currencies already appear on their own Freight (CCY) card, and commission has no
  // separate card at all, per request — its USD amount rolls into Total (USD) instead).
  const totalByCurrencyWithUsdBalance: Record<string, { symbol: string; amount: number }> = { ...costByCurrency };
  {
    const usdFreight = freightByCurrency.USD?.amount || 0;
    const usdCommission = commissionByCurrency.USD?.amount || 0;
    const extraUsd = usdFreight + usdCommission;
    if (extraUsd > 0) {
      const existing = totalByCurrencyWithUsdBalance.USD;
      totalByCurrencyWithUsdBalance.USD = {
        symbol: existing?.symbol || currencySymbol("USD"),
        amount: (existing?.amount || 0) + extraUsd,
      };
    }
  }
  return { freightByCurrency, totalByCurrencyWithUsdBalance };
}

/** Status and ETA counts for the summary cards. */
export function otwSummaryCounts(otwContainers: ContainerWithSupplier[], filtered: ContainerWithSupplier[]) {
  return {
    inTransit: otwContainers.filter((c) => c.status === "IN_TRANSIT").length,
    arrived: otwContainers.filter((c) => c.status === "ARRIVED").length,
    delayed: otwContainers.filter((c) => calcDelayDays(c) > 0).length,
    docsReceived: filtered.filter((c) => !!c.otwDocsReceived).length,
    totalWeight: filtered.reduce((sum, c) => sum + num(c.totalKg), 0),
    onTime: otwContainers.filter((c) => !!c.arrivalDate && !isOverdue(c)).length,
    missingEta: otwContainers.filter((c) => !c.arrivalDate).length,
  };
}

export function countActiveOtwFilters(filters: OtwFilters, sortOrder: string): number {
  const { supplierFilter, freightFilter, weightFilter, docsFilter, delayedFilter, search } = filters;
  return (
    [supplierFilter, freightFilter, weightFilter, docsFilter, delayedFilter].filter((v) => v !== "all").length +
    (search.trim() ? 1 : 0) +
    (sortOrder !== "DEFAULT" ? 1 : 0)
  );
}
