import { FINALIZED_BALE_STATUSES, type ReplayQueryExecutor } from "./types";

export async function classifyBalesByFinalization(
  baleIds: number[],
  includeFinalizedBales: boolean,
  executor: ReplayQueryExecutor
): Promise<{ availableIds: number[]; finalizedIds: number[] }> {
  if (baleIds.length === 0) return { availableIds: [], finalizedIds: [] };
  const finalizedIn = FINALIZED_BALE_STATUSES.map((status) => `'${status}'`).join(",");
  const result = await executor.query<{ id: number; is_finalized: boolean }>(
    `SELECT fb.id,
            (fb.status IN (${finalizedIn})
              OR fb.dispatch_batch_id IS NOT NULL
              OR EXISTS (SELECT 1 FROM customer_order_bales cob WHERE cob.bale_id = fb.id)
              OR EXISTS (SELECT 1 FROM factory_invoice_loading_bales filb WHERE filb.bale_id = fb.id)
            ) AS is_finalized
     FROM factory_bales fb
     WHERE fb.id = ANY($1)`,
    [baleIds]
  );
  const availableIds: number[] = [];
  const finalizedIds: number[] = [];
  for (const row of result.rows) {
    if (row.is_finalized) {
      finalizedIds.push(row.id);
      if (includeFinalizedBales) availableIds.push(row.id);
    } else {
      availableIds.push(row.id);
    }
  }
  return { availableIds, finalizedIds };
}

export function selectBalesToLock(
  includeFinalizedBales: boolean,
  availableBaleIdsToUpdate: number[],
  finalizedBaleIdsToUpdate: number[]
) {
  return includeFinalizedBales ? [...availableBaleIdsToUpdate, ...finalizedBaleIdsToUpdate] : availableBaleIdsToUpdate;
}

export function collectEligibleBales(
  baleResult: { rows: { id: number; is_finalized: boolean }[]; rowCount?: number | null },
  finalizedBaleIdsToUpdate: number[],
  availableBaleIdsToUpdate: number[]
) {
  for (const bale of baleResult.rows) {
    if (bale.is_finalized) finalizedBaleIdsToUpdate.push(bale.id);
    else availableBaleIdsToUpdate.push(bale.id);
  }
}
