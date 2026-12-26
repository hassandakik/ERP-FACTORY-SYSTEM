// Extracted from ./factoryGroundScanRoutes.ts (Ground Scan persistence queries).
import { type EarlierScan } from "../../../services/factory/scanHistory";
import type { z } from "zod";
import { normalizeGroundScanReference } from "@shared/groundScanReference";
import { pool } from "../../../db";
import type { bulkGroundScanInput, createGroundScanInput } from "./factoryGroundScanRoutesHelpers";

type CreateGroundScanBody = z.infer<typeof createGroundScanInput.body>;
type BulkGroundScanItem = NonNullable<z.infer<typeof bulkGroundScanInput.body>["items"]>[number];

/** Company, resolved location and scanning user shared by every item of one bulk request. */
export type BulkGroundScanScope = {
  companyId: number;
  locVal: number | null;
  userId: string | undefined;
};

// Fixed SQL expressions only; keep in sync with shared/groundScanReference and migration 0020.
// The trim set matches JavaScript trim after removal of the invisible formatting marks.
const groundScanFormatMarks = String.raw`U&'\061C\200B\200C\200D\200E\200F\202A\202B\202C\202D\202E\2060\2066\2067\2068\2069\FEFF'`;
const groundScanTrimCharacters = String.raw`U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000'`;

function groundScanReferenceKeySql(column: "g.reference_number" | "s.reference_number") {
  return `upper(btrim(translate(${column}, ${groundScanFormatMarks}, ''), ${groundScanTrimCharacters}))`;
}

// Scan rows are permanent verification evidence, not the source of truth
// for stock state. Resolve the current bale and its live outbound order
// each read so loading, sale, return, dispatch and deletion show without rescanning.
// Keep the snapshot only for legacy label-only scans with no factory_bales row.
function latestGroundScanItemsSql(locVal: number | null) {
  return `
        WITH scoped_scans AS (
          SELECT g.*, ROW_NUMBER() OVER (
            PARTITION BY ${groundScanReferenceKeySql("g.reference_number")}
            ORDER BY (g.location_id IS NOT NULL) DESC, g.scanned_at DESC, g.id DESC
          ) AS scan_rank
          FROM factory_ground_scan_items g
          WHERE g.company_id = $1
            AND ${locVal === null ? "g.location_id IS NULL" : "g.location_id = $2"}
        )
        SELECT g.id, g.company_id, g.location_id,
               ${groundScanReferenceKeySql("g.reference_number")} AS reference_number,
               COALESCE(NULLIF(bp.article_code, ''), NULLIF(fb.article_code, ''), g.article_code) AS article_code,
               COALESCE(NULLIF(fb.product_name, ''), NULLIF(g.product_name, ''), bp.name) AS product_name,
               COALESCE(fb.weight_kg, g.weight_kg) AS weight_kg,
               CASE
                 WHEN fb.deleted_at IS NOT NULL THEN 'DELETED'
                 WHEN fb.status IN ('DELETED', 'REMOVED') THEN fb.status
                 WHEN fb.status = 'IN_STOCK' AND active_order.status IN ('FINALIZED', 'DISPATCHED', 'SOLD')
                   THEN 'SOLD'
                 WHEN fb.status IN ('IN_STOCK', 'RESERVED_FOR_ORDER')
                   AND planner_container.lifecycle_status IN ('LOADING', 'LOADED', 'SHIPPED', 'ARRIVED', 'DELIVERED')
                   THEN planner_container.lifecycle_status
                 WHEN fb.status IN ('IN_STOCK', 'RESERVED_FOR_ORDER') AND active_order.status = 'LOADING'
                   THEN 'LOADING'
                 WHEN fb.status = 'IN_STOCK' AND active_order.status IN ('PENDING_VERIFICATION', 'VERIFIED')
                   THEN 'RESERVED_FOR_ORDER'
                 ELSE COALESCE(fb.status, g.status)
               END AS status,
               (fb.id IS NOT NULL
                 AND fb.deleted_at IS NULL
                 AND fb.status IN ('IN_STOCK', 'RESERVED_FOR_ORDER')
                 AND (active_order.status = 'LOADING'
                   OR planner_container.lifecycle_status IN ('LOADING', 'LOADED'))) AS is_in_loading_order,
               g.scanned_at, g.scanned_by_user_id,
               fb.stock_entry_date::text AS date_bale_produced,
               fb.worker_name
          FROM scoped_scans g
          LEFT JOIN factory_bales fb
            ON fb.reference_number = ${groundScanReferenceKeySql("g.reference_number")}
           AND fb.company_id = g.company_id::integer
          LEFT JOIN bale_products bp
            ON bp.id = fb.product_id
           AND bp.company_id = g.company_id::integer
          LEFT JOIN LATERAL (
            SELECT co.status
              FROM customer_order_bales cob
              JOIN customer_orders co ON co.id = cob.order_id
             WHERE cob.bale_id = fb.id
               AND co.company_id = fb.company_id
               AND co.deleted_at IS NULL
               AND co.status IN ('LOADING', 'PENDING_VERIFICATION', 'VERIFIED', 'FINALIZED', 'DISPATCHED', 'SOLD')
             ORDER BY CASE co.status
               WHEN 'FINALIZED' THEN 0
               WHEN 'SOLD' THEN 1
               WHEN 'DISPATCHED' THEN 2
               WHEN 'VERIFIED' THEN 3
               WHEN 'PENDING_VERIFICATION' THEN 4
               WHEN 'LOADING' THEN 5
               ELSE 9 END
             LIMIT 1
          ) active_order ON TRUE
          LEFT JOIN LATERAL (
            SELECT cpc.lifecycle_status
            FROM factory_container_plan_bales cpb
            JOIN factory_container_plan_containers cpc ON cpc.id = cpb.plan_container_id
            WHERE cpb.bale_id = fb.id
              AND cpb.company_id = fb.company_id
              AND cpc.company_id = fb.company_id
            LIMIT 1
          ) planner_container ON TRUE
         WHERE g.scan_rank = 1
         ORDER BY g.scanned_at DESC, g.id DESC
      `;
}

export async function listLatestGroundScanItems(companyId: number, locVal: number | null) {
  const query = latestGroundScanItemsSql(locVal);
  return pool.query(query, locVal === null ? [companyId] : [companyId, locVal]);
}

export async function findGroundScanByReference(companyId: number, locVal: number | null, ref: string) {
  return pool.query<EarlierScan>(
    `SELECT s.id, s.reference_number, s.article_code,
            to_char(s.scanned_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI "UTC"') AS scanned_at, u.username AS scanned_by FROM factory_ground_scan_items s
      LEFT JOIN users u ON u.id = s.scanned_by_user_id
      WHERE s.company_id=$1 AND ${groundScanReferenceKeySql("s.reference_number")}=$2
        AND ${locVal === null ? "s.location_id IS NULL" : "s.location_id=$3"} LIMIT 1`,
    locVal === null ? [companyId, ref] : [companyId, ref, locVal]
  );
}

export async function insertGroundScanItem(
  companyId: number,
  locVal: number | null,
  ref: string,
  body: CreateGroundScanBody,
  userId: string | undefined
) {
  const { articleCode, productName, weightKg, status, isInLoadingOrder } = body;
  return pool.query(
    `INSERT INTO factory_ground_scan_items
           (company_id, location_id, reference_number, article_code, product_name,
            weight_kg, status, is_in_loading_order, scanned_by_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT DO NOTHING
         RETURNING *`,
    [
      companyId,
      locVal,
      ref,
      articleCode || null,
      productName || null,
      weightKg || null,
      status || null,
      isInLoadingOrder === true,
      userId,
    ]
  );
}

async function insertBulkGroundScanRow(scope: BulkGroundScanScope, ref: string, item: BulkGroundScanItem) {
  const { companyId, locVal, userId } = scope;
  return pool.query(
    `INSERT INTO factory_ground_scan_items
               (company_id, location_id, reference_number, article_code, product_name,
                weight_kg, status, is_in_loading_order, scanned_at, scanned_by_user_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
             ON CONFLICT DO NOTHING
             RETURNING id`,
    [
      companyId,
      locVal,
      ref,
      item.articleCode || item.article_code || null,
      item.productName || item.product_name || null,
      item.weightKg || item.weight_kg || null,
      item.status || null,
      item.isInLoadingOrder === true,
      item.scannedAt ? new Date(item.scannedAt) : new Date(),
      userId,
    ]
  );
}

/**
 * Persist one item of a bulk scan. Returns true when a row was inserted and
 * false when the item was skipped (empty reference, duplicate, or failed insert).
 */
export async function insertBulkGroundScanItem(scope: BulkGroundScanScope, item: BulkGroundScanItem) {
  const ref = normalizeGroundScanReference(String(item.refCode || item.reference_number || ""));
  if (!ref) return false;
  try {
    // Physical verification must also accept priority non-bale references.
    const insert = await insertBulkGroundScanRow(scope, ref, item);
    // ON CONFLICT DO NOTHING returns no row for a duplicate scan.
    return Boolean(insert.rowCount);
  } catch {
    return false;
  }
}
