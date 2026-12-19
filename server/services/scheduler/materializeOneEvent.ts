// Extracted from ./ticketNotifications.ts
import { pool } from "../../db";
import { ticketNotificationRecipientIds } from "./ticketNotificationsRecipients";
import type { ClaimedEvent } from "./ticketNotificationsTypes";

// An individual access override (user_feature_overrides) replaces the role
// row for the person; POS, Admin and Developer never use overrides.
const TICKET_OVERRIDE_SQL = `SELECT 1 FROM user_feature_overrides o
  WHERE o.company_id=r.company_id AND o.user_id=r.user_id AND o.feature_key='page_ticket_management'
   AND r.role IN ('Owner','Manager','Normal User','ERP Tester','View Only','Create Only')`;
export const TICKET_PAGE_ALLOWED_SQL = `AND (r.role IN ('Admin','Developer')
 OR EXISTS (${TICKET_OVERRIDE_SQL} AND o.enabled=true)
 OR (NOT EXISTS (${TICKET_OVERRIDE_SQL}) AND (
  (r.role='Normal User' AND EXISTS (SELECT 1 FROM role_feature_permissions p
  WHERE p.company_id=r.company_id AND p.role=r.role
   AND p.feature_key='page_ticket_management' AND p.enabled=true))
 OR (r.role NOT IN ('Admin','Developer','Normal User') AND NOT EXISTS
  (SELECT 1 FROM role_feature_permissions p WHERE p.company_id=r.company_id
   AND p.role=r.role AND p.feature_key='page_ticket_management' AND p.enabled=false)))))`;

export async function materializeOneEvent(): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<ClaimedEvent>(
      `SELECT id,company_id,ticket_id,event_type,payload
        FROM support_ticket_outbox
        WHERE processed_at IS NULL AND available_at<=now()
        ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`
    );
    const event = result.rows[0];
    if (!event) {
      await client.query("COMMIT");
      return false;
    }
    const ticketResult = await client.query<{
      ticket_number: string;
      status: string;
      created_by: string;
      assigned_to: string;
    }>(
      `SELECT ticket_number,status,created_by,assigned_to
        FROM support_tickets WHERE id=$1 AND company_id=$2`,
      [event.ticket_id, event.company_id]
    );
    const ticket = ticketResult.rows[0];
    if (skipTicketNotification(ticket, event)) {
      await client.query("UPDATE support_ticket_outbox SET processed_at=now() WHERE id=$1", [event.id]);
      await client.query("COMMIT");
      return true;
    }
    const participants = await client.query<{ user_id: string }>(
      "SELECT user_id FROM support_ticket_participants WHERE company_id=$1 AND ticket_id=$2",
      [event.company_id, event.ticket_id]
    );
    const actor = typeof event.payload?.actorId === "string" ? event.payload.actorId : null;
    // Supervisors are included for overdue tickets only if their existing company-role
    // permissions allow viewing all tickets and the Ticket Management page.
    const supervisors =
      event.event_type === "ticket_overdue"
        ? await client.query<{ user_id: string }>(
            `
      SELECT DISTINCT r.user_id FROM user_company_roles r
      JOIN users u ON u.id=r.user_id AND u.active=true
      WHERE r.company_id=$1 AND r.role IN ('Admin','Developer','Owner','Manager')
       AND (r.role IN ('Admin','Developer') OR NOT EXISTS(
         SELECT 1 FROM role_feature_permissions p WHERE p.company_id=r.company_id
          AND p.role=r.role AND p.feature_key IN ('act_ticket_manage_all','page_ticket_management')
          AND p.enabled=false
       ))`,
            [event.company_id]
          )
        : { rows: [] as { user_id: string }[] };
    const supervisorIds = supervisors.rows.map((x) => x.user_id);
    const recipients = ticketNotificationRecipientIds({
      eventType: event.event_type,
      createdBy: ticket.created_by,
      assignedTo: ticket.assigned_to,
      actor,
      participantIds: participants.rows.map((p) => p.user_id),
      supervisorIds,
    });
    if (recipients.length) {
      const active = await client.query<NotificationRecipient>(
        `SELECT DISTINCT u.id,c.email,c.email_enabled,c.whatsapp_chat_id,c.whatsapp_enabled
           FROM users u JOIN user_company_roles r ON r.user_id=u.id AND r.company_id=$1
           LEFT JOIN support_ticket_notification_contacts c ON c.company_id=r.company_id AND c.user_id=u.id
          WHERE u.active=true AND u.id=ANY($2::varchar[]) ${TICKET_PAGE_ALLOWED_SQL}`,
        [event.company_id, recipients]
      );
      for (const recipient of active.rows) {
        for (const channel of notificationChannels(recipient)) {
          await client.query(
            `INSERT INTO support_ticket_notifications(company_id,ticket_id,outbox_id,recipient_user_id,channel)
              VALUES($1,$2,$3,$4,$5) ON CONFLICT(outbox_id,recipient_user_id,channel) DO NOTHING`,
            [event.company_id, event.ticket_id, event.id, recipient.id, channel]
          );
        }
      }
    }
    await client.query("UPDATE support_ticket_outbox SET processed_at=now(),last_error=NULL WHERE id=$1", [event.id]);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
      // ROLLBACK fails only if the connection is gone; the original error is rethrown.
    });
    throw error;
  } finally {
    client.release();
  }
}

function skipTicketNotification(ticket: { status: string } | undefined, event: ClaimedEvent) {
  return !ticket || (event.event_type === "ticket_overdue" && ticket.status === "finalized");
}

type NotificationRecipient = {
  id: string;
  email: string | null;
  email_enabled: boolean | null;
  whatsapp_chat_id: string | null;
  whatsapp_enabled: boolean | null;
};

function notificationChannels(recipient: NotificationRecipient) {
  const channels = ["in_app"];
  if (recipient.email_enabled && recipient.email) channels.push("email");
  if (recipient.whatsapp_enabled && recipient.whatsapp_chat_id) channels.push("whatsapp");
  return channels;
}
