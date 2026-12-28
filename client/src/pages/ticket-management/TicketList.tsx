import { ChevronRight, Ticket as TicketIcon } from "lucide-react";
import { formatDate } from "@/lib/format";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { ticketsCatalog, ticketsText } from "@/i18n/catalog/tickets";
import { categoryLabel, type Ticket } from "./useTicketFormState";

export const statusLabels: Record<string, string> = {
  get open() {
    return ticketsText("tickets.open");
  },
  get seen() {
    return ticketsText("tickets.seen");
  },
  get working() {
    return ticketsText("tickets.workingOnIt");
  },
  get finalized() {
    return ticketsText("tickets.finalized");
  },
  get reopened() {
    return ticketsText("tickets.reopened");
  },
};

const priorityLabel = (ticket: Ticket) => ticketsText(`tickets.priorityOption.${ticket.priority}`);

/** Number, title and details of one ticket in the list. */
function TicketRowSummary({ ticket, names }: { ticket: Ticket; names: Map<string, string> }) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(ticketsCatalog);
  return (
    <span className="min-w-0">
      <span className="font-mono text-xs text-muted-foreground">{ticket.ticketNumber}</span>
      <span className="ms-2 break-words text-sm font-medium">{ticket.title}</span>
      <span className="mt-1 block text-xs text-muted-foreground">
        {mtNode("tickets.assigned", {
          category: categoryLabel(ticket.category),
          names: names.get(ticket.assignedTo) ?? mt("tickets.employee"),
          sourceMode: ticket.sourceMode.toUpperCase(),
          toLocaleDateString: formatDate(ticket.createdAt),
        })}
      </span>
    </span>
  );
}

const statusTones: Record<string, BadgeProps["variant"]> = {
  open: "info",
  seen: "muted",
  working: "warning",
  finalized: "success",
  reopened: "destructive",
};
const priorityTones: Partial<Record<string, BadgeProps["variant"]>> = { high: "warning", urgent: "destructive" };

/** One page of tickets as rows in a card, or what to do when there are none. */
export function TicketList({
  tickets,
  names,
  filtered,
  onOpen,
}: {
  tickets: readonly Ticket[];
  names: Map<string, string>;
  /** A search or status filter is on, so an empty list does not mean there are no tickets. */
  filtered: boolean;
  onOpen: (id: number) => void;
}) {
  const { t: mt } = useModuleTranslation(ticketsCatalog);
  if (tickets.length === 0)
    return (
      <EmptyState
        icon={TicketIcon}
        title={filtered ? mt("tickets.noMatchingTickets") : mt("tickets.noTicketsYet")}
        description={filtered ? mt("tickets.tryAnotherSearch") : mt("tickets.assignAProblemTo")}
      />
    );
  return (
    <Card className="divide-y overflow-hidden">
      {tickets.map((ticket) => (
        <button
          key={ticket.id}
          type="button"
          className="flex w-full items-center gap-3 p-3 text-start transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-hidden sm:px-4"
          onClick={() => onOpen(ticket.id)}
        >
          <span className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <TicketRowSummary ticket={ticket} names={names} />
            <span className="flex shrink-0 flex-wrap items-center gap-2">
              <Badge variant={statusTones[ticket.status] ?? "muted"}>
                {statusLabels[ticket.status] ?? ticket.status}
              </Badge>
              <Badge variant={priorityTones[ticket.priority] ?? "outline"}>{priorityLabel(ticket)}</Badge>
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden="true" />
        </button>
      ))}
    </Card>
  );
}
