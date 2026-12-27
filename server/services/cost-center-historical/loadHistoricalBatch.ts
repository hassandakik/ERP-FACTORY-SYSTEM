import { pool } from "../../db";
import { HistoryError, type Actor } from "./historicalSourceSql";

interface LoadHistoricalBatchInput {
  current: Actor;
  batchId: string;
}

export async function loadHistoricalBatch({ current, batchId }: LoadHistoricalBatchInput) {
  const batch = await pool.query(
    'SELECT id,status,source_kind AS "sourceKind",candidate_count AS "candidateCount",' +
      'source_hash AS "sourceHash",request_snapshot AS "request",' +
      'source_snapshot AS "sources",created_by AS "createdBy",' +
      'created_at AS "createdAt",expires_at AS "expiresAt",' +
      'applied_at AS "appliedAt",applied_by AS "appliedBy"' +
      " FROM cost_center_historical_batches WHERE company_id=$1 AND id=$2",
    [current.companyId, batchId]
  );
  if (!batch.rowCount) throw new HistoryError(404, "Historical batch not found");
  const items = await pool.query(
    'SELECT source_kind AS "sourceKind",source_id AS "sourceId",' +
      'source_native::text AS "sourceNative",source_usd::text AS "sourceUsd",' +
      'allocated_native::text AS "allocatedNative",allocated_usd::text AS "allocatedUsd"' +
      " FROM cost_center_historical_batch_items WHERE company_id=$1 AND batch_id=$2" +
      " ORDER BY source_id LIMIT 100",
    [current.companyId, batchId]
  );
  return { batch: batch.rows[0], items: items.rows };
}
