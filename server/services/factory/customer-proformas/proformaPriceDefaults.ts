import { sql } from "drizzle-orm";
import type { db } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import {
  normalizeFactoryPriceCode,
  positiveFactoryPrice,
  type FactoryPriceDefaults,
} from "@shared/factoryPriceFallback";

type PriceRow = { source: string; article_code: string | null; product_code: string | null; price: unknown };

/** Load agreements independently: an article need not have a catalog row to have an agreed price. */
export async function loadProformaPriceDefaults(
  executor: Pick<typeof db, "execute">,
  scope: { companyId: number; customerId: number; destination?: string | null }
): Promise<Map<string, FactoryPriceDefaults>> {
  // Legacy proformas without a destination retain their customer-wide list.
  // A selected destination must never borrow that list or another destination.
  const agreementQuery = scope.destination?.trim()
    ? sql`SELECT 'agreed' AS source, article_code, NULL AS product_code, price_per_bale AS price
          FROM customer_destination_price_lists
          WHERE company_id = ${scope.companyId} AND customer_id = ${scope.customerId}
            AND upper(trim(destination)) = ${normalizeFactoryPriceCode(scope.destination)}`
    : sql`SELECT 'agreed' AS source, article_code, NULL AS product_code, price_per_bale AS price
          FROM customer_price_lists
          WHERE company_id = ${scope.companyId} AND customer_id = ${scope.customerId}`;
  const rows = resultRows(
    await executor.execute(sql`
    SELECT 'catalog' AS source, article_code, code AS product_code, selling_price AS price
    FROM factory_bale_products
    WHERE company_id = ${scope.companyId} AND deleted_at IS NULL
    UNION ALL
    ${agreementQuery}
  `)
  ) as PriceRow[];
  const agreements = new Map<string, string>();
  for (const row of rows) {
    const price = positiveFactoryPrice(row.price);
    if (row.source === "agreed" && price) agreements.set(normalizeFactoryPriceCode(row.article_code), price);
  }
  const defaults = new Map<string, FactoryPriceDefaults>();
  for (const row of rows) {
    if (row.source !== "catalog") continue;
    const article = normalizeFactoryPriceCode(row.article_code);
    const code = normalizeFactoryPriceCode(row.product_code);
    for (const key of [article, code].filter(Boolean)) {
      defaults.set(key, {
        sellingPrice: positiveFactoryPrice(row.price),
        agreedPrice: agreements.get(key) ?? agreements.get(article) ?? agreements.get(code),
      });
    }
  }
  for (const [code, agreedPrice] of agreements) {
    defaults.set(code, { ...defaults.get(code), agreedPrice });
  }
  return defaults;
}
