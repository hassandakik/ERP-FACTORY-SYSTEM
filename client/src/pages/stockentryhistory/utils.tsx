import { formatDateTime, parseDateValue } from "@/lib/format";
import { pageLanguage } from "@/i18n/pageLanguage";
import { translateApplicationText } from "@/i18n/applicationTranslations";
/**
 * Pure helpers and lookup tables for the StockEntryHistory page.
 *
 * Extracted from StockEntryHistory.tsx during the Phase 4 god-file split.
 */

import { assertCompanyReadSnapshot, captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import type { GroupRow, StockEntryHistoryPage } from "./types";

/** Fetches all matching detail pages with at most two requests in flight. */
export async function fetchAllStockEntryHistoryPages(
  baseParams: URLSearchParams,
  signal?: AbortSignal
): Promise<GroupRow[]> {
  const company = captureCompanyReadSnapshot();
  function checkScope() {
    signal?.throwIfAborted();
    assertCompanyReadSnapshot(company);
  }
  async function fetchPage(page: number): Promise<StockEntryHistoryPage> {
    checkScope();
    const params = new URLSearchParams(baseParams);
    params.set("page", String(page));
    params.set("limit", "250");
    const response = await fetch(`/api/factory/bales/stock-entry-history?${params}`, {
      credentials: "include",
      signal,
    });
    if (!response.ok)
      throw new Error(
        translateApplicationText("stockEntryHistory.pageFailed", pageLanguage(), {
          page: String(page),
          status: String(response.status),
        })
      );
    const data: StockEntryHistoryPage = await response.json();
    checkScope();
    if (
      !Array.isArray(data?.items) ||
      !Number.isSafeInteger(data.totalPages) ||
      data.totalPages < 0 ||
      (data.totalPages === 0 && data.items.length > 0)
    ) {
      throw new Error(
        translateApplicationText("stockEntryHistory.invalidPage", pageLanguage(), { page: String(page) })
      );
    }
    return data;
  }

  const firstPage = await fetchPage(1);
  const items = [...firstPage.items];
  for (let page = 2; page <= firstPage.totalPages; page += 2) {
    const pages = [fetchPage(page)];
    if (page < firstPage.totalPages) pages.push(fetchPage(page + 1));
    for (const result of await Promise.all(pages)) items.push(...result.items);
  }
  checkScope();
  return items;
}

export function formatDailyNum(val: number): string {
  if (val === 0) return "0";
  return val % 1 === 0 ? val.toFixed(0) : parseFloat(val.toFixed(3)).toString();
}

function normalizeHistoryTimestamp(iso: string): string {
  const trimmed = iso.trim();
  if (!trimmed) return trimmed;
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed) ? trimmed : `${trimmed}Z`;
}

export function formatHistoryDateTime(iso: string | null): string {
  if (!iso) return "—";
  return formatDateTime(parseDateValue(normalizeHistoryTimestamp(iso)), { placeholder: "—" });
}

export function formatHistoryTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(normalizeHistoryTimestamp(iso));
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
