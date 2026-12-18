/**
 * Ticket notification runner. Runs only from the existing scheduler and only when enabled.
 * Delivery contract: in-app inserts are transactional/idempotent. External provider sends
 * are at-most-once; ambiguous results are flagged for review, never blindly resent.
 */
import { pool } from "../../db";
import { logger } from "../../lib/logger";

import { ticketEventCopy } from "./ticketNotificationPolicy";
import { emailConfigured, whatsappConfigured } from "./ticketNotificationsChannels";
import { deliverExternal } from "./ticketNotificationsExternal";
import { enqueueTicketOverdueReminders } from "./ticketNotificationsOverdue";
import type { Delivery } from "./ticketNotificationsTypes";
import { TICKET_PAGE_ALLOWED_SQL, materializeOneEvent } from "./materializeOneEvent";

export { enqueueTicketOverdueReminders } from "./ticketNotificationsOverdue";
const MAX_EVENTS_PER_TICK = 40;
const MAX_DELIVERIES_PER_TICK = 80;

async function claimDelivery(channel: "email" | "whatsapp"): Promise<Delivery | { skipped: true } | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<Delivery>(
      `
      SELECT n.id,n.company_id,n.ticket_id,n.recipient_user_id,n.channel,
       o.event_type,t.ticket_number,t.created_by,t.assigned_to,t.status,t.source_mode,
       c.email,c.email_enabled,c.whatsapp_chat_id,c.whatsapp_enabled,
       o.payload->>'actorId' AS actor_id,lp.preferred_language
      FROM support_ticket_notifications n
      JOIN support_ticket_outbox o ON o.id=n.outbox_id AND o.company_id=n.company_id
      JOIN support_tickets t ON t.id=n.ticket_id AND t.company_id=n.company_id
      JOIN users u ON u.id=n.recipient_user_id AND u.active=true
      JOIN user_company_roles r ON r.user_id=u.id AND r.company_id=n.company_id
      LEFT JOIN support_ticket_notification_contacts c ON c.company_id=n.company_id AND c.user_id=n.recipient_user_id
      LEFT JOIN user_language_preferences lp ON lp.user_id=n.recipient_user_id
      WHERE n.delivery_status='pending' AND n.next_attempt_at<=now() AND n.channel=$1
        ${TICKET_PAGE_ALLOWED_SQL}
      ORDER BY n.id LIMIT 1 FOR UPDATE OF n SKIP LOCKED
    `,
      [channel]
    );
    const d = result.rows[0];
    if (!d) {
      await client.query("COMMIT");
      return null;
    }
    // Recheck access at send time so reassigned/removed participants cannot receive stale notifications.
    const allowed = await client.query(
      `SELECT 1 WHERE $1=$2 OR $1=$3 OR EXISTS(
        SELECT 1 FROM support_ticket_participants
        WHERE company_id=$4 AND ticket_id=$5 AND user_id=$1
       ) OR EXISTS(
        SELECT 1 FROM user_company_roles r
        WHERE r.user_id=$1 AND r.company_id=$4
         AND r.role IN ('Admin','Developer','Owner','Manager')
         AND (r.role IN ('Admin','Developer') OR NOT EXISTS(
           SELECT 1 FROM role_feature_permissions p WHERE p.company_id=r.company_id
            AND p.role=r.role AND p.feature_key IN ('act_ticket_manage_all','page_ticket_management')
            AND p.enabled=false
         ))
       )`,
      [d.recipient_user_id, d.created_by, d.assigned_to, d.company_id, d.ticket_id]
    );
    if (
      !allowed.rowCount ||
      (d.event_type === "ticket_overdue" && d.status === "finalized") ||
      (channel === "email" && (!d.email_enabled || !d.email)) ||
      (channel === "whatsapp" && (!d.whatsapp_enabled || !d.whatsapp_chat_id))
    ) {
      await client.query(
        "UPDATE support_ticket_notifications SET delivery_status='suppressed',error='Not eligible or no consent' WHERE id=$1",
        [d.id]
      );
      await client.query("COMMIT");
      return { skipped: true };
    }
    if ((channel === "email" && !emailConfigured()) || (channel === "whatsapp" && !(await whatsappConfigured()))) {
      await client.query(
        `UPDATE support_ticket_notifications SET next_attempt_at=now()+interval '15 minutes',error='Channel not configured'
         WHERE id=$1`,
        [d.id]
      );
      await client.query("COMMIT");
      return { skipped: true };
    }
    // Commit 'sending' BEFORE the external call. If the process crashes, the send is uncertain
    // and cannot be automatically repeated, avoiding duplicate WhatsApp/email messages.
    await client.query(
      `UPDATE support_ticket_notifications SET delivery_status='sending',attempt_count=attempt_count+1,
        last_attempt_at=now(),error=NULL WHERE id=$1`,
      [d.id]
    );
    await client.query("COMMIT");
    return d;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
      // ROLLBACK fails only if the connection is gone; the original error is rethrown.
    });
    throw error;
  } finally {
    client.release();
  }
}

async function deliverInApp(): Promise<boolean> {
  // Inbox insertion and completion are one transaction; SKIP LOCKED prevents duplicates.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<Delivery>(`
      SELECT n.id,n.company_id,n.ticket_id,n.recipient_user_id,n.channel,
       o.event_type,t.ticket_number,t.created_by,t.assigned_to,t.status,t.source_mode,
       o.payload->>'actorId' AS actor_id
       FROM support_ticket_notifications n
       JOIN support_ticket_outbox o ON o.id=n.outbox_id AND o.company_id=n.company_id
       JOIN support_tickets t ON t.id=n.ticket_id AND t.company_id=n.company_id
       JOIN users u ON u.id=n.recipient_user_id AND u.active=true
       JOIN user_company_roles r ON r.user_id=u.id AND r.company_id=n.company_id
      WHERE n.delivery_status='pending' AND n.channel='in_app'
       AND n.next_attempt_at<=now() ${TICKET_PAGE_ALLOWED_SQL}
      ORDER BY n.id LIMIT 1 FOR UPDATE OF n SKIP LOCKED`);
    const d = result.rows[0];
    if (!d) {
      await client.query("COMMIT");
      return false;
    }
    const access = await client.query(
      `SELECT 1 WHERE $1=$2 OR $1=$3 OR EXISTS(
       SELECT 1 FROM support_ticket_participants
       WHERE company_id=$4 AND ticket_id=$5 AND user_id=$1) OR EXISTS(
       SELECT 1 FROM user_company_roles r WHERE r.user_id=$1 AND r.company_id=$4
        AND r.role IN ('Admin','Developer','Owner','Manager')
        AND (r.role IN ('Admin','Developer') OR NOT EXISTS(
         SELECT 1 FROM role_feature_permissions p WHERE p.company_id=r.company_id
          AND p.role=r.role AND p.feature_key IN ('act_ticket_manage_all','page_ticket_management')
          AND p.enabled=false
        )))`,
      [d.recipient_user_id, d.created_by, d.assigned_to, d.company_id, d.ticket_id]
    );
    if (!access.rowCount || (d.event_type === "ticket_overdue" && d.status === "finalized")) {
      await client.query("UPDATE support_ticket_notifications SET delivery_status='suppressed' WHERE id=$1", [d.id]);
    } else {
      const copy = ticketEventCopy(d.event_type, d.ticket_number);
      await client.query(
        `INSERT INTO notifications(recipient_user_id,event_type,title,message,entity_type,entity_id,triggered_by_user_id,company_id,is_read)
         VALUES($1,$2,$3,$4,'support_ticket',$5,$6,$7,false)`,
        [d.recipient_user_id, copy.eventCode, copy.title, copy.message, d.ticket_id, d.actor_id, d.company_id]
      );
      await client.query(
        `UPDATE support_ticket_notifications SET delivery_status='delivered',sent_at=now(),delivered_at=now()
         WHERE id=$1`,
        [d.id]
      );
    }
    await client.query("COMMIT");
    return true;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {
      // ROLLBACK fails only if the connection is gone; the original error is rethrown.
    });
    throw e;
  } finally {
    client.release();
  }
}

/** A background tick; does not access app requests, and never changes vouchers. */
export async function runTicketNotificationTick(): Promise<void> {
  if (process.env.TICKET_NOTIFICATIONS_ENABLED !== "true") return;
  try {
    await enqueueTicketOverdueReminders();
    for (let i = 0; i < MAX_EVENTS_PER_TICK; i++) if (!(await materializeOneEvent())) break;
    // After a restart, a provider call left in 'sending' is ambiguous, not retryable.
    await pool.query(
      `UPDATE support_ticket_notifications
         SET delivery_status='uncertain',error='Worker restarted before provider confirmation'
       WHERE delivery_status='sending' AND last_attempt_at<now()-interval '5 minutes'`
    );
    for (let i = 0; i < MAX_DELIVERIES_PER_TICK; i++) {
      if (!(await deliverInApp())) break;
    }
    for (const channel of ["email", "whatsapp"] as const) {
      for (let i = 0; i < 20; i++) if (!(await deliverExternal(channel, claimDelivery))) break;
    }
  } catch (error) {
    logger.error("[TicketNotifications] Worker tick failed", { error });
    throw error;
  }
}
