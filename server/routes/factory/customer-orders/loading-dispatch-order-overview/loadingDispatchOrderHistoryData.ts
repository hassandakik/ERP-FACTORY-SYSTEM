/**
 * Phase 9 — paginated, immutable Factory dispatch activity timeline.
 * Includes both existing physical events and Phase 4-8 financial events,
 * plus signed closure revisions; never rewrites or summarizes raw audit events.
 * Cursor is composite (timestamp, ID, source) and scoped to ONE company/order.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../../db";
import { resultRows } from "../../../../lib/queryResult";
import { cursorFor, readCursor } from "./loadingDispatchOrderHistoryCursor";
import { dispatchHistoryEventsSql } from "./loadingDispatchOrderHistoryQuery";

export type DispatchHistorySource = "ALL" | "PHYSICAL" | "FINANCIAL" | "CLOSURE";
export interface DispatchHistoryEntry {
  source: "PHYSICAL" | "FINANCIAL" | "CLOSURE";
  id: string;
  dispatchId: string | null;
  eventType: string;
  actorUsername: string;
  createdAt: string;
  reason: string | null;
  details: Record<string, unknown>;
}
export interface DispatchHistoryPage {
  entries: DispatchHistoryEntry[];
  nextCursor: string | null;
  hasMore: boolean;
  sourceFilter: DispatchHistorySource;
  pageSize: number;
  financialSchemaInstalled: boolean;
}
export async function loadDispatchOrderHistoryPageTx(
  tx: DbTransaction,
  args: {
    companyId: number;
    orderId: number;
    source: DispatchHistorySource;
    dispatchId?: number;
    cursor?: string | null;
    limit: number;
  }
): Promise<DispatchHistoryPage> {
  if (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 100) {
    throw new Error("HISTORY_LIMIT_INVALID");
  }
  const cursor = readCursor(args.cursor ?? null);
  const [schema] = resultRows(
    await tx.execute(sql`
    SELECT to_regclass('public.factory_dispatch_financial_events') IS NOT NULL AS ready
  `)
  );
  const financeInstalled = schema?.ready === true;
  const all = await tx.execute(dispatchHistoryEventsSql(args, cursor, financeInstalled));
  const allRows = resultRows(all);
  const page = allRows.slice(0, args.limit);
  const entries: DispatchHistoryEntry[] = page.map((r) => ({
    source: r.source === "F" ? "FINANCIAL" : r.source === "C" ? "CLOSURE" : "PHYSICAL",
    id: String(r.id),
    dispatchId: r.dispatchId == null ? null : String(r.dispatchId),
    eventType: String(r.eventType),
    actorUsername: String(r.actorUsername ?? "System"),
    createdAt: new Date(String(r.createdAt)).toISOString(),
    reason: r.reason == null ? null : String(r.reason),
    details:
      r.details && typeof r.details === "object" && !Array.isArray(r.details)
        ? (r.details as Record<string, unknown>)
        : {},
  }));
  const hasMore = allRows.length > args.limit;
  return {
    entries,
    hasMore,
    nextCursor: hasMore && page.length ? cursorFor(page[page.length - 1]) : null,
    sourceFilter: args.source,
    pageSize: args.limit,
    financialSchemaInstalled: financeInstalled,
  };
}
