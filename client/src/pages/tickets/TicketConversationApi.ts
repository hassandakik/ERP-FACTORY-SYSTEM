import { refreshListsAndWait } from "@/lib/refreshGroups";
import { ticketsText } from "@/i18n/catalog/tickets";
// Extracted from ./TicketConversation.tsx to keep that module under the source-size cap.
type Ticket = {
  id: number;
  ticketNumber: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  assignedTo: string;
  createdBy: string;
};
export type Detail = {
  ticket: Ticket;
  records: { id: number; recordType: string; displayReference: string }[];
  capabilities: { seen: boolean; start: boolean; finalize: boolean; reopen: boolean };
};
export type Comment = { id: number; authorId: string; body: string; createdAt: string };
export type Attachment = {
  id: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: string;
};
export type TicketEvent = { id: number; actorId: string; eventType: string; reason: string | null; createdAt: string };
export type Conversation = { comments: Comment[]; attachments: Attachment[]; events: TicketEvent[] };

export async function readJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "include", cache: "no-store" });
  if (!res.ok)
    throw new Error(
      res.status === 403 || res.status === 404
        ? ticketsText("tickets.youCannotAccessThis")
        : ticketsText("tickets.couldNotLoadTicket")
    );
  return res.json() as Promise<T>;
}
export async function uploadFile(ticketId: number, file: File) {
  if (file.size > 5 * 1024 * 1024 || file.size === 0) throw new Error(ticketsText("tickets.fileMustBeBetween"));
  const data = new FormData();
  data.append("file", file, file.name);
  // The application's global API fetch wrapper supplies X-CSRF-Token for multipart writes.
  const response = await fetch(`/api/tickets/${ticketId}/attachments`, {
    method: "POST",
    body: data,
    credentials: "include",
  });
  if (!response.ok) {
    const info = await response.json().catch(() => ({ message: ticketsText("tickets.uploadFailed") }));
    throw new Error(info.message || ticketsText("tickets.uploadFailed"));
  }
}

/** Reloads a ticket, its conversation and the ticket list. */
export function refreshTicket(companyId: number | undefined, ticketId: number) {
  return refreshListsAndWait([
    ["ticket-detail", companyId, ticketId],
    ["ticket-conversation", companyId, ticketId],
    ["tickets", companyId],
  ]);
}
