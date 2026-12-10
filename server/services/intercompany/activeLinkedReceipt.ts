import { sql } from "drizzle-orm";
import { intercompanyDestinationReceipts } from "@shared/schema";

/** A receipt stays in the audit history after exact compensation. */
export function activeLinkedReceipt(){
  return sql`NOT EXISTS (SELECT 1 FROM intercompany_audit_events rev
    WHERE rev.event_type='intercompany-linked-receipt-reversed'
      AND rev.event_key='ic-linked-receipt-reversed:'||${intercompanyDestinationReceipts.id})`;
}
