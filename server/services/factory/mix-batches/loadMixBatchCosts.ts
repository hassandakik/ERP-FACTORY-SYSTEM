import { pool } from "../../../db";

export async function loadMixBatchCosts(companyId: number) {
  return await pool.query(
    `SELECT s.id,
                s.mix_batch_id AS "mixBatchId",
                COALESCE(sup_direct.id, sup_via_c.id) AS "supplierId",
                COALESCE(NULLIF(sup_direct.name, ''), NULLIF(sup_via_c.name, ''),
                  CASE WHEN s.source_batch_id IS NOT NULL THEN 'Source batch: ' || prior.batch_code END,
                  'Unassigned supplier') AS "supplierName",
                COALESCE(category.name, 'Uncategorized') AS "categoryName",
                c.container_number AS "containerNumber",
                s.source_batch_id AS "sourceBatchId",
                s.weight_kg AS "weightKg",
                s.total_cost AS "totalCost",
                s.cost_per_kg AS "costPerKg"
         FROM factory_mix_batch_sources s
         JOIN factory_mix_batches b ON b.id = s.mix_batch_id
         LEFT JOIN factory_containers c
           ON c.id = s.container_id AND c.company_id = b.company_id
         LEFT JOIN factory_suppliers sup_direct
           ON sup_direct.id = s.supplier_id AND sup_direct.company_id = b.company_id
         LEFT JOIN factory_suppliers sup_via_c
           ON sup_via_c.id = c.supplier_id AND sup_via_c.company_id = b.company_id
         LEFT JOIN factory_mix_batches prior
           ON prior.id = s.source_batch_id AND prior.company_id = b.company_id
         LEFT JOIN factory_supplier_categories category
           ON category.id = COALESCE(sup_direct.supplier_category_id, sup_via_c.supplier_category_id)
          AND category.company_id = b.company_id
         WHERE b.company_id = $1 AND b.deleted_at IS NULL
           AND b.carry_forward_from_id IS NULL
         ORDER BY b.id DESC, s.id`,
    [companyId]
  );
}
