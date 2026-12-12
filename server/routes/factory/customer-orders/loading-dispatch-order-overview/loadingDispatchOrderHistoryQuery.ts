/**
 * The mixed physical, financial (once installed) and closure activity of one
 * company's order, newest first, filtered by source and continued after a
 * cursor. The cursor time keeps PostgreSQL's microseconds (cursorAt).
 */
import { sql, type SQL } from "drizzle-orm";
import type { DispatchHistorySource } from "./loadingDispatchOrderHistoryData";

export function dispatchHistoryEventsSql(
  args: { companyId: number; orderId: number; source: DispatchHistorySource; dispatchId?: number; limit: number },
  cursor: { at: string; id: string; source: string } | null,
  financeInstalled: boolean
): SQL {
  const financialUnion = financeInstalled
    ? sql`
    UNION ALL
    SELECT 'F'::text AS source,f.id::bigint AS id,
      f.dispatch_id::text AS "dispatchId",f.event_type AS "eventType",
      f.actor_username AS "actorUsername",f.created_at::timestamptz AS "createdAt",
      f.reason AS reason,f.details AS details
    FROM factory_dispatch_financial_events f
    WHERE f.company_id=${args.companyId} AND f.order_id=${args.orderId}
      ${args.dispatchId ? sql`AND f.dispatch_id=${args.dispatchId}` : sql``}
  `
    : sql``;
  return sql`
    SELECT *,to_char(all_events."createdAt" AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "cursorAt" FROM (
      SELECT 'P'::text AS source,e.id::bigint AS id,
        e.dispatch_id::text AS "dispatchId",e.event_type AS "eventType",
        e.actor_username AS "actorUsername",e.created_at::timestamptz AS "createdAt",
        NULL::text AS reason,e.event_data AS details
      FROM factory_loading_dispatch_events e
      WHERE e.company_id=${args.companyId} AND e.order_id=${args.orderId}
        ${args.dispatchId ? sql`AND e.dispatch_id=${args.dispatchId}` : sql``}
      UNION ALL
      SELECT 'C'::text AS source,h.id::bigint AS id,
        h.dispatch_id::text AS "dispatchId",
        'TRIP_CLOSURE_REVISION'::text AS "eventType",
        h.closed_by_username AS "actorUsername",
        h.closed_at::timestamptz AS "createdAt",
        h.discrepancy_reason AS reason,
        jsonb_build_object(
          'revision',h.revision,
          'approvedWithDiscrepancies',h.approved_with_discrepancies,
          'closeFingerprint',h.close_fingerprint,
          'reopenedAt',h.reopened_at,'reopenReason',h.reopen_reason,
          'reopenedBy',h.reopened_by_username
        ) AS details
      FROM factory_loading_dispatch_closure_history h
      WHERE h.company_id=${args.companyId} AND h.order_id=${args.orderId}
        ${args.dispatchId ? sql`AND h.dispatch_id=${args.dispatchId}` : sql``}
      ${financialUnion}
    ) all_events
    WHERE TRUE
      ${
        args.source === "PHYSICAL"
          ? sql`AND all_events.source='P'`
          : args.source === "FINANCIAL"
            ? sql`AND all_events.source='F'`
            : args.source === "CLOSURE"
              ? sql`AND all_events.source='C'`
              : sql``
      }
      ${
        cursor
          ? sql`AND (all_events."createdAt",all_events.id,all_events.source)
          < (${cursor.at}::timestamptz,${cursor.id}::bigint,${cursor.source}::text)`
          : sql``
      }
    ORDER BY all_events."createdAt" DESC,all_events.id DESC,all_events.source DESC
    LIMIT ${args.limit + 1}
  `;
}
