// Extracted from ./ticketNotifications.ts
import { parseApplicationLanguage } from "@shared/applicationLanguageContract";
import { pool } from "../../db";
import { logger } from "../../lib/logger";
import { sendWhatsAppTextToChatId } from "../whatsappService";
import { ticketEventCopy, ticketDestinationUrl } from "./ticketNotificationPolicy";
import { sendTicketEmail } from "./ticketNotificationsChannels";
import type { Delivery } from "./ticketNotificationsTypes";
import { defined } from "@shared/defined";

/** Sends one claimed email or WhatsApp delivery; claimDelivery is the runner's claim step. */
export async function deliverExternal(
  channel: "email" | "whatsapp",
  claimDelivery: (channel: "email" | "whatsapp") => Promise<Delivery | { skipped: true } | null>
): Promise<boolean> {
  const d = await claimDelivery(channel);
  if (!d) return false;
  if ("skipped" in d) return true;
  // E-mail and WhatsApp leave the browser, so they use the recipient's saved language.
  const copy = ticketEventCopy(d.event_type, d.ticket_number, parseApplicationLanguage(d.preferred_language));
  const deepLink = ticketDestinationUrl(process.env.TICKET_APP_BASE_URL, d.source_mode, d.ticket_id);
  const message = deepLink ? `${copy.message}\n${deepLink}` : copy.message;
  try {
    if (channel === "email") await sendTicketEmail(defined(d.email, "recipient email"), copy.title, message);
    else {
      const { success, error } = await sendWhatsAppTextToChatId(
        defined(d.whatsapp_chat_id, "recipient WhatsApp chat"),
        message
      );
      if (!success) throw new Error(error || "WhatsApp provider rejected the message");
    }
    await pool.query(
      `UPDATE support_ticket_notifications SET delivery_status='sent',sent_at=now(),error=NULL WHERE id=$1 AND delivery_status='sending'`,
      [d.id]
    );
  } catch (error) {
    // It may have been accepted by the provider before a timeout/disconnect.
    // Mark uncertain instead of risking duplicate send through an automatic retry.
    logger.warn("[TicketNotifications] External send uncertain", {
      deliveryId: d.id,
      channel,
      message: error instanceof Error ? error.message : "Delivery failed",
    });
    await pool.query(
      `UPDATE support_ticket_notifications SET delivery_status='uncertain',error=$2 WHERE id=$1 AND delivery_status='sending'`,
      [d.id, "Provider did not confirm acceptance; manual review required"]
    );
  }
  return true;
}
