/** One line of the migration reconciliation report. */
export interface ReconciliationArea {
  area: string;
  status: "PASS" | "FAIL" | "WARN";
  detail: string;
  mismatches?: string[];
}

export function getOverall(areas: ReconciliationArea[]): ReconciliationArea["status"] {
  return areas.some((a) => a.status === "FAIL") ? "FAIL" : areas.some((a) => a.status === "WARN") ? "WARN" : "PASS";
}

/** Passes when every source stock item is linked to a target item. */
export function checkStockMaster(unlinked: Array<Record<string, unknown>>): ReconciliationArea {
  const linked = unlinked.length === 0;
  return {
    area: "Stock master",
    status: linked ? "PASS" : "FAIL",
    detail: linked
      ? "All source stock items are linked to target."
      : `${unlinked.length} source item(s) have no target stock item link (showing up to 50).`,
    mismatches: unlinked.map((row) => `${row.code} — ${row.name}`),
  };
}
