// Extracted from ./useFactoryDaybookFiltersModel.ts: pure filtering, grouping and deep-link lookup of Daybook entries.
import { searchAny } from "@shared/searchNormalization";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";
import type { DaybookEntry, DisplayEntry } from "./types";
import { parseBalesMeta, expandBaleEntries, formatDaybookDescription, formatTxType } from "./daybookUtils";
import type { CondensedRow } from "./useFactoryDaybookModel";

export interface DaybookEntryFilters {
  isAdminOrOwner: boolean;
  role: string | undefined;
  userId: number | undefined;
  statusFilter: string;
  debouncedSearchQuery: string;
  minAmount: string;
  maxAmount: string;
  sortOrder: string;
}

function filterByAmountRange<T extends DaybookEntry>(entries: T[], minAmount: string, maxAmount: string): T[] {
  const minAmt = minAmount ? parseFloat(minAmount) : null;
  const maxAmt = maxAmount ? parseFloat(maxAmount) : null;
  if (minAmt === null && maxAmt === null) return entries;
  return entries.filter((e) => {
    const amt = parseFloat(e.amountCurrency || "0");
    if (minAmt !== null && amt < minAmt) return false;
    if (maxAmt !== null && amt > maxAmt) return false;
    return true;
  });
}

function sortByEffectiveDate<T extends DaybookEntry>(entries: T[], sortOrder: string): T[] {
  return [...entries].sort((a, b) => {
    const aDate = a.effectiveDate || a.txDate;
    const bDate = b.effectiveDate || b.txDate;
    const dateCmp = aDate.localeCompare(bDate) || a.id - b.id;
    return sortOrder === "desc" ? -dateCmp : dateCmp;
  });
}

/** Client-side filters (ownership, search, amount range, status) and date order. */
export function filterDaybookEntries<T extends DaybookEntry>(entries: T[], filters: DaybookEntryFilters): T[] {
  let result = entries;
  // Always hide worker edit audit entries
  result = result.filter((e) => e.txType !== "WORKER_EDITED");
  // Non-admins only see their own entries (View Only users are observers — they see everything)
  const ownEntriesUserId = filters.userId;
  if (!filters.isAdminOrOwner && !isExistingRecordReadOnlyRole(filters.role) && ownEntriesUserId) {
    result = result.filter((e) => e.createdBy === ownEntriesUserId);
  }
  if (filters.statusFilter === "exclude") result = result.filter((e) => !e.optional);
  else if (filters.statusFilter === "only") result = result.filter((e) => e.optional);
  if (filters.debouncedSearchQuery.trim()) {
    result = result.filter((e) =>
      searchAny(filters.debouncedSearchQuery, formatDaybookDescription(e), formatTxType(e.txType), e.txType)
    );
  }
  result = filterByAmountRange(result, filters.minAmount, filters.maxAmount);
  return sortByEffectiveDate(result, filters.sortOrder);
}

/** Entries grouped by date, transaction type and currency (bale stock entries count their bales). */
export function groupCondensedDaybookRows(
  filteredEntries: DaybookEntry[],
  preserveInputOrder = false
): CondensedRow[] {
  const grouped: Record<string, CondensedRow> = {};
  filteredEntries.forEach((e) => {
    const eDate = e.effectiveDate || e.txDate;
    const key = `${eDate}|${e.txType}|${e.currencyCode}`;
    if (!grouped[key]) {
      grouped[key] = {
        date: eDate,
        txType: e.txType,
        currencyCode: e.currencyCode,
        count: 0,
        totalAmountCurrency: 0,
        fxRateToUsd: e.fxRateToUsd,
        totalAmountUsd: 0,
        key,
      };
    }
    // Count individual bales for BALE_STOCK_ENTRY so the count reflects bales not batches
    const baleCount = e.txType === "BALE_STOCK_ENTRY" ? Math.max(parseBalesMeta(e).length, 1) : 1;
    grouped[key].count += baleCount;
    grouped[key].totalAmountCurrency += parseFloat(e.amountCurrency || "0");
    grouped[key].totalAmountUsd += parseFloat(e.amountUsd || "0");
    if (grouped[key].fxRateToUsd !== e.fxRateToUsd) grouped[key].fxRateToUsd = null;
  });
  const rows = Object.values(grouped);
  if (preserveInputOrder) return rows;
  return rows.sort((a, b) => {
    if (b.date !== a.date) return b.date.localeCompare(a.date);
    return a.txType.localeCompare(b.txType);
  });
}

export function entriesForCondensedRow(filteredEntries: DaybookEntry[], rowKey: string): DisplayEntry[] {
  const [date, txType, currencyCode] = rowKey.split("|");
  const raw = filteredEntries.filter(
    (e) => (e.effectiveDate || e.txDate) === date && e.txType === txType && e.currencyCode === currencyCode
  );
  if (txType === "BALE_STOCK_ENTRY") {
    return raw.map((e) => ({ ...e, _vKey: String(e.id), _source: e }) as DisplayEntry);
  }
  return expandBaleEntries(raw);
}

/** The entry named by ?entryId= (or else ?voucherId=) in the page URL, with the parameter that found it. */
export function findDeepLinkedEntry<T extends DaybookEntry>(
  entries: T[]
): { entry: T; param: "entryId" | "voucherId" } | null {
  const params = new URLSearchParams(window.location.search);
  const entryId = parseInt(params.get("entryId") ?? "");
  const voucherId = parseInt(params.get("voucherId") ?? "");
  if (!isNaN(entryId) && entryId !== 0) {
    const found = entries.find((e) => e.id === entryId);
    return found ? { entry: found, param: "entryId" } : null;
  }
  if (!isNaN(voucherId) && voucherId !== 0) {
    const found = entries.find((e) => e.referenceId === voucherId);
    return found ? { entry: found, param: "voucherId" } : null;
  }
  return null;
}
