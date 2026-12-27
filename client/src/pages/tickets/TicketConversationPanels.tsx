// Extracted from ./TicketConversation.tsx to keep that module under the source-size cap.
import { CodeLabel } from "@/components/CodeLabel";
import { formatDateTime } from "@/lib/format";
import type { Attachment, Comment, TicketEvent } from "./TicketConversationApi";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { ticketsCatalog, ticketsText } from "@/i18n/catalog/tickets";

export function TicketAttachmentList({
  ticketId,
  attachments,
  userNames,
}: {
  ticketId: number;
  attachments: Attachment[] | undefined;
  userNames: Map<string, string>;
}) {
  const { tNode } = useModuleTranslation(ticketsCatalog);

  return (
    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
      {attachments?.map((a) => (
        <div key={a.id} className="min-w-0 rounded-lg border p-3">
          {a.mimeType.startsWith("image/") && (
            <img
              src={`/api/tickets/${ticketId}/attachments/${a.id}`}
              alt={a.fileName}
              loading="lazy"
              className="mb-2 max-h-48 w-full rounded object-contain"
            />
          )}
          <a
            href={`/api/tickets/${ticketId}/attachments/${a.id}`}
            target="_blank"
            rel="noreferrer"
            className="break-all text-sm underline"
          >
            {a.fileName}
          </a>
          <p className="text-xs text-muted-foreground">
            {tNode("tickets.ticketConversationPanels.kb", {
              value: (a.sizeBytes / 1024).toFixed(0),
              userNames: userNames.get(a.uploadedBy) ?? ticketsText("tickets.employee"),
            })}
          </p>
        </div>
      ))}
    </div>
  );
}

export function TicketCaseHistory({
  events,
  userNames,
}: {
  events: TicketEvent[] | undefined;
  userNames: Map<string, string>;
}) {
  const { t } = useModuleTranslation(ticketsCatalog);

  return (
    <div className="rounded-xl border bg-card p-4 sm:p-6">
      <h3 className="font-semibold">{t("tickets.ticketConversationPanels.caseHistory")}</h3>
      <ol className="mt-3 space-y-2 text-sm">
        {events?.map((event) => (
          <li key={event.id} className="rounded-md border-s-2 ps-3">
            <span className="font-medium">
              <CodeLabel code={event.eventType} />
            </span>
            <span className="ms-2 text-xs text-muted-foreground">
              {userNames.get(event.actorId) ?? t("tickets.employee")} · {formatDateTime(event.createdAt)}
            </span>
            {event.reason && <p className="mt-1 whitespace-pre-wrap break-words text-xs">{event.reason}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function TicketCommentList({
  comments,
  userNames,
}: {
  comments: Comment[] | undefined;
  userNames: Map<string, string>;
}) {
  const { t } = useModuleTranslation(ticketsCatalog);

  return (
    <div className="mt-3 space-y-3">
      {comments?.map((c) => (
        <div key={c.id} className="rounded-lg bg-muted/50 p-3">
          <p className="text-xs text-muted-foreground">
            {userNames.get(c.authorId) ?? t("tickets.employee")} · {formatDateTime(c.createdAt)}
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{c.body}</p>
        </div>
      ))}
      {comments?.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("tickets.ticketConversationPanels.noCommentsYet")}</p>
      )}
    </div>
  );
}
