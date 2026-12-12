// Extracted from ./ticketNotifications.ts
import { pool } from "../../db";

/** Create one overdue event per ticket per 24-hour elapsed period, not per cron tick. */
export async function enqueueTicketOverdueReminders(now: Date = new Date()): Promise<number> {
  const result = await pool.query(
    `WITH eligible AS (
      SELECT t.id, t.company_id,
       floor(extract(epoch FROM ($1::timestamptz - t.due_at)) / 86400)::bigint AS period
      FROM support_tickets t
      WHERE t.status <> 'finalized' AND t.due_at <= $1::timestamptz
       AND NOT EXISTS (
         SELECT 1 FROM support_ticket_outbox o
         WHERE o.event_key = 'ticket:' || t.id || ':overdue:' ||
          floor(extract(epoch FROM ($1::timestamptz - t.due_at)) / 86400)::bigint
       )
      ORDER BY t.due_at DESC
      LIMIT 100
    )
    INSERT INTO support_ticket_outbox(company_id,ticket_id,event_key,event_type,payload)
    SELECT e.company_id,e.id,
      'ticket:' || e.id || ':overdue:' || e.period,'ticket_overdue',
      jsonb_build_object('period',e.period)
    FROM eligible e ON CONFLICT(event_key) DO NOTHING RETURNING id`,
    [now]
  );
  return result.rowCount ?? 0;
}
