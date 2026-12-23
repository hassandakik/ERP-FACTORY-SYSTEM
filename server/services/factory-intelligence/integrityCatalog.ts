/** Reconciliation data checks: what each one looks for, why it happens and what to do. All of them only read. */
import { sql, type SQL } from "drizzle-orm";
import type { Severity } from "@shared/factoryIntelligence/report";
import { productionBaleDateSql, productionBaleEligibleSql } from "../factory/productionBaleScope";
import type { ReportContext } from "./reportContext";
import { exitCte } from "./stockSql";

type Scope = Pick<ReportContext, "companyId" | "from" | "to" | "timezone" | "config">;

export interface IntegrityCheck {
  id: string;
  label: string;
  severity: Severity;
  cause: string;
  action: string;
  link: string;
  needsCosts?: boolean;
  needsSelling?: boolean;
  /** Rows with: reference, item, day, batch, kg, who, detail (all optional). */
  rows: (scope: Scope) => SQL;
}

const DAY = productionBaleDateSql("b");

const BATCH =
  "(SELECT COALESCE(mb.batch_code, mb.name, 'Batch ' || mb.id) FROM factory_mix_batches mb WHERE mb.id = b.mix_batch_id)";

const WHO = "COALESCE((SELECT w.full_name FROM factory_workers w WHERE w.id = b.finalized_by), b.worker_name)";

const LIVE_ORDER =
  "('DRAFT', 'LOADING', 'PENDING_VERIFICATION', 'VERIFIED', 'FINALIZED', 'DISPATCHED', 'SOLD', 'INVOICED', 'COMPLETED')";

/** One row per bale that meets the condition. */
function bales(where: SQL, detail: SQL = sql`NULL`, from: SQL = sql``): SQL {
  return sql`SELECT b.reference_number AS reference, COALESCE(NULLIF(b.article_code, ''), b.product_name) AS item, ${sql.raw(DAY)}::text AS day,
    ${sql.raw(BATCH)} AS batch, b.weight_kg AS kg, ${sql.raw(WHO)} AS who, ${detail} AS detail
    FROM factory_bales b ${from} WHERE ${where}`;
}

const produced = (scope: Scope) =>
  sql`b.company_id = ${scope.companyId} AND ${sql.raw(productionBaleEligibleSql("b"))} AND ${sql.raw(DAY)} BETWEEN ${scope.from}::date AND ${scope.to}::date`;

function priceMissing(scope: Scope): SQL {
  const column = sql.raw(scope.config.pricing.basis === "selling" ? "selling_price" : "production_price");
  return sql`NOT EXISTS (SELECT 1 FROM factory_bale_products p WHERE p.company_id = ${scope.companyId}
    AND (p.id = b.product_id OR p.article_code = b.article_code) AND p.${column} > 0)`;
}

const STOCK = "/factory/stock-bale-list";

const HISTORY = "/factory/bales-hub";

const RAW = "/factory/raw-materials";

const PRODUCTS = "/factory/bale-products";

const ORDERS = "/factory/invoicing";

export const INTEGRITY_CHECKS: readonly IntegrityCheck[] = [
  {
    id: "duplicate_barcodes",
    label: "Duplicate barcodes",
    severity: "critical",
    cause: "The same reference was saved with different spacing or letter case",
    action: "Check the physical bales and correct the wrong reference",
    link: HISTORY,
    rows: ({ companyId }) =>
      bales(
        sql`b.company_id = ${companyId} AND b.deleted_at IS NULL AND UPPER(BTRIM(b.reference_number)) IN (
          SELECT UPPER(BTRIM(d.reference_number)) FROM factory_bales d WHERE d.company_id = ${companyId} AND d.deleted_at IS NULL
           GROUP BY 1 HAVING COUNT(*) > 1)`
      ),
  },
  {
    id: "duplicate_production",
    label: "Possible duplicate production records",
    severity: "warning",
    cause: "Several bales of one item, worker and weight were finalized at the same second",
    action: "Count the bales; delete a record only through the normal bale screens",
    link: HISTORY,
    rows: (scope) =>
      bales(
        sql`${produced(scope)}`,
        sql`'Same item, weight, worker and time as ' || dup.others || ' other bale(s)'`,
        sql`JOIN (SELECT d.article_code, d.weight_kg, d.finalized_by, d.finalized_at, COUNT(*) - 1 AS others FROM factory_bales d
              WHERE d.company_id = ${scope.companyId} AND d.deleted_at IS NULL AND d.finalized_at IS NOT NULL AND d.pressing_batch_id IS NULL
              GROUP BY 1, 2, 3, 4 HAVING COUNT(*) > 1) dup
             ON dup.article_code = b.article_code AND dup.weight_kg = b.weight_kg AND dup.finalized_at = b.finalized_at
            AND dup.finalized_by IS NOT DISTINCT FROM b.finalized_by AND b.pressing_batch_id IS NULL`
      ),
  },
  {
    id: "duplicate_scans",
    label: "Bales on more than one active order",
    severity: "critical",
    cause: "A bale was loaded again without leaving its first order",
    action: "Open both orders and remove the bale from the wrong one",
    link: ORDERS,
    rows: ({ companyId }) =>
      bales(
        sql`b.company_id = ${companyId}`,
        sql`'Orders ' || dup.orders`,
        sql`JOIN (SELECT cob.bale_id, string_agg(DISTINCT COALESCE(co.invoice_number, co.id::text), ', ') AS orders
              FROM customer_order_bales cob JOIN customer_orders co ON co.id = cob.order_id AND co.company_id = ${companyId}
               AND co.deleted_at IS NULL AND co.status IN ${sql.raw(LIVE_ORDER)}
             GROUP BY cob.bale_id HAVING COUNT(DISTINCT co.id) > 1) dup ON dup.bale_id = b.id`
      ),
  },
  {
    id: "missing_bales",
    label: "Bales marked lost",
    severity: "warning",
    cause: "A stock count did not find the bale",
    action: "Search the warehouse, then resolve the bale in the stock screens",
    link: STOCK,
    rows: ({ companyId }) => bales(sql`b.company_id = ${companyId} AND b.status = 'LOST' AND b.deleted_at IS NULL`),
  },
  {
    id: "unscanned_production",
    label: "Produced bales with no daily scan",
    severity: "info",
    cause: "The bale was entered but never scanned on the Daily Scan page",
    action: "Scan the bale, or confirm that daily scanning is not used for it",
    link: HISTORY,
    rows: (scope) =>
      bales(sql`${produced(scope)} AND EXISTS (SELECT 1 FROM factory_daily_bale_scans used WHERE used.company_id = ${String(scope.companyId)}
          AND used.scan_date BETWEEN ${scope.from}::date AND ${scope.to}::date)
        AND b.reference_number NOT IN (SELECT s.reference_number FROM factory_daily_bale_scans s
          WHERE s.company_id = ${String(scope.companyId)} AND s.reference_number IS NOT NULL)`),
  },
  {
    id: "negative_raw_stock",
    label: "Negative raw material stock",
    severity: "critical",
    cause: "More KG were used from a container than it received",
    action: "Check the container receipt and the mix batches that used it",
    link: RAW,
    rows: ({ companyId }) => sql`
      SELECT COALESCE(c.container_number, 'Raw stock ' || rs.id) AS reference, rs.material_type AS item, rs.offloaded_at::date::text AS day,
             NULL AS batch, rs.received_kg - rs.used_kg AS kg, NULL AS who,
             'Received ' || rs.received_kg || ' KG, used ' || rs.used_kg || ' KG' AS detail
        FROM factory_raw_stock rs LEFT JOIN factory_containers c ON c.id = rs.container_id AND c.company_id = ${companyId}
       WHERE rs.company_id = ${companyId} AND rs.deleted_at IS NULL AND rs.used_kg > rs.received_kg`,
  },
  {
    id: "missing_costs",
    label: "Produced bales without a cost",
    severity: "warning",
    cause: "The mix batch had no cost, or the bale has no mix batch",
    action: "Set the raw material cost of the batch",
    link: RAW,
    needsCosts: true,
    rows: (scope) => bales(sql`${produced(scope)} AND COALESCE(b.total_cost, 0) = 0`),
  },
  {
    id: "missing_prices",
    label: "Produced bales without a price",
    severity: "warning",
    cause: "The bale product has no price",
    action: "Set the price of the product",
    link: PRODUCTS,
    needsSelling: true,
    rows: (scope) => bales(sql`${produced(scope)} AND ${priceMissing(scope)}`),
  },
  {
    id: "missing_production_dates",
    label: "Bales without a production date",
    severity: "warning",
    cause: "The bale was imported without a stock entry date",
    action: "Reports use the import date for these bales; confirm it is right",
    link: STOCK,
    rows: ({ companyId }) =>
      bales(sql`b.company_id = ${companyId} AND ${sql.raw(productionBaleEligibleSql("b"))}
        AND b.stock_entry_date IS NULL AND b.pressed_at IS NULL AND b.finalized_at IS NULL`),
  },
  {
    id: "orphaned_movements",
    label: "Movements of bales that do not exist",
    severity: "critical",
    cause: "The bale record was removed after it was loaded or transferred",
    action: "Open the order or transfer and check the bale reference",
    link: ORDERS,
    rows: ({ companyId }) => sql`
      SELECT cob.bale_reference AS reference, cob.article_code AS item, cob.scanned_at::date::text AS day, NULL AS batch, cob.weight AS kg,
             cob.scanned_by AS who, 'Order ' || COALESCE(co.invoice_number, co.id::text) AS detail
        FROM customer_order_bales cob JOIN customer_orders co ON co.id = cob.order_id AND co.company_id = ${companyId} AND co.deleted_at IS NULL
       WHERE cob.bale_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM factory_bales b WHERE b.id = cob.bale_id)
      UNION ALL
      SELECT i.bale_reference, i.article_code, t.transfer_date::text, NULL, COALESCE(i.weight_kg, i.weight), t.created_by, 'Transfer ' || t.id
        FROM bale_transfer_items i JOIN bale_transfers t ON t.id = i.transfer_id AND t.company_id = ${companyId}
       WHERE i.production_bale_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM factory_bales b WHERE b.id = i.production_bale_id)`,
  },
  {
    id: "deleted_with_links",
    label: "Deleted bales still on an active order",
    severity: "critical",
    cause: "The bale was deleted without being taken off its order",
    action: "Remove the bale from the order, or restore it",
    link: ORDERS,
    rows: ({ companyId }) =>
      bales(
        sql`b.company_id = ${companyId} AND (b.deleted_at IS NOT NULL OR b.status IN ('DELETED', 'REMOVED'))`,
        sql`'Order ' || COALESCE(co.invoice_number, co.id::text)`,
        sql`JOIN customer_order_bales cob ON cob.bale_id = b.id JOIN customer_orders co ON co.id = cob.order_id
             AND co.company_id = ${companyId} AND co.deleted_at IS NULL AND co.status IN ${sql.raw(LIVE_ORDER)}`
      ),
  },
  {
    id: "reversal_inconsistencies",
    label: "Sold bales with no sale behind them",
    severity: "critical",
    cause: "A sale was reversed or deleted without returning the bale to stock",
    action: "Find the reversed sale and return the bale through the normal screens",
    link: STOCK,
    rows: ({ companyId, timezone }) => sql`
      SELECT * FROM (WITH ${exitCte(companyId, timezone)}
        ${bales(
          sql`b.company_id = ${companyId} AND b.deleted_at IS NULL AND b.status IN ('SOLD', 'DISPATCHED')
          AND NOT EXISTS (SELECT 1 FROM last_exit e WHERE e.bale_id = b.id)
          AND NOT EXISTS (SELECT 1 FROM customer_order_bales cob JOIN customer_orders co ON co.id = cob.order_id
                WHERE cob.bale_id = b.id AND co.deleted_at IS NULL AND co.status <> 'CANCELLED')`,
          sql`'Status ' || b.status`
        )}) unsold`,
  },
  {
    id: "wrong_transfers",
    label: "Transfers linked to the wrong company",
    severity: "critical",
    cause: "The transfer holds a bale or a location of another company",
    action: "Review the transfer and its bales",
    link: "/factory/location-inventory",
    rows: ({ companyId }) => sql`
      SELECT i.bale_reference AS reference, i.article_code AS item, t.transfer_date::text AS day, NULL AS batch,
             COALESCE(i.weight_kg, i.weight) AS kg, t.created_by AS who, 'Transfer ' || t.id AS detail
        FROM bale_transfer_items i JOIN bale_transfers t ON t.id = i.transfer_id AND t.company_id = ${companyId}
        LEFT JOIN factory_bales b ON b.id = i.production_bale_id
        LEFT JOIN locations a ON a.id = t.source_location_id LEFT JOIN locations z ON z.id = t.destination_location_id
       WHERE b.company_id <> ${companyId} OR a.company_id <> ${companyId} OR z.company_id <> ${companyId}`,
  },
  {
    id: "mix_consumption",
    label: "Mix batches that differ from their sources",
    severity: "critical",
    cause: "The batch weight was changed without its source lines, or a source line is missing",
    action: "Open the batch and compare its weight with the raw material used",
    link: RAW,
    rows: ({ companyId, from, to, config }) => sql`
      SELECT COALESCE(mb.batch_code, mb.name, 'Batch ' || mb.id) AS reference, NULL AS item, COALESCE(mb.batch_date, mb.created_at::date)::text AS day,
             COALESCE(mb.batch_code, mb.name) AS batch, mb.total_weight_kg - COALESCE(SUM(ms.weight_kg), 0) AS kg, mb.operator_user AS who,
             'Batch ' || mb.total_weight_kg || ' KG, sources ' || COALESCE(SUM(ms.weight_kg), 0) || ' KG' AS detail
        FROM factory_mix_batches mb LEFT JOIN factory_mix_batch_sources ms ON ms.mix_batch_id = mb.id
       WHERE mb.company_id = ${companyId} AND mb.deleted_at IS NULL AND mb.carry_forward_from_id IS NULL
         AND COALESCE(mb.batch_date, mb.created_at::date) BETWEEN ${from}::date AND ${to}::date
       GROUP BY mb.id HAVING ABS(mb.total_weight_kg - COALESCE(SUM(ms.weight_kg), 0)) > ${config.reconciliation.kgTolerance}::numeric`,
  },
  {
    id: "table_changes",
    label: "Batches with more output than input",
    severity: "warning",
    cause: "Bales were linked to the wrong batch, or a top-up was not recorded",
    action: "Check the bales of the batch and any missing raw material",
    link: RAW,
    rows: ({ companyId, from, to, config }) => sql`
      SELECT COALESCE(mb.batch_code, mb.name, 'Batch ' || mb.id) AS reference, NULL AS item, COALESCE(mb.batch_date, mb.created_at::date)::text AS day,
             COALESCE(mb.batch_code, mb.name) AS batch, SUM(b.weight_kg) - mb.total_weight_kg AS kg, mb.operator_user AS who,
             'Batch ' || mb.total_weight_kg || ' KG, bales ' || SUM(b.weight_kg) || ' KG' AS detail
        FROM factory_mix_batches mb JOIN factory_bales b ON b.mix_batch_id = mb.id AND b.company_id = ${companyId} AND ${sql.raw(productionBaleEligibleSql("b"))}
       WHERE mb.company_id = ${companyId} AND mb.deleted_at IS NULL
         AND COALESCE(mb.batch_date, mb.created_at::date) BETWEEN ${from}::date AND ${to}::date
       GROUP BY mb.id HAVING SUM(b.weight_kg) - mb.total_weight_kg > ${config.reconciliation.kgTolerance}::numeric`,
  },
  {
    id: "invalid_weights",
    label: "Invalid bale weights",
    severity: "warning",
    cause: "The weight is zero, or far from the usual weight of the product",
    action: "Weigh the bale again",
    link: HISTORY,
    rows: (scope) =>
      bales(
        sql`${produced(scope)} AND (COALESCE(b.weight_kg, 0) <= 0 OR usual.kg > 0 AND (b.weight_kg > usual.kg * 3 OR b.weight_kg * 3 < usual.kg))`,
        sql`'Usual weight ' || COALESCE(usual.kg::text, 'not set') || ' KG'`,
        sql`LEFT JOIN LATERAL (SELECT COALESCE(NULLIF(p.weight_per_bale_kg, 0), p.default_weight_kg) AS kg FROM factory_bale_products p
              WHERE p.id = b.product_id AND p.company_id = ${scope.companyId}) usual ON true`
      ),
  },
  {
    id: "backdated",
    label: "Backdated production",
    severity: "info",
    cause: "The bale or batch was entered more than one day after its date",
    action: "Confirm the date with the person who entered it",
    link: HISTORY,
    rows: (scope) => sql`
      ${bales(sql`${produced(scope)} AND b.created_at::date - b.stock_entry_date > 1`, sql`'Entered on ' || b.created_at::date`)}
      UNION ALL
      SELECT COALESCE(mb.batch_code, mb.name, 'Batch ' || mb.id), NULL, mb.batch_date::text, COALESCE(mb.batch_code, mb.name), mb.total_weight_kg,
             mb.operator_user, 'Batch entered on ' || mb.created_at::date
        FROM factory_mix_batches mb WHERE mb.company_id = ${scope.companyId} AND mb.deleted_at IS NULL
         AND mb.batch_date BETWEEN ${scope.from}::date AND ${scope.to}::date AND mb.created_at::date - mb.batch_date > 1`,
  },
];

export function visibleChecks(context: Pick<ReportContext, "costs" | "selling">): IntegrityCheck[] {
  return INTEGRITY_CHECKS.filter(
    (check) => (context.costs || !check.needsCosts) && (context.selling || !check.needsSelling)
  );
}
