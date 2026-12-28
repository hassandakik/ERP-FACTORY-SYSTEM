import { formatDate } from "@/lib/format";
import { ErrorText } from "@/components/error-help/ErrorText";
import { SearchField } from "@/components/ui/search-field";
import { categoryLabel, type Ticket } from "./useTicketFormState";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { ticketsCatalog, ticketsText } from "@/i18n/catalog/tickets";

const statusLabels: Record<string, string> = {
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
      <span className="text-sm font-semibold">{ticket.ticketNumber}</span>
      <span className="ms-2 break-words text-sm">{ticket.title}</span>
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

export function TicketSearch({
  q,
  setQ,
  setPage,
}: {
  q: string;
  setQ: (value: string) => void;
  setPage: (value: number) => void;
}) {
  const { t: mt } = useModuleTranslation(ticketsCatalog);
  return (
    <SearchField
      aria-label={mt("tickets.searchTickets")}
      placeholder={mt("tickets.searchTicketNumberOr")}
      value={q}
      onValueChange={(value) => {
        setQ(value);
        setPage(1);
      }}
    />
  );
}

export function TicketStatusFilter({
  status,
  setStatus,
  setPage,
}: {
  status: string;
  setStatus: (value: string) => void;
  setPage: (value: number) => void;
}) {
  const { t: mt } = useModuleTranslation(ticketsCatalog);
  return (
    <Select
      value={status || "__all__"}
      onValueChange={(value) => {
        setStatus(value === "__all__" ? "" : value);
        setPage(1);
      }}
    >
      <SelectTrigger aria-label={mt("tickets.filterStatus")} className="w-full min-w-0 text-sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all__">{mt("tickets.allStatuses")}</SelectItem>
        {Object.entries(statusLabels).map(([key, label]) => (
          <SelectItem key={key} value={key}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function TicketList({
  listing,
  names,
  onOpen,
}: {
  listing: { isLoading: boolean; isError: boolean; data?: { tickets: Ticket[] } };
  names: Map<string, string>;
  onOpen: (id: number) => void;
}) {
  const { t: mt } = useModuleTranslation(ticketsCatalog);
  return (
    <>
      {listing.isLoading && <p role="status">{mt("tickets.loadingTickets")}</p>}
      {listing.isError && (
        <ErrorText role="alert" className="text-destructive">
          {mt("tickets.unableToLoadTickets")}
        </ErrorText>
      )}
      <div className="space-y-2">
        {listing.data?.tickets.map((t) => (
          <button
            key={t.id}
            type="button"
            className="flex w-full flex-col gap-2 rounded-lg border bg-card p-3 text-start hover:bg-muted/40 sm:flex-row sm:items-center sm:justify-between"
            onClick={() => onOpen(t.id)}
          >
            <TicketRowSummary ticket={t} names={names} />
            <span className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
              <span className="rounded bg-muted px-2 py-1">{statusLabels[t.status] ?? t.status}</span>
              <span className="rounded border px-2 py-1">{priorityLabel(t)}</span>
            </span>
          </button>
        ))}
      </div>
      {listing.data?.tickets.length === 0 && (
        <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">
          {mt("tickets.noMatchingTickets")}
        </p>
      )}
    </>
  );
}
