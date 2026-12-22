import type { PostOffloadHistoricalReplayResult } from "../post-offload-historical-replay/postOffloadHistoricalReplay";
import { closeEnough, parseDecimal } from "./postOffloadReconciliationReconcileActiveVoucher";

export function checkUndoLog(undoLogId: number, undoIssues: string[], undoAlreadyUndone: boolean) {
  if (!undoLogId) undoIssues.push("exact historical replay undo snapshot is missing");
  if (undoAlreadyUndone) undoIssues.push("exact historical replay undo snapshot has already been used");
}

export function checkInventory(
  rawStockRowsChecked: number,
  inventoryIssues: string[],
  container: { id: number; rate_per_kg_usd: string | null },
  rawStockResult: { rows: { id: number; cost_per_kg_usd: string | null }[]; rowCount: number | null },
  historicalReplay: PostOffloadHistoricalReplayResult | null
) {
  if (rawStockRowsChecked === 0) {
    inventoryIssues.push("container has no linked raw-stock row");
  }

  const expectedContainerRate = parseDecimal(container.rate_per_kg_usd);
  for (const row of rawStockResult.rows) {
    if (!closeEnough(parseDecimal(row.cost_per_kg_usd), expectedContainerRate, "0.000001")) {
      inventoryIssues.push(`raw-stock ${row.id}: cost per kg does not match the container canonical USD rate`);
    }
  }
  if (!historicalReplay) {
    inventoryIssues.push("historical replay result is missing from the post-offload response");
  } else if (historicalReplay.status === "blocked" || historicalReplay.status === "failed") {
    inventoryIssues.push(
      `historical supplier-cost replay ${historicalReplay.status}: ${historicalReplay.reason || "repair required"}`
    );
  }
}

export function checkCharges(chargesChecked: number, accountingIssues: string[]) {
  if (chargesChecked === 0) {
    accountingIssues.push("container has no post-offload charge rows to reconcile");
  }
}

export function readContainer(containerResult: {
  rows: { id: number; rate_per_kg_usd: string | null }[];
  rowCount: number | null;
}) {
  const container = containerResult.rows[0];
  if (!container) throw new Error("Post-offload reconciliation container was not found in the selected company.");
  return container;
}
