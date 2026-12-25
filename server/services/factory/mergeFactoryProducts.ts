import type { factoryBaleProducts } from "@shared/schema";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { sqlArray } from "../../lib/sqlArray";

/** Moves every bale, pressing batch and sale line of the source products to the target, then deactivates the sources.
Returns how many bales moved. */
export async function mergeFactoryProducts(
  targetId: number,
  target: typeof factoryBaleProducts.$inferSelect,
  sourceIds: number[],
  companyId: number
) {
  // In a transaction: reroute all referencing rows then deactivate sources
  let movedBales = 0;
  await db.transaction(async (tx) => {
    // Update factory_bales: reassign product + fix inline article_code and product_name
    const updateResult = await tx.execute(sql`
          UPDATE factory_bales
          SET product_id = ${targetId},
              article_code = ${target.articleCode || null},
              product_name = ${target.name}
          WHERE product_id = ANY(${sqlArray(sourceIds)})
            AND company_id = ${companyId}
        `);
    movedBales = updateResult.rowCount ?? 0;

    // Update factory_pressing_batches: reassign product
    await tx.execute(sql`
          UPDATE factory_pressing_batches
          SET product_id = ${targetId}
          WHERE product_id = ANY(${sqlArray(sourceIds)})
            AND company_id = ${companyId}
        `);

    // Update factory_pos_sale_items: reassign product + fix inline name/articleCode
    await tx.execute(sql`
          UPDATE factory_pos_sale_items
          SET product_id = ${targetId},
              product_name = ${target.name},
              article_code = ${target.articleCode || null}
          WHERE product_id = ANY(${sqlArray(sourceIds)})
            AND company_id = ${companyId}
        `);

    // Soft-delete source products
    await tx.execute(sql`
          UPDATE factory_bale_products
          SET active = false, updated_at = NOW()
          WHERE id = ANY(${sqlArray(sourceIds)})
            AND company_id = ${companyId}
        `);
  });
  return movedBales;
}
