/** The POS exposes sellable quantity, not the aggregate including unopened stock. */
import { sql, type SQL } from "drizzle-orm";

export function retailReceivingPiecesSql(companyId: number, variantId: SQL, locationId: SQL) {
  return sql`COALESCE((
  SELECT SUM((piece->>'quantity')::numeric)
  FROM retail_stock_operations AS sack
  CROSS JOIN LATERAL jsonb_array_elements(
   CASE WHEN jsonb_typeof(sack.metadata->'batches')='array' THEN sack.metadata->'batches' ELSE '[]'::jsonb END
  ) AS pieces(piece)
  WHERE sack.company_id=${companyId} AND sack.operation_type='pending_sack' AND sack.metadata->>'status'='submitted'
   AND (sack.metadata->'batches') @> jsonb_build_array(jsonb_build_object('variantId',${variantId}::integer,'locationId',${locationId}::integer,'status','receiving'))
   AND piece->>'status'='receiving'
   AND (piece->>'variantId')::integer=${variantId}
   AND (piece->>'locationId')::integer=${locationId}
 ),0)`;
}
export function retailSellableQuantitySql(companyId: number, variantId: SQL, locationId: SQL, aggregate: SQL) {
  return sql<string>`(COALESCE(${aggregate},0)-${retailReceivingPiecesSql(companyId, variantId, locationId)})`;
}
