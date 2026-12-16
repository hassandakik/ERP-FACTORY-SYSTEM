// Extracted from ./spMigrationRehearsalContainers.ts
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { resolveSupplier } from "./spMigrationRehearsalCommon";
import { firstRow } from "../../../lib/queryResult";

export async function updateRehearsalSupplier(
  supplier: Awaited<ReturnType<typeof resolveSupplier>>,
  migrationNote: string,
  spContainerId: number,
  targetId: number
) {
  await db.execute(sql`
          UPDATE sp_containers
          SET supplier_id = ${supplier.supplierId},
              supplier_name = ${supplier.supplierName},
              notes = CASE
                WHEN COALESCE(notes, '') LIKE '%supplier match:%' THEN notes
                ELSE trim(COALESCE(notes, '') || ' ' || ${migrationNote})
              END
          WHERE id = ${spContainerId} AND company_id = ${targetId}
        `);
}

export async function readRehearsalPurchaseOrder(sourceContainerId: number) {
  const poResult = await db.execute(sql`
        SELECT id, po_number, supplier_id, items_total, freight, surcharge, fumigation,
               document_charges, discount, other_charges, freight_paid_by
        FROM purchase_orders
        WHERE container_id = ${sourceContainerId}
        ORDER BY id DESC
        LIMIT 1
      `);
  const po = firstRow(poResult) ?? null;
  return po;
}
