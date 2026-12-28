import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { DatabaseOrTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";

// Direct manual mixes have no receipt counter. Keep their consumption when a
// supplier later receives a container. Never charge a carry-forward twice.
export function manualConsumption(companyId: number, supplierId?: number) {
  return sql`SELECT ms.supplier_id, SUM(ms.weight_kg) AS consumed_kg
 FROM factory_mix_batch_sources ms
 JOIN factory_mix_batches mb ON mb.id=ms.mix_batch_id
 WHERE mb.company_id=${companyId} AND mb.deleted_at IS NULL
 AND mb.status IN ('CLOSED','COMPLETED')
 AND ms.supplier_id IS NOT NULL AND ms.source_batch_id IS NULL
 AND UPPER(COALESCE(ms.source_type,'')) <> 'BATCH'
 ${supplierId === undefined ? sql`` : sql`AND ms.supplier_id=${supplierId}`}
 AND (ms.container_id IS NULL OR NOT EXISTS (
 SELECT 1 FROM factory_raw_stock rs JOIN factory_containers fc ON fc.id=rs.container_id
 WHERE rs.company_id=mb.company_id AND fc.company_id=mb.company_id
 AND fc.supplier_id=ms.supplier_id AND rs.deleted_at IS NULL AND fc.deleted_at IS NULL AND fc.status <> 'DELETED'))
 GROUP BY ms.supplier_id`;
}

export async function manualUsage(tx: DatabaseOrTransaction, companyId: number) {
  return resultRows<{ supplier_id: number; consumed_kg: string }>(await tx.execute(manualConsumption(companyId)));
}

export function rawMovements(companyId: number, supplierId?: number) {
  return sql`SELECT COALESCE(SUM(kg) FILTER (WHERE type='ADD'),0) AS added,
 COALESCE(SUM(kg) FILTER (WHERE type='REMOVE'),0) +
 (SELECT COALESCE(SUM(consumed_kg),0) FROM (${manualConsumption(companyId, supplierId)}) manual) AS consumed
 FROM factory_raw_material_adjustments
 WHERE company_id=${companyId} AND deleted_at IS NULL
 ${supplierId === undefined ? sql`` : sql`AND supplier_id=${supplierId}`}`;
}

export function remainingRawStock(companyId: number, supplierId?: number) {
  return sql`SELECT (SELECT COALESCE(SUM(rs.received_kg-rs.used_kg),0)
 FROM factory_raw_stock rs JOIN factory_containers fc ON fc.id=rs.container_id
 WHERE rs.company_id=${companyId} AND fc.company_id=rs.company_id
 AND rs.deleted_at IS NULL AND fc.deleted_at IS NULL AND fc.status <> 'DELETED'
 ${supplierId === undefined ? sql`` : sql`AND fc.supplier_id=${supplierId}`})
 + added - consumed AS kg FROM (${rawMovements(companyId, supplierId)}) adjustments`;
}

export function replayStockQuery(companyId: number, supplierId: number) {
  return new PgDialect().sqlToQuery(remainingRawStock(companyId, supplierId));
}
