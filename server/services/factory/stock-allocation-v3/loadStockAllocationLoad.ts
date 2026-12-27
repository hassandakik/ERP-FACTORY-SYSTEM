import { db } from "../../../db";
import { sql } from "drizzle-orm";

interface LoadStockAllocationLoadInput {
  id: number;
  load: Record<string, unknown>;
}

export async function loadStockAllocationLoad({ id, load }: LoadStockAllocationLoadInput) {
  const baleRows = await db.execute(sql`
        SELECT
          lb.id,
          lb.bale_id       AS "baleId",
          lb.bale_reference AS "baleReference",
          lb.article_code  AS "articleCode",
          lb.product_name  AS "productName",
          lb.weight_kg     AS "weightKg",
          lb.phase,
          lb.added_by_name AS "addedByName",
          lb.added_at      AS "addedAt",
          lb.removed_by_name AS "removedByName",
          lb.removed_at    AS "removedAt",
          lb.notes,
          fb.status        AS "baleStatus"
        FROM factory_v3_load_bales lb
        LEFT JOIN factory_bales fb ON fb.id = lb.bale_id
        WHERE lb.load_id = ${id}
        ORDER BY lb.added_at DESC
      `);

  const bales = baleRows.rows;

  // Proforma lines for expected summary
  const lineRows = await db.execute(sql`
        SELECT pl.article_code AS "articleCode", pl.product_name AS "productName",
               pl.quantity
        FROM customer_proforma_lines pl
        WHERE pl.proforma_id = ${load.proformaId}
      `);
  const proformaLines = lineRows.rows;
  return { ...load, bales, proformaLines };
}
