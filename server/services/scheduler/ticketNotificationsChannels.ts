// Extracted from ./ticketNotifications.ts
import nodemailer from "nodemailer";
import { pool } from "../../db";

export function emailConfigured(): boolean {
  return !!(
    process.env.TICKET_SMTP_HOST &&
    process.env.TICKET_SMTP_USER &&
    process.env.TICKET_SMTP_PASS &&
    process.env.TICKET_SMTP_FROM
  );
}
export async function whatsappConfigured(): Promise<boolean> {
  try {
    const r = await pool.query<{ enabled: boolean; instance_id: string | null; api_token: string | null }>(
      "SELECT enabled,instance_id,api_token FROM whatsapp_settings WHERE id=1"
    );
    return Boolean(r.rows[0]?.enabled && r.rows[0]?.instance_id && r.rows[0]?.api_token);
  } catch {
    return false;
  }
}

export async function sendTicketEmail(address: string, title: string, message: string): Promise<void> {
  const transport = nodemailer.createTransport({
    host: process.env.TICKET_SMTP_HOST,
    port: Number(process.env.TICKET_SMTP_PORT || 587),
    secure: process.env.TICKET_SMTP_SECURE === "true",
    auth: { user: process.env.TICKET_SMTP_USER!, pass: process.env.TICKET_SMTP_PASS! },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    requireTLS: process.env.TICKET_SMTP_SECURE !== "true",
    tls: { rejectUnauthorized: true },
  });
  try {
    await transport.sendMail({
      from: process.env.TICKET_SMTP_FROM!,
      to: address,
      subject: title,
      text: message,
    });
  } finally {
    transport.close();
  }
}
