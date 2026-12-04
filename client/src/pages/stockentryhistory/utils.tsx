import { pageLanguage } from "@/i18n/pageLanguage";
import { translateApplicationText } from "@/i18n/applicationTranslations";
/**
 * Pure helpers and lookup tables for the StockEntryHistory page.
 *
 * Extracted from StockEntryHistory.tsx during the Phase 4 god-file split.
 */

import { assertCompanyReadSnapshot, captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import type { GroupRow, MatrixRow, StockEntryHistoryPage, WorkerMatrix } from "./types";

export const STATUS_OPTIONS = [
  "PENDING_PRESSING",
  "LABEL_PRINTED",
  "PRESSED",
  "FINALIZED",
  "IN_STOCK",
  "RESERVED",
  "RESERVED_FOR_ORDER",
  "SOLD",
  "REPACKED",
  "DISPATCHED",
  "DELETED",
];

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
        translateApplicationText("stockEntryHistory.pageFailed", pageLanguage())
          .replace("{page}", String(page))
          .replace("{status}", String(response.status))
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
        translateApplicationText("stockEntryHistory.invalidPage", pageLanguage()).replace("{page}", String(page))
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

export function buildWorkerMatrix(filteredGroups: GroupRow[]): WorkerMatrix {
  const workerSet = new Set<string>();
  const productMap = new Map<string, Record<string, number>>();

  for (const g of filteredGroups) {
    for (const b of g.bales) {
      const productLabel = b.productName
        ? b.articleCode
          ? `${b.productName} (${b.articleCode})`
          : b.productName
        : "—";
      const workerKey = b.workerName || "Unassigned";

      workerSet.add(workerKey);

      if (!productMap.has(productLabel)) productMap.set(productLabel, {});
      const row = productMap.get(productLabel)!;
      row[workerKey] = (row[workerKey] || 0) + 1;
    }
  }

  const named: string[] = [];
  let hasUnassigned = false;
  for (const w of workerSet) {
    if (w === "Unassigned") hasUnassigned = true;
    else named.push(w);
  }
  named.sort((a, b) => a.localeCompare(b));
  const workers = hasUnassigned ? [...named, "Unassigned"] : named;

  const rows: MatrixRow[] = Array.from(productMap.entries())
    .map(([productLabel, counts]) => ({
      productLabel,
      counts,
      total: Object.values(counts).reduce((s, v) => s + v, 0),
    }))
    .sort((a, b) => a.productLabel.localeCompare(b.productLabel));

  const workerTotals: Record<string, number> = {};
  for (const w of workers) workerTotals[w] = 0;
  for (const row of rows) {
    for (const w of workers) {
      workerTotals[w] = (workerTotals[w] || 0) + (row.counts[w] || 0);
    }
  }

  const grandTotal = rows.reduce((s, r) => s + r.total, 0);

  return { workers, rows, workerTotals, grandTotal };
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
  const date = new Date(normalizeHistoryTimestamp(iso));
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export function formatHistoryTime(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(normalizeHistoryTimestamp(iso));
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
