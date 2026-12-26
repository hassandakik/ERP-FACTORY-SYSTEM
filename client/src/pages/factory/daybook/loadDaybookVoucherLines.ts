import { assertCompanyReadSnapshot, captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { apiRequest } from "@/lib/queryClient";
import type { DaybookEntry } from "./types";
import { factoryBooksText } from "@/i18n/catalog/factory-books";

type VoucherLine = { accountName?: string; debitAmount?: string; creditAmount?: string };

async function readVoucherLines(id: number): Promise<VoucherLine[]> {
  // apiRequest rejects a non-OK response; the caller reports any failure.
  const response = await apiRequest("GET", `/api/vouchers/${id}/view-entries`);
  const raw = await response.json();
  const rows = Array.isArray(raw) ? raw : raw?.entries;
  if (!Array.isArray(rows) || rows.length === 0) throw new Error(factoryBooksText("factory-books.voucherJournalHasNo"));
  return rows;
}

/** Read each journal once per export. The workbook follows entry order, independent of response order. */
export async function loadDaybookVoucherLines(entries: DaybookEntry[]) {
  const scope = captureCompanyReadSnapshot();
  const ids = new Set<number>();
  for (const entry of entries) {
    if (entry.referenceTable === "vouchers" && entry.referenceId) ids.add(entry.referenceId);
  }
  const vouchers = [...ids];
  const result = new Map<number, VoucherLine[]>();
  const concurrency = 4;
  for (let start = 0; start < vouchers.length; start += concurrency) {
    assertCompanyReadSnapshot(scope);
    const batch = vouchers.slice(start, start + concurrency);
    try {
      const rows = await Promise.all(batch.map(readVoucherLines));
      batch.forEach((id, index) => result.set(id, rows[index]));
    } catch {
      throw new Error(factoryBooksText("factory-books.couldNotVerifyAll"));
    }
  }
  assertCompanyReadSnapshot(scope);
  return result;
}
