import { formatDateTime } from "@/lib/format";
import { ErrorText } from "@/components/error-help/ErrorText";
import { DataTable } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { safeNumber, type Report } from "./TicketAdminDashboardHelpers";
import { useTicketAdminDashboardState } from "./useTicketAdminDashboardState";
import { TicketAdminDashboardContent } from "./TicketAdminDashboardContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { ticketsCatalog } from "@/i18n/catalog/tickets";
import { SectionHeading } from "@/components/ui/section-heading";
import { voidAsync } from "@/lib/voidAsync";

/** Assigned, finalized and overdue tickets per employee. */
function EmployeeResolutionTable({ employees = [] }: { employees?: Report["byEmployee"] }) {
  const { t } = useModuleTranslation(ticketsCatalog);
  return (
    <DataTable
      columns={[
        {
          id: "employee",
          header: t("tickets.ticketAdminDashboard.employee"),
          value: (row) => row.username ?? row.user_id,
        },
        { id: "tickets", header: t("tickets.ticketAdminDashboard.tickets"), value: (row) => row.count },
        {
          id: "finalized",
          header: t("tickets.ticketAdminDashboard.finalized"),
          value: (row) => row.finalized,
        },
        {
          id: "overdue",
          header: t("tickets.ticketAdminDashboard.overdueHeading"),
          value: (row) => row.overdue,
        },
        {
          id: "resolution",
          header: t("tickets.ticketAdminDashboard.avgResolution"),
          value: (row) => (row.avg_resolution_hours === null ? "—" : row.avg_resolution_hours + " h"),
        },
      ]}
      rows={employees}
      rowKey={(row) => row.user_id}
      emptyMessage={t("tickets.ticketAdminDashboard.noEmployeeResultsForTheseFilters")}
    />
  );
}

export default function TicketAdminDashboard({
  onBack,
  onOpenTicket,
  canExport,
}: {
  onBack: () => void;
  onOpenTicket: (ticketId: number) => void;
  canExport: boolean;
}) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(ticketsCatalog);

  const { filters, setFilters, setApplied, exportError, employees, report, submit, set, download, s, cards } =
    useTicketAdminDashboardState();
  return (
    <section className="w-full min-w-0 max-w-full space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <SectionHeading>{mt("tickets.ticketAdminDashboard.ticketAdminDashboard")}</SectionHeading>
          <p className="text-sm text-muted-foreground">
            {mt("tickets.ticketAdminDashboard.companyRestrictedReportingAndFollowUp")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onBack}>
            {mt("tickets.ticketAdminDashboard.backToTickets")}
          </Button>
          {canExport && <ExportButton kind="csv" disabled={!report.data} onClick={voidAsync(download)} />}
        </div>
      </header>
      <TicketAdminDashboardContent
        employees={employees}
        filters={filters}
        set={set}
        setApplied={setApplied}
        setFilters={setFilters}
        submit={submit}
      />
      {report.isLoading && (
        <p role="status" className="rounded-lg border p-4">
          {mt("tickets.ticketAdminDashboard.loadingDashboard")}
        </p>
      )}
      {report.isError && (
        <ErrorText role="alert" className="rounded-lg border p-4 text-destructive">
          {(report.error as Error).message}
        </ErrorText>
      )}
      {exportError && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {exportError}
        </ErrorText>
      )}
      {s && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {cards.map(([label, value]) => (
              <div key={label} className="rounded-lg border bg-card p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums">{safeNumber(value).toLocaleString()}</p>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm font-medium">{mt("tickets.ticketAdminDashboard.averageResolutionTime")}</p>
              <p className="mt-2 text-2xl font-semibold">
                {s.avg_resolution_hours === null ? "—" : safeNumber(s.avg_resolution_hours).toFixed(1) + " hours"}
              </p>
              <p className="text-xs text-muted-foreground">
                {mt("tickets.ticketAdminDashboard.calculatedFromFinalizedCasesInThe")}
              </p>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <p className="text-sm font-medium">{mt("tickets.ticketAdminDashboard.finalizedByTicketDueTime")}</p>
              <p className="mt-2 text-2xl font-semibold">{safeNumber(s.resolved_within_24_hours).toLocaleString()}</p>
              <p className="text-xs text-muted-foreground">
                {mt("tickets.ticketAdminDashboard.countOfFinalizedTicketsResolvedBy")}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border bg-card p-4">
              <h3 className="font-semibold">{mt("tickets.ticketAdminDashboard.ticketsByStatus")}</h3>
              <div className="mt-3 space-y-3">
                {report.data?.byStatus.map((row) => (
                  <div key={row.label}>
                    <div className="flex justify-between text-sm">
                      <span>{row.label}</span>
                      <span className="tabular-nums">{row.count}</span>
                    </div>
                    <div className="mt-1 h-2 rounded bg-muted">
                      <div
                        className="h-2 rounded bg-primary"
                        style={{
                          width: `${Math.min(100, (safeNumber(row.count) / Math.max(1, safeNumber(s.total))) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <h3 className="font-semibold">{mt("tickets.ticketAdminDashboard.topIssueCategories")}</h3>
              <div className="mt-3 space-y-3">
                {report.data?.byCategory.map((row) => (
                  <div key={row.label}>
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="break-words">{row.label}</span>
                      <span className="shrink-0 tabular-nums">
                        {mtNode("tickets.ticketAdminDashboard.overdue", { count: row.count, overdue: row.overdue })}
                      </span>
                    </div>
                    <div className="mt-1 h-2 rounded bg-muted">
                      <div
                        className="h-2 rounded bg-primary"
                        style={{
                          width: `${Math.min(100, (safeNumber(row.count) / Math.max(1, safeNumber(s.total))) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="border-b p-4">
              <h3 className="font-semibold">{mt("tickets.ticketAdminDashboard.oldestOverdueTickets")}</h3>
              <p className="text-xs text-muted-foreground">
                {mt("tickets.ticketAdminDashboard.top30UnresolvedTicketsByDue")}
              </p>
            </div>
            <div className="overflow-x-auto">
              <DataTable
                columns={[
                  {
                    id: "ticket",
                    header: mt("tickets.ticketAdminDashboard.ticket"),
                    value: (row) => row.ticket_number,
                  },
                  {
                    id: "subject",
                    header: mt("tickets.ticketAdminDashboard.subject"),
                    value: (row) => row.title,
                    className: "max-w-[260px] break-words",
                  },
                  {
                    id: "assigned",
                    header: mt("tickets.ticketAdminDashboard.assignedEmployee"),
                    value: (row) => row.username ?? row.assigned_to,
                  },
                  { id: "status", header: mt("tickets.ticketAdminDashboard.status"), value: (row) => row.status },
                  {
                    id: "overdue",
                    header: mt("tickets.ticketAdminDashboard.hoursOverdue"),
                    value: (row) => row.overdue_hours,
                  },
                  {
                    id: "open",
                    header: mt("tickets.ticketAdminDashboard.open"),
                    phone: "actions",
                    cell: (row) => (
                      <Button size="sm" variant="outline" onClick={() => onOpenTicket(row.id)}>
                        {mt("tickets.ticketAdminDashboard.view")}
                      </Button>
                    ),
                  },
                ]}
                rows={report.data?.overdueCases ?? []}
                rowKey={(row) => row.id}
                emptyMessage={mt("tickets.ticketAdminDashboard.noOverdueTicketsMatchYourFilters")}
              />
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="border-b p-4">
              <h3 className="font-semibold">{mt("tickets.ticketAdminDashboard.employeeAssignmentAndResolution")}</h3>
              <p className="text-xs text-muted-foreground">
                {mt("tickets.ticketAdminDashboard.countsReflectAssignmentNotFaultOr")}
              </p>
            </div>
            <div className="overflow-x-auto">
              <EmployeeResolutionTable employees={report.data?.byEmployee} />
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="border-b p-4">
              <h3 className="font-semibold">{mt("tickets.ticketAdminDashboard.dailyTicketCreationMostRecent31")}</h3>
            </div>
            <div className="overflow-x-auto">
              <DataTable
                columns={[
                  { id: "day", header: mt("tickets.ticketAdminDashboard.utcDay"), value: (row) => row.day },
                  { id: "created", header: mt("tickets.ticketAdminDashboard.created"), value: (row) => row.created },
                  {
                    id: "finalized",
                    header: mt("tickets.ticketAdminDashboard.currentlyFinalized"),
                    value: (row) => row.finalized,
                  },
                ]}
                rows={report.data?.byCreatedDay ?? []}
                rowKey={(row) => row.day}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {mt("tickets.ticketAdminDashboard.lastCalculated")}{" "}
            {report.data?.generatedAt && formatDateTime(report.data.generatedAt)}
            {mt("tickets.ticketAdminDashboard.filtersApplyToTicketCreationDates")}
          </p>
        </>
      )}
    </section>
  );
}
