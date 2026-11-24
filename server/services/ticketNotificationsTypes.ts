// Extracted from ./ticketNotifications.ts

export type ClaimedEvent = {
  id: number;
  company_id: number;
  ticket_id: number;
  event_type: string;
  payload: Record<string, unknown>;
};

export type Delivery = {
  id: number;
  company_id: number;
  ticket_id: number;
  recipient_user_id: string;
  channel: "in_app" | "email" | "whatsapp";
  event_type: string;
  ticket_number: string;
  created_by: string;
  assigned_to: string;
  status: string;
  email: string | null;
  email_enabled: boolean | null;
  whatsapp_chat_id: string | null;
  whatsapp_enabled: boolean | null;
  actor_id: string | null;
  source_mode: string;
};
