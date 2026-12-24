import { sql, type SQL } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import type { FactoryBilingualSnapshotTarget } from "./snapshotTargetScopeGuard";

/** The product of the physical bale a scanned line points at. */
export const PRODUCT_OF_LINKED_BALE = "(SELECT b.product_id FROM factory_bales b WHERE b.id=t.bale_id)";

export type PropagatedProduct = { id: number; articleCode: string | null };

/** The target's own product id and article code expressions, as SQL. */
type TargetKeys = { productId: SQL; articleCode: SQL };

/**
 * The product whose Arabic name is being copied to its snapshots, or null when
 * there is nothing to copy: a missing, deleted or foreign product and one
 * without an Arabic name never resolve to a value.
 */
export async function loadPropagatedProduct(
  executor: DatabaseOrTransaction,
  companyId: number,
  productId: number
): Promise<PropagatedProduct | null> {
  const result = await executor.execute(sql`
    SELECT id, article_code AS "articleCode" FROM factory_bale_products
    WHERE id=${productId} AND company_id=${companyId} AND deleted_at IS NULL
      AND NULLIF(BTRIM(name_ar), '') IS NOT NULL`);
  return resultRows<PropagatedProduct>(result)[0] ?? null;
}

/**
 * `rule`, tried only on rows that can resolve to the product at all: they name
 * it, or name no product and carry its article code. The rule's own lookups
 * (company, order state, resolver) cost several queries a row, and CASE keeps
 * the planner from running them for every snapshot of every company.
 */
export function onlyForProductCandidates(
  item: FactoryBilingualSnapshotTarget,
  keys: TargetKeys,
  product: PropagatedProduct,
  rule: SQL
): SQL {
  const namesProduct =
    item.productIdExpression === PRODUCT_OF_LINKED_BALE
      ? sql`t.bale_id IN (SELECT b.id FROM factory_bales b WHERE b.product_id=${product.id})`
      : sql`${keys.productId}=${product.id}`;
  return sql`CASE WHEN ${namesProduct} OR (
      UPPER(BTRIM((${keys.articleCode})::text))=UPPER(BTRIM(${product.articleCode}::text))
      AND ${keys.productId} IS NULL
    ) THEN ${rule} ELSE false END`;
}
