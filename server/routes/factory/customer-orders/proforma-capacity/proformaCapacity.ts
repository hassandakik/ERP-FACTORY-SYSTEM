import { sql } from "drizzle-orm";
import type { db } from "../../../../db";
import { resultRows } from "../../../../lib/queryResult";
import { normalizeLoadingArticleCode } from "../bale-scanning/proformaScanPolicy";
import {
  buildProformaCapacitySnapshot,
  type ProformaCapacityOptions,
  type ProformaCapacityArticle,
  type ProformaCapacitySnapshot,
  type ProformaRow,
  type ProformaLineRow,
  type ContributionRow,
} from "./proformaCapacityHelpers";
export {
  buildProformaCapacitySnapshot,
  type ProformaCapacityOptions,
  type ProformaCapacityContribution,
  type ProformaCapacityArticle,
  type ProformaCapacitySnapshot,
} from "./proformaCapacityHelpers";

/**
 * Database surface required by the capacity engine. Both the main Drizzle DB
 * and a Drizzle transaction satisfy this contract.
 */
export type ProformaCapacityExecutor = Pick<typeof db, "execute">;

/**
 * Authoritative proforma loading-capacity reader.
 *
 * Consumption semantics intentionally match the scanner's safety boundary:
 * every non-cancelled, non-deleted order tied to this proforma consumes its
 * capacity, regardless of whether it is LOADING, VERIFIED, or FINALIZED.
 * Distinct physical bale IDs are counted so an accidental duplicate join row
 * cannot consume the same capacity twice inside one order. Article-code
 * recovery follows the scanner: persisted order-bale code, then physical-bale
 * code, then the canonical product code.
 */
export async function getProformaCapacitySnapshot(
  executor: ProformaCapacityExecutor,
  options: ProformaCapacityOptions
): Promise<ProformaCapacitySnapshot | null> {
  const proformaRows = resultRows<ProformaRow>(
    await executor.execute(sql`
      SELECT
        id,
        customer_id AS "customerId",
        name,
        is_active AS "isActive",
        status
      FROM customer_proformas
      WHERE id = ${options.proformaId}
        AND company_id = ${options.companyId}
        AND deleted_at IS NULL
      LIMIT 1
    `)
  );
  const proforma = proformaRows[0];
  if (!proforma) return null;

  // An ordinary loading uses the full reusable proforma. A continuation has
  // a separate, persisted remaining-only plan in customer_order_expected_lines.
  // Prefer that plan for the current order so its progress and scanner capacity
  // never reset to the original quantities (and sibling orders stay isolated).
  // A single UNION ALL query also preserves the existing 3-query read contract.
  // Live ordinary loading quantities track the master; continuation
  // quantities remain frozen except for truly NEW lines created afterward.
  // Inline in this one query to preserve the scanner's three-query contract.
  const liveMasterPlan = sql`
    EXISTS (
      SELECT 1 FROM customer_orders co
      WHERE co.id = ${options.currentOrderId}
        AND co.company_id = ${options.companyId}
        AND co.proforma_id_used = ${options.proformaId}
        AND co.status IN ('LOADING', 'PENDING_VERIFICATION')
        AND co.deleted_at IS NULL
        AND EXISTS (
          SELECT 1 FROM factory_daybook_entries event
          WHERE event.company_id = ${options.companyId}
            AND event.reference_table = 'customer_orders'
            AND event.reference_id = co.id
            AND event.tx_type = 'LOADING_CREATED'
            AND event.description LIKE 'Loading started for customer:%'
        )
    )
  `;
  const lineRows = resultRows<ProformaLineRow>(
    await executor.execute(
      options.currentOrderId == null
        ? sql`
            SELECT article_code AS "articleCode", quantity
            FROM customer_proforma_lines
            WHERE proforma_id = ${options.proformaId}
          `
        : sql`
            SELECT article_code AS "articleCode", expected_qty AS quantity
            FROM customer_order_expected_lines
            WHERE company_id = ${options.companyId}
              AND order_id = ${options.currentOrderId}
              AND proforma_id = ${options.proformaId}
              AND NOT (${liveMasterPlan})
            UNION ALL
            SELECT cpl.article_code AS "articleCode", cpl.quantity
            FROM customer_proforma_lines cpl
            WHERE cpl.proforma_id = ${options.proformaId}
              AND (
                ${liveMasterPlan}
                OR NOT EXISTS (
                  SELECT 1 FROM customer_order_expected_lines saved
                  WHERE saved.company_id = ${options.companyId}
                    AND saved.order_id = ${options.currentOrderId}
                    AND saved.proforma_id = ${options.proformaId}
                )
                OR (
                  NOT (${liveMasterPlan})
                  AND NOT EXISTS (
                    SELECT 1 FROM customer_order_expected_lines expected
                    WHERE expected.company_id = ${options.companyId}
                      AND expected.order_id = ${options.currentOrderId}
                      AND expected.proforma_id = ${options.proformaId}
                      AND LOWER(TRIM(expected.article_code)) = LOWER(TRIM(cpl.article_code))
                  )
                  AND EXISTS (
                    SELECT 1 FROM customer_orders co
                    WHERE co.id = ${options.currentOrderId}
                      AND co.company_id = ${options.companyId}
                      AND co.proforma_id_used = ${options.proformaId}
                      AND co.status NOT IN ('VERIFIED', 'FINALIZED', 'CANCELLED')
                      AND co.deleted_at IS NULL
                      AND cpl.created_at > co.created_at
                      AND EXISTS (
                        SELECT 1 FROM factory_daybook_entries event
                        WHERE event.company_id = ${options.companyId}
                          AND event.reference_table = 'customer_orders'
                          AND event.reference_id = co.id
                          AND event.tx_type = 'LOADING_CREATED'
                          AND event.description LIKE 'Continuation of loading #%'
                      )
                  )
                )
              )
            UNION ALL
            SELECT extra.article_code AS "articleCode", extra.expected_qty AS quantity
            FROM customer_order_extra_expected_lines extra
            WHERE extra.company_id = ${options.companyId}
              AND extra.order_id = ${options.currentOrderId}
          `
    )
  );

  // Live loading capacity is deliberately per-loading. Push that scope into
  // SQL so scans do not aggregate sibling/historical loadings that the reducer
  // would immediately discard.
  const contributionOrderScope = options.currentOrderId != null ? sql`AND co.id = ${options.currentOrderId}` : sql``;

  const contributionRows = resultRows<ContributionRow>(
    await executor.execute(sql`
      SELECT
        LOWER(COALESCE(
          NULLIF(TRIM(cob.article_code), ''),
          NULLIF(TRIM(fb.article_code), ''),
          NULLIF(TRIM(fbp.article_code), ''),
          ''
        )) AS "normalizedArticleCode",
        co.id AS "orderId",
        co.status AS "orderStatus",
        COUNT(DISTINCT cob.bale_id)::int AS "loadedQty"
      FROM customer_order_bales cob
      INNER JOIN customer_orders co ON co.id = cob.order_id
      LEFT JOIN factory_bales fb ON fb.id = cob.bale_id
      LEFT JOIN factory_bale_products fbp
        ON fbp.id = fb.product_id
       AND fbp.company_id = co.company_id
      WHERE co.company_id = ${options.companyId}
        AND co.proforma_id_used = ${options.proformaId}
        ${contributionOrderScope}
        AND co.status <> 'CANCELLED'
        AND co.deleted_at IS NULL
        AND COALESCE(
          NULLIF(TRIM(cob.article_code), ''),
          NULLIF(TRIM(fb.article_code), ''),
          NULLIF(TRIM(fbp.article_code), ''),
          ''
        ) <> ''
      GROUP BY
        LOWER(COALESCE(
          NULLIF(TRIM(cob.article_code), ''),
          NULLIF(TRIM(fb.article_code), ''),
          NULLIF(TRIM(fbp.article_code), ''),
          ''
        )),
        co.id,
        co.status
    `)
  );

  return buildProformaCapacitySnapshot(options, proforma, lineRows, contributionRows);
}

/** Small lookup helper for scan/import call sites that start from a raw code. */
export function findProformaCapacityArticle(
  snapshot: ProformaCapacitySnapshot,
  articleCode: unknown
): ProformaCapacityArticle | undefined {
  const normalized = normalizeLoadingArticleCode(articleCode);
  return snapshot.articles.find((article) => article.normalizedArticleCode === normalized);
}
