/**
 * Keeps the expected plan of unfinished loadings in step with their proforma.
 * Only ordinary open loadings follow it; remaining-only continuation plans and
 * verified or finalized quantities stay as they were saved.
 */
import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import type { customerProformaLines } from "@shared/schema";

type PlanLine = Pick<
  typeof customerProformaLines.$inferSelect,
  "id" | "proformaId" | "articleCode" | "productName" | "quantity"
>;

/** A line added to the proforma, unless the loading already holds its article. */
export async function addLineToOpenLoadingPlans(
  executor: Pick<DatabaseOrTransaction, "execute">,
  companyId: number,
  line: PlanLine
): Promise<void> {
  await executor.execute(sql`
    INSERT INTO customer_order_expected_lines
      (company_id, order_id, proforma_id, proforma_line_id, article_code, product_name, expected_qty)
    SELECT
      ${companyId}, co.id, ${line.proformaId}, ${line.id},
      ${line.articleCode}, ${line.productName}, ${line.quantity}
    FROM customer_orders co
    WHERE co.company_id = ${companyId}
      AND co.proforma_id_used = ${line.proformaId}
      AND co.status IN ('LOADING', 'PENDING_VERIFICATION')
      AND co.deleted_at IS NULL
      AND EXISTS (
        SELECT 1 FROM factory_daybook_entries event
        WHERE event.company_id = ${companyId}
          AND event.reference_table = 'customer_orders'
          AND event.reference_id = co.id
          AND event.tx_type = 'LOADING_CREATED'
          AND event.description LIKE 'Loading started for customer:%'
      )
      AND NOT EXISTS (
        SELECT 1 FROM customer_order_expected_lines expected
        WHERE expected.company_id = ${companyId}
          AND expected.order_id = co.id
          AND LOWER(TRIM(expected.article_code)) = LOWER(TRIM(${line.articleCode}))
      )
    ON CONFLICT (order_id, article_code) DO NOTHING
  `);
}

/** A new quantity or name of a line the proforma already had. */
export async function updateLineInOpenLoadingPlans(
  executor: Pick<DatabaseOrTransaction, "execute">,
  companyId: number,
  line: PlanLine
): Promise<void> {
  await executor.execute(sql`
    UPDATE customer_order_expected_lines expected
    SET expected_qty = ${line.quantity},
        product_name = ${line.productName},
        updated_at = NOW()
    FROM customer_orders co
    WHERE expected.order_id = co.id
      AND expected.company_id = ${companyId}
      AND expected.proforma_id = ${line.proformaId}
      AND LOWER(TRIM(expected.article_code)) = LOWER(TRIM(${line.articleCode}))
      AND co.company_id = ${companyId}
      AND co.proforma_id_used = ${line.proformaId}
      AND co.status IN ('LOADING', 'PENDING_VERIFICATION')
      AND co.deleted_at IS NULL
      AND EXISTS (
        SELECT 1 FROM factory_daybook_entries event
        WHERE event.company_id = ${companyId}
          AND event.reference_table = 'customer_orders'
          AND event.reference_id = co.id
          AND event.tx_type = 'LOADING_CREATED'
          AND event.description LIKE 'Loading started for customer:%'
      )
  `);
}
