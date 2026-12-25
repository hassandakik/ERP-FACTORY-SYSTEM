import { sql } from "drizzle-orm";
import { db } from "../../db";
import type { ScannedBaleRow } from "../../routes/factory/stock-allocation-v3/registerStockAllocationV3LoadBaleRoutes";

/** By reference or bale code first, whatever its status; then one bale in stock of that article code. */
export async function findScannedBale(
  companyId: number,
  locationPolicy: { restricted: boolean; allowedLocationId: number | null },
  scanLower: string
) {
  // Find the bale by referenceNumber, baleCode, articleCode (pick ONE bale — prefer IN_STOCK)
  const balesFound = await db.execute(sql`
        SELECT id, bale_code AS "baleCode", reference_number AS "referenceNumber",
               article_code AS "articleCode", product_name AS "productName",
               weight_kg AS "weightKg", status
        FROM factory_bales
        WHERE company_id = ${companyId}
          ${locationPolicy.restricted ? sql`AND erp_location_id = ${locationPolicy.allowedLocationId}` : sql``}
          AND (
            LOWER(reference_number) = ${scanLower}
            OR LOWER(bale_code) = ${scanLower}
          )
        ORDER BY
          CASE status WHEN 'IN_STOCK' THEN 0 WHEN 'RESERVED_FOR_ORDER' THEN 1 ELSE 2 END
        LIMIT 1
      `);

  const resolveBale = async () => {
    let bale = balesFound.rows[0] as ScannedBaleRow | undefined;

    // If not found by ref/baleCode, try articleCode (adds one IN_STOCK bale of that article)
    if (!bale) {
      const byArticle = await db.execute(sql`
          SELECT id, bale_code AS "baleCode", reference_number AS "referenceNumber",
                 article_code AS "articleCode", product_name AS "productName",
                 weight_kg AS "weightKg", status
          FROM factory_bales
          WHERE company_id = ${companyId}
            ${locationPolicy.restricted ? sql`AND erp_location_id = ${locationPolicy.allowedLocationId}` : sql``}
            AND LOWER(article_code) = ${scanLower}
            AND status = 'IN_STOCK'
          ORDER BY id
          LIMIT 1
        `);
      bale = byArticle.rows[0] as ScannedBaleRow | undefined;
    }
    return bale;
  };
  return await resolveBale();
}
