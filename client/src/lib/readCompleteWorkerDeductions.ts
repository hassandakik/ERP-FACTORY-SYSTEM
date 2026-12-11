import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "./companyCacheScope";

/** Only publish a complete bounded list. Never calculate payroll totals from one legacy page. */
export async function readCompleteWorkerDeductions<T extends { id: number }>(companyId: number, signal?: AbortSignal): Promise<T[]> {
  const snapshot = captureCompanyReadSnapshot();
  const rows: T[] = [];
  const ids = new Set<number>();
  let expected: number | null = null;
  for (let page = 1; ; page++) {
    const params = new URLSearchParams({ companyId: String(companyId), page: String(page), limit: "100" });
    const res = await fetch("/api/factory/worker-deductions?" + params, { credentials: "include", signal });
    if (!res.ok) throw new Error("Failed to load worker deductions");
    const result = await res.json();
    assertCompanyReadSnapshot(snapshot);
    if (!Array.isArray(result.items) || result.page !== page || !Number.isSafeInteger(result.total) || result.total < 0 || typeof result.hasMore !== "boolean")
      throw new Error("Invalid deduction page");
    if (result.total > 10000) throw new Error("Deduction history exceeds 10,000 rows; a paged report is required.");
    if (expected !== null && expected !== result.total) throw new Error("Deduction history changed during loading; refresh.");
    expected = result.total;
    for (const row of result.items as (T & { companyId?: number })[]) {
      if (!Number.isSafeInteger(row.id) || ids.has(row.id) || row.companyId !== companyId)
        throw new Error("Deduction page scope or identity mismatch; refresh.");
      ids.add(row.id);
      rows.push(row);
    }
    if (!result.hasMore) {
      if (rows.length !== expected) throw new Error("Deduction history is incomplete; refresh.");
      return rows;
    }
    if (!result.items.length || rows.length >= result.total) throw new Error("Deduction pagination is inconsistent; refresh.");
  }
}
