import type { ApplicationLanguage } from "@shared/applicationLanguageContract";
import { formatServerMessage, type ServerMessageCode } from "@shared/i18n/serverMessages";

export const TICKET_REMINDER_HOURS = 24;

export type TicketEventType =
  | "ticket_created"
  | "ticket_seen"
  | "ticket_start"
  | "ticket_finalize"
  | "ticket_reopen"
  | "ticket_comment"
  | "ticket_attachment"
  | "ticket_overdue";

export type TicketDispatchEvent = {
  eventType: string;
  createdBy: string;
  assignedTo: string;
  actorId: string | null;
  participantIds: string[];
};

export function ticketEventRecipients(event: TicketDispatchEvent): string[] {
  let recipients: string[];
  switch (event.eventType) {
    case "ticket_created":
    case "ticket_reopen":
    case "ticket_overdue":
      recipients = [event.assignedTo];
      break;
    case "ticket_seen":
    case "ticket_start":
    case "ticket_finalize":
      recipients = [event.createdBy];
      break;
    case "ticket_comment":
    case "ticket_attachment":
      recipients = [event.createdBy, event.assignedTo, ...event.participantIds];
      break;
    default:
      return [];
  }
  return [...new Set(recipients.filter((id) => Boolean(id) && id !== event.actorId))];
}

const TICKET_EVENT_MESSAGES: Record<string, ServerMessageCode> = {
  ticket_created: "TICKET_CREATED",
  ticket_seen: "TICKET_SEEN",
  ticket_start: "TICKET_START",
  ticket_finalize: "TICKET_FINALIZE",
  ticket_reopen: "TICKET_REOPEN",
  ticket_comment: "TICKET_COMMENT",
  ticket_attachment: "TICKET_ATTACHMENT",
  ticket_overdue: "TICKET_OVERDUE",
};

/**
 * Title and text of a ticket notification in `language` (the recipient's
 * saved interface language for e-mail and WhatsApp; English for the stored
 * in-app row). The copy never carries ticket descriptions or amounts.
 */
export function ticketEventCopy(eventType: string, ticketNumber: string, language: ApplicationLanguage = "en") {
  const params = { ticketNumber };
  const code = Object.prototype.hasOwnProperty.call(TICKET_EVENT_MESSAGES, eventType)
    ? TICKET_EVENT_MESSAGES[eventType]
    : "TICKET_UPDATED";
  return {
    eventCode: "TICKET_" + eventType.replace(/^ticket_/, "").toUpperCase(),
    title: formatServerMessage("TICKET_NOTIFICATION_TITLE", language, params),
    message: formatServerMessage(code, language, params),
  };
}

/**
 * support_tickets.id is a bigint, which node-postgres returns as a decimal
 * string. Accept that form (digits only) as well as a number; anything else,
 * including negative or unsafe values, is refused.
 */
function safeTicketId(value: unknown): number | null {
  const id =
    typeof value === "number" ? value : typeof value === "string" && /^\d{1,16}$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Optional authenticated deep link; never construct from user-supplied URLs. */
export function ticketDestinationUrl(
  base: string | undefined,
  sourceMode: string,
  rawTicketId: number | string
): string | null {
  const ticketId = safeTicketId(rawTicketId);
  if (!base || ticketId === null) return null;
  try {
    const parsed = new URL(base);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    const destination = new URL(sourceMode === "factory" ? "/factory/tickets" : "/tickets", parsed.origin);
    destination.searchParams.set("ticketId", String(ticketId));
    return destination.toString();
  } catch {
    return null;
  }
}
