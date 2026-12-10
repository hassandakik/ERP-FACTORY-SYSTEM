import { sql } from "drizzle-orm";
import { intercompanyDestinationReceipts as r, intercompanyTrades as t } from "@shared/schema";
import { linkedReceiptEffectiveSql } from "./linkedReceiptEffectiveSql";

/** Correlate the same lifecycle rules with the typed Drizzle receipt/owner
 * query. Call from queries that already join and authorize both tables. */
const fromCurrent = sql`
  FROM (SELECT ${r.id} AS id,${r.relationshipId} AS relationship_id,${r.destinationCompanyId} AS destination_company_id,
    ${r.postingDate} AS posting_date) r
  CROSS JOIN (SELECT ${t.id} AS id,${t.sourceCompanyId} AS source_company_id,${t.physicalContainerId} AS physical_container_id) t
  CROSS JOIN LATERAL(${sql.raw(linkedReceiptEffectiveSql)}) effective
`;
export const linkedReceiptHeldPostingDate = sql<string | null>`(SELECT effective.held_posting_date::text ${fromCurrent})`;
export const linkedReceiptEffectiveDate = sql<string | null>`(SELECT effective.posting_date::text ${fromCurrent})`;
export const linkedReceiptEffectiveSuspended = sql<boolean>`(SELECT effective.state='suspended' ${fromCurrent})`;
export const linkedReceiptEffectiveVersion = sql<number>`(SELECT effective.version ${fromCurrent})`;
export const linkedReceiptEffectiveHold = sql<boolean>`(SELECT effective.hold ${fromCurrent})`;
export const linkedReceiptEffectiveStockSuspended = sql<boolean>`(SELECT effective.stock_suspended ${fromCurrent})`;
