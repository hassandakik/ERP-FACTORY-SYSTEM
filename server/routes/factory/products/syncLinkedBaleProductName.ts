import { and, eq, sql } from "drizzle-orm";
import { factoryBales } from "@shared/schema";
import type { DbTransaction } from "../../../db";

/** Catalogue changes must not rewrite bales used by a live financial posting.
 * Keep the database dispatch guards enabled and exclude the exact posted
 * snapshot membership (including consolidated/finalized shipments).
 */
export function editableProductBalesScope(productId: number, companyId: number) {
  return and(
    eq(factoryBales.productId, productId),
    eq(factoryBales.companyId, companyId),
    sql`NOT EXISTS (
      SELECT 1 FROM factory_dispatch_trip_financial_bales b
      JOIN factory_dispatch_trip_financials f
        ON f.id = b.financial_id AND f.company_id = b.company_id
        AND f.order_id = b.order_id AND f.dispatch_id = b.dispatch_id
      WHERE b.company_id = ${factoryBales.companyId} AND b.bale_id = ${factoryBales.id}
        AND b.snapshot_revision = f.snapshot_revision
        AND f.status IN ('POSTED', 'CONSOLIDATED')
    )`
  );
}

// Order-bale evidence is locked for the entire order once any trip is
// posted or the all-truck reconciliation is signed, even if loading is open.
const editableOrderEvidence = sql`
  NOT EXISTS (
    SELECT 1 FROM factory_dispatch_trip_financials f
    WHERE f.company_id = o.company_id AND f.order_id = o.id
      AND f.status IN ('POSTED', 'CONSOLIDATED')
  )
  AND NOT EXISTS (
    SELECT 1 FROM factory_dispatch_order_consolidations c
    WHERE c.company_id = o.company_id AND c.order_id = o.id
      AND (c.status = 'FINALIZED' OR (c.status = 'DRAFT' AND c.reconciled_at IS NOT NULL))
  )
`;

/**
 * Synchronize operational display names, never commercial terms or document
 * snapshots. Article-only records are matched by exact company/article identity;
 * scanned records use the physical bale's product ID.
 */
export async function syncLinkedBaleProductName(
  tx: DbTransaction,
  product: { id: number; companyId: number; articleCode: string | null },
  name: string
) {
  const { id, companyId, articleCode } = product;
  if (articleCode && articleCode.trim()) {
    await tx.execute(sql`
      UPDATE customer_proforma_lines l SET product_name = ${name}
      FROM customer_proformas p
      WHERE p.id = l.proforma_id AND p.company_id = ${companyId}
        AND l.article_code = ${articleCode} AND l.product_name IS DISTINCT FROM ${name}
    `);
    await tx.execute(sql`
      UPDATE customer_order_expected_lines l SET product_name = ${name}
      FROM customer_orders o
      WHERE o.id = l.order_id AND o.company_id = ${companyId}
        AND l.company_id = ${companyId} AND o.status NOT IN ('FINALIZED', 'CANCELLED') AND ${editableOrderEvidence}
        AND l.article_code = ${articleCode} AND l.product_name IS DISTINCT FROM ${name}
    `);
    await tx.execute(sql`
      UPDATE customer_order_lines l SET bale_name = ${name}
      FROM customer_orders o
      WHERE o.id = l.order_id AND o.company_id = ${companyId}
        AND o.status NOT IN ('FINALIZED', 'CANCELLED') AND ${editableOrderEvidence}
        AND l.article_code = ${articleCode} AND l.bale_name IS DISTINCT FROM ${name}
    `);
    await tx.execute(sql`
      UPDATE factory_container_plan_lines SET product_name = ${name}
      WHERE company_id = ${companyId} AND article_code = ${articleCode}
        AND product_name IS DISTINCT FROM ${name}
    `);
    await tx.execute(sql`
      UPDATE factory_container_plan_allocations SET product_name = ${name}
      WHERE company_id = ${companyId} AND article_code = ${articleCode}
        AND product_name IS DISTINCT FROM ${name}
    `);
  }
  await tx.execute(sql`
    UPDATE customer_order_bales l SET bale_name = ${name}
    FROM customer_orders o, factory_bales b
    WHERE o.id = l.order_id AND o.company_id = ${companyId}
      AND o.status NOT IN ('FINALIZED', 'CANCELLED') AND ${editableOrderEvidence}
      AND b.id = l.bale_id AND b.company_id = ${companyId} AND b.product_id = ${id}
      AND l.bale_name IS DISTINCT FROM ${name}
  `);
  await tx.execute(sql`
    UPDATE customer_dispatch_bale_scans l SET product_name = ${name}
    FROM customer_dispatch_batches d, factory_bales b
    WHERE d.id = l.batch_id AND d.company_id = ${companyId}
      AND d.status IN ('DRAFT', 'LOADING', 'OPEN', 'IN_PROGRESS')
      AND l.company_id = ${companyId}
      AND b.id = l.bale_id AND b.company_id = ${companyId} AND b.product_id = ${id}
      AND l.product_name IS DISTINCT FROM ${name}
  `);
  await tx.execute(sql`
    UPDATE factory_v3_load_bales l SET product_name = ${name}
    FROM factory_v3_loads d, factory_bales b
    WHERE d.id = l.load_id AND d.company_id = ${companyId}
      AND d.finalized_at IS NULL AND d.cancelled_at IS NULL AND l.removed_at IS NULL
      AND b.id = l.bale_id AND b.company_id = ${companyId} AND b.product_id = ${id}
      AND l.product_name IS DISTINCT FROM ${name}
  `);
  await tx.execute(sql`
    UPDATE factory_invoice_loading_bales l SET product_name = ${name}
    FROM factory_invoice_loading_sessions d, factory_bales b
    WHERE d.id = l.session_id AND d.company_id = ${companyId} AND d.status = 'OPEN'
      AND l.company_id = ${companyId}
      AND b.id = l.bale_id AND b.company_id = ${companyId} AND b.product_id = ${id}
      AND l.product_name IS DISTINCT FROM ${name}
  `);
  await tx.execute(sql`
    UPDATE factory_container_plan_bales l SET product_name = ${name}
    FROM factory_bales b
    WHERE l.company_id = ${companyId}
      AND b.id = l.bale_id AND b.company_id = ${companyId} AND b.product_id = ${id}
      AND l.product_name IS DISTINCT FROM ${name}
  `);
}
