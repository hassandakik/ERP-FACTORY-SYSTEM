import { PaginationBar } from "@/components/PaginationBar";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { ErrorText } from "@/components/error-help/ErrorText";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Ticket } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { SearchField } from "@/components/ui/search-field";
import TicketConversation from "@/pages/tickets/TicketConversation";
import TicketNotificationSettings from "@/pages/tickets/TicketNotificationSettings";
import TicketAdminDashboard from "@/pages/tickets/TicketAdminDashboard";
import { fetchJson, ticketKey, type Ticket as TicketRecord, type User } from "./useTicketFormState";
import { TicketForm } from "./TicketManagementTicketForm";
import { TicketList, statusLabels } from "./TicketList";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { ticketsCatalog } from "@/i18n/catalog/tickets";

type TicketPage = { tickets: TicketRecord[]; hasMore: boolean };
const ticketsOf = (response: TicketPage) => response.tickets;
const ticketRowKey = (ticket: TicketRecord) => ticket.id;
const mergeTickets = (_first: TicketPage, tickets: TicketRecord[], last: TicketPage): TicketPage => ({
  ...last,
  tickets,
});
const ticketParams = (page: number, q: string, status: string) =>
  new URLSearchParams({ page: String(page), ...(q ? { q } : {}), ...(status ? { status } : {}) });

export default function TicketManagement({ sourceMode = "erp" }: { sourceMode?: "erp" | "factory" }) {
  const { t: mt } = useModuleTranslation(ticketsCatalog);
  const listPath = sourceMode === "factory" ? "/factory/tickets" : "/tickets";
  const { selectedCompany } = useCompany();
  const [location, navigate] = useLocation();
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [editingNotifications, setEditingNotifications] = useState(false);
  const [showingDashboard, setShowingDashboard] = useState(
    () => new URLSearchParams(window.location.search).get("dashboard") === "1"
  );
  const [ticketId, setTicketId] = useState<number | undefined>(() => {
    const id = Number(new URLSearchParams(window.location.search).get("ticketId"));
    return Number.isSafeInteger(id) && id > 0 ? id : undefined;
  });
  const [evidenceWarning, setEvidenceWarning] = useState<string | undefined>();
  useEffect(() => {
    setPage(1);
    setCreating(false);
    setEditingNotifications(false);
    setShowingDashboard(new URLSearchParams(window.location.search).get("dashboard") === "1");
    const id = Number(new URLSearchParams(window.location.search).get("ticketId"));
    setTicketId(Number.isSafeInteger(id) && id > 0 ? id : undefined);
  }, [selectedCompany?.id]);
  const adminAccess = useQuery({
    queryKey: ["ticket-admin-access", selectedCompany?.id],
    queryFn: () => fetchJson<{ canViewDashboard: boolean; canExport: boolean }>("/api/tickets/dashboard-access"),
    enabled: !!selectedCompany?.id,
  });
  const users = useQuery({
    queryKey: ["ticket-list-users", selectedCompany?.id],
    queryFn: () => fetchJson<{ users: User[] }>("/api/tickets/users"),
    enabled: !!selectedCompany?.id,
  });
  const names = new Map<string, string>((users.data?.users ?? []).map((u) => [u.id, u.username] as const));
  const listing = useLoadedPages({
    page,
    onPageChange: setPage,
    scope: JSON.stringify([selectedCompany?.id, q, status]),
    rowsOf: ticketsOf,
    rowKey: ticketRowKey,
    merge: mergeTickets,
    pageQuery: (requestedPage) => ({
      queryKey: [...ticketKey(selectedCompany?.id), requestedPage, q, status],
      queryFn: () => fetchJson<TicketPage>(`/api/tickets?${ticketParams(requestedPage, q.trim(), status)}`),
      enabled: !!selectedCompany?.id,
    }),
  });

  const viewCreate = creating || location.endsWith("/new");
  if (showingDashboard)
    return (
      <main className="w-full min-w-0 overflow-x-hidden p-3 sm:p-6">
        <TicketAdminDashboard
          canExport={adminAccess.data?.canExport === true}
          onBack={() => {
            setShowingDashboard(false);
            navigate(listPath);
          }}
          onOpenTicket={(id) => {
            setShowingDashboard(false);
            setTicketId(id);
            navigate(`${listPath}?ticketId=${id}`);
          }}
        />
      </main>
    );
  if (editingNotifications)
    return (
      <main className="w-full min-w-0 overflow-x-hidden p-3 sm:p-6">
        <TicketNotificationSettings onClose={() => setEditingNotifications(false)} />
      </main>
    );
  if (viewCreate)
    return (
      <main className="w-full min-w-0 overflow-x-hidden p-3 sm:p-6">
        <TicketForm
          sourceMode={sourceMode}
          onCancel={() => {
            setCreating(false);
            navigate(listPath);
          }}
          onCreated={(id, warning) => {
            setCreating(false);
            setEvidenceWarning(warning);
            navigate(listPath);
            setTicketId(id);
            navigate(`${listPath}?ticketId=${id}`);
          }}
        />
      </main>
    );
  return (
    <main className="w-full min-w-0 space-y-4 overflow-x-hidden p-3 sm:p-6">
      <PageHeader
        title={mt("tickets.ticketManagement")}
        subtitle={mt("tickets.yourTicketsAndPermitted")}
        icon={<Ticket className="h-5 w-5" />}
      >
        {adminAccess.data?.canViewDashboard && (
          <Button
            variant="outline"
            onClick={() => {
              setShowingDashboard(true);
              navigate(`${listPath}?dashboard=1`);
            }}
          >
            {mt("tickets.adminDashboard")}
          </Button>
        )}
        <Button variant="outline" onClick={() => setEditingNotifications(true)}>
          {mt("tickets.notificationSettings")}
        </Button>
        <Button
          onClick={() => {
            setCreating(true);
            setTicketId(undefined);
          }}
        >
          {mt("tickets.createTicket")}
        </Button>
      </PageHeader>
      {ticketId ? (
        <>
          {evidenceWarning && (
            <ErrorText role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">
              {evidenceWarning}
            </ErrorText>
          )}
          <TicketConversation
            ticketId={ticketId}
            companyId={selectedCompany?.id}
            userNames={names}
            onBack={() => {
              setTicketId(undefined);
              setEvidenceWarning(undefined);
              navigate(listPath);
            }}
            onChanged={() => {
              void queryClient.invalidateQueries({ queryKey: ticketKey(selectedCompany?.id) });
            }}
          />
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 rounded-xl border bg-card p-3 shadow-xs sm:grid-cols-[1fr_12rem]">
            <SearchField
              aria-label={mt("tickets.searchTickets")}
              placeholder={mt("tickets.searchTicketNumberOr")}
              value={q}
              onValueChange={(value) => {
                setQ(value);
                setPage(1);
              }}
            />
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
          </div>
          <TicketListResults
            listing={listing}
            names={names}
            filtered={Boolean(q.trim() || status)}
            onOpen={(id) => {
              setTicketId(id);
              navigate(`${listPath}?ticketId=${id}`);
            }}
          />
        </>
      )}
    </main>
  );
}

function TicketListResults({
  listing,
  names,
  filtered,
  onOpen,
}: {
  listing: ReturnType<typeof useLoadedPages<TicketPage, TicketRecord>>;
  names: Map<string, string>;
  filtered: boolean;
  onOpen: (id: number) => void;
}) {
  const { t: mt } = useModuleTranslation(ticketsCatalog);
  return (
    <>
      {listing.isLoading && <LoadingState title={mt("tickets.loadingTickets")} />}
      {listing.isError && (
        <ErrorState
          title={mt("tickets.unableToLoadTickets")}
          actionLabel={mt("tickets.tryAgain")}
          onAction={() => void listing.refetch()}
        />
      )}
      {listing.data && <TicketList tickets={listing.data.tickets} names={names} filtered={filtered} onOpen={onOpen} />}
      {listing.data && (
        <PaginationBar {...listing.pager} loadedCount={listing.data.tickets.length} hasMore={listing.data.hasMore} />
      )}
    </>
  );
}
