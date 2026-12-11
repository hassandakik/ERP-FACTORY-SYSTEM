/** A capped or partially loaded response must never be treated as the full report. */
export function completeStockFlowRows<T>(data: { rows: T[]; total: number; page: number; truncated: boolean } | undefined): boolean {
  return !!data && data.truncated === false && data.page === 1 && Number.isSafeInteger(data.total) &&
    data.total >= 0 && Array.isArray(data.rows) && data.rows.length === data.total;
}
