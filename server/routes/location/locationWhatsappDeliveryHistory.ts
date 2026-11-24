// Extracted from ./locationWhatsappDeliveryRoutes.ts: the delivery-history
// queries and the history/summary response shapes for
// GET /api/locations/:locationId/whatsapp-deliveries.
import { pool } from "../../db";
// pg returns DATE columns as local-midnight Dates; this formats them as YYYY-MM-DD without a timezone shift.
import { statementDateKey } from "../../lib/accountStatementExportSafety";
import { isoOrNull } from "./locationWhatsappDeliveryRoutesHelpers";

type DeliveryHistoryRow = {
  id: string | number;
  source: "manual" | "scheduled" | "retry";
  retry_of_id: string | number | null;
  status: "running" | "sent" | "failed" | "skipped_empty";
  include_cost: boolean;
  include_zero_stock: boolean;
  include_negative_stock: boolean;
  stock_group_id: number | null;
  stock_group_unassigned: boolean;
  stock_group_name: string | null;
  category_id: number | null;
  category_name: string | null;
  initiated_by_user_id: string | null;
  initiated_by_username: string | null;
  scheduled_for: string | Date | null;
  destination_group_name: string | null;
  report_generated_at: string | Date | null;
  item_count: number | null;
  page_count: number | null;
  file_name: string | null;
  error: string | null;
  started_at: string | Date;
  completed_at: string | Date | null;
};

type DeliverySummaryRow = {
  latest_status: "running" | "sent" | "failed" | "skipped_empty" | null;
  latest_error: string | null;
  latest_at: string | Date | null;
  last_sent_at: string | Date | null;
  last_sent_source: "manual" | "scheduled" | "retry" | null;
  last_sent_include_cost: boolean | null;
};

/** The `limit` query parameter: 50 by default, clamped to 1..100. */
export function deliveryHistoryLimit(rawLimit: unknown): number {
  const parsedLimit = Number.parseInt(String(rawLimit ?? "50"), 10);
  return Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 50;
}

export async function loadDeliveryHistory(
  locationId: number,
  companyId: number,
  limit: number
): Promise<DeliveryHistoryRow[]> {
  const result = await pool.query<DeliveryHistoryRow>(
    `SELECT d.id, d.source, d.retry_of_id, d.status,
                  d.include_cost, d.include_zero_stock, d.include_negative_stock,
                  d.stock_group_id, d.stock_group_unassigned, sg.name AS stock_group_name,
                  d.category_id, sc.name AS category_name,
                  d.initiated_by_user_id, u.username AS initiated_by_username,
                  d.scheduled_for, d.destination_group_name,
                  d.report_generated_at, d.item_count, d.page_count, d.file_name,
                  d.error, d.started_at, d.completed_at
             FROM location_whatsapp_stock_deliveries d
             LEFT JOIN stock_groups sg ON sg.id = d.stock_group_id AND sg.company_id = d.company_id
             LEFT JOIN stock_categories sc ON sc.id = d.category_id AND sc.company_id = d.company_id
             LEFT JOIN users u ON u.id = d.initiated_by_user_id
            WHERE d.location_id = $1 AND d.company_id = $2
            ORDER BY d.started_at DESC, d.id DESC
            LIMIT $3`,
    [locationId, companyId, limit]
  );
  return result.rows;
}

export async function loadDeliverySummary(
  locationId: number,
  companyId: number
): Promise<DeliverySummaryRow | undefined> {
  const summaryResult = await pool.query<DeliverySummaryRow>(
    `SELECT
             (SELECT status FROM location_whatsapp_stock_deliveries
               WHERE location_id = $1 AND company_id = $2
               ORDER BY started_at DESC, id DESC LIMIT 1) AS latest_status,
             (SELECT error FROM location_whatsapp_stock_deliveries
               WHERE location_id = $1 AND company_id = $2
               ORDER BY started_at DESC, id DESC LIMIT 1) AS latest_error,
             (SELECT started_at FROM location_whatsapp_stock_deliveries
               WHERE location_id = $1 AND company_id = $2
               ORDER BY started_at DESC, id DESC LIMIT 1) AS latest_at,
             (SELECT COALESCE(completed_at, started_at) FROM location_whatsapp_stock_deliveries
               WHERE location_id = $1 AND company_id = $2 AND status = 'sent'
               ORDER BY started_at DESC, id DESC LIMIT 1) AS last_sent_at,
             (SELECT source FROM location_whatsapp_stock_deliveries
               WHERE location_id = $1 AND company_id = $2 AND status = 'sent'
               ORDER BY started_at DESC, id DESC LIMIT 1) AS last_sent_source,
             (SELECT include_cost FROM location_whatsapp_stock_deliveries
               WHERE location_id = $1 AND company_id = $2 AND status = 'sent'
               ORDER BY started_at DESC, id DESC LIMIT 1) AS last_sent_include_cost`,
    [locationId, companyId]
  );
  return summaryResult.rows[0];
}

// Deliveries that a running or successful retry already covers cannot be retried again.
function blockedRetryParentIds(rows: DeliveryHistoryRow[]): Set<number> {
  return new Set(
    rows
      .filter(
        (row) =>
          row.source === "retry" && row.retry_of_id != null && (row.status === "running" || row.status === "sent")
      )
      .map((row) => Number(row.retry_of_id))
  );
}

function deliveryView(row: DeliveryHistoryRow, blockedRetryParents: Set<number>) {
  return {
    id: Number(row.id),
    source: row.source,
    retryOfId: row.retry_of_id == null ? null : Number(row.retry_of_id),
    status: row.status,
    includeCost: row.include_cost,
    includeZeroStock: row.include_zero_stock,
    includeNegativeStock: row.include_negative_stock,
    stockGroupId: row.stock_group_id,
    stockGroupName: row.stock_group_unassigned ? "Unassigned" : row.stock_group_name,
    categoryId: row.category_id,
    categoryName: row.category_name,
    initiatedByUserId: row.initiated_by_user_id,
    initiatedByUsername: row.initiated_by_username,
    scheduledFor: statementDateKey(row.scheduled_for),
    destinationGroupName: row.destination_group_name,
    reportGeneratedAt: isoOrNull(row.report_generated_at),
    itemCount: row.item_count,
    pageCount: row.page_count,
    fileName: row.file_name,
    error: row.error,
    startedAt: isoOrNull(row.started_at),
    completedAt: isoOrNull(row.completed_at),
    canRetry: (row.status === "failed" || row.status === "skipped_empty") && !blockedRetryParents.has(Number(row.id)),
  };
}

export function deliveryHistoryView(rows: DeliveryHistoryRow[]) {
  const blockedRetryParents = blockedRetryParentIds(rows);
  return rows.map((row) => deliveryView(row, blockedRetryParents));
}

export function deliverySummaryView(summary: DeliverySummaryRow | undefined) {
  return {
    latestStatus: summary?.latest_status ?? null,
    latestError: summary?.latest_error ?? null,
    latestAt: isoOrNull(summary?.latest_at),
    lastSentAt: isoOrNull(summary?.last_sent_at),
    lastSentSource: summary?.last_sent_source ?? null,
    lastSentIncludeCost: summary?.last_sent_include_cost ?? null,
  };
}
