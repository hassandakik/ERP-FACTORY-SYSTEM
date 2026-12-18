import type { Company } from "../../contexts/useCompanySelectionState";
// Extracted from ./AuditLog.tsx to keep that module under the source-size cap.
import { PaginationBar } from "@/components/PaginationBar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AuditLogDialog } from "./AuditLogDialog";
import { type AuditLogProps } from "./AuditLogGroupLogsByDay";
import { AuditLogDayCards } from "./AuditLogDayCards";
import { AuditLogDayRows } from "./AuditLogDayRows";
import { useAuditLogFilters } from "./useAuditLogFilters";
import { useAuditLogData } from "./useAuditLogData";
import { useAuditLogStatus } from "./useAuditLogStatus";
import { renderAuditLogFilters } from "./renderAuditLogFilters";
import { voidAsync } from "@/lib/voidAsync";

export function AuditLog({
  defaultActions = "update,delete",
  context = "settings",
  showHeading = false,
}: AuditLogProps = {}) {
  const filterState = useAuditLogFilters(defaultActions);
  const {
    selectedCompany,
    isCompanyLoading,
    activeCompanyId,
    filterAction,
    setFilterAction,
    filterModule,
    setFilterModule,
    filterSearch,
    setFilterSearch,
    setDebouncedSearch,
    filterDateFrom,
    setFilterDateFrom,
    filterDateTo,
    setFilterDateTo,
    page,
    setPage,
    selectedLog,
    setSelectedLog,
    erpPhone,
    handleSearchChange,
    data,
    isLoading,
    error,
    refetch,
    isFetching,
    selectedLogDetail,
  } = filterState;

  const logData = useAuditLogData(
    {
      isCompanyLoading,
      activeCompanyId,
      isLoading,
      data,
      filterAction,
      filterModule,
      filterSearch,
      filterDateFrom,
      filterDateTo,
    },
    defaultActions
  );
  const { activityLoading, auditLogs, totalPages, total, knownModules, groupedDays, isDirty } = logData;

  const statusState = useAuditLogStatus(
    {
      setFilterAction,
      setFilterModule,
      setFilterSearch,
      setDebouncedSearch,
      setFilterDateFrom,
      setFilterDateTo,
      setPage,
      error,
    },
    defaultActions
  );
  const { handleReset, isPermissionError, isCompanyError } = statusState;

  const renderAuditLogDayCards = () => error ? (
        isPermissionError ? (
          <div className="flex flex-col items-center gap-3 p-8 text-muted-foreground border rounded-md bg-muted/20">
            <p className="text-sm font-medium">You do not have permission to view activity history.</p>
            <p className="text-xs">Contact your administrator to request access.</p>
          </div>
        ) : isCompanyError ? (
          <div className="flex flex-col items-center gap-3 p-8 text-muted-foreground border rounded-md bg-muted/20">
            <p className="text-sm font-medium">The selected company is still being confirmed.</p>
            <p className="text-xs">Select the company again, then refresh this page.</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 p-6 text-destructive bg-destructive/10 rounded-md">
            <p className="text-sm font-medium">Error loading activity history.</p>
            <Button variant="outline" size="sm" onClick={voidAsync(() => refetch())}>
              Try again
            </Button>
          </div>
        )
      ) : auditLogs.length === 0 ? (
        <EmptyState
          title={`No activity found for ${selectedCompany?.name || "this company"}`}
          description="Try adjusting the filters or date range."
          className="py-12"
        />
      ) : erpPhone ? (
        <div className="space-y-3" data-testid="activity-cards">
          {groupedDays.map(({ dateKey, dateLabel, logs }) => (
            <AuditLogDayCards
              key={`day-${dateKey}`}
              dateLabel={dateLabel}
              logs={logs}
              setSelectedLog={setSelectedLog}
            />
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
          <Table mobileLayout="cards">
            <TableHeader>
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableHead className="w-[150px] h-10 ps-5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Time
                </TableHead>
                <TableHead className="w-[220px] h-10 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  User
                </TableHead>
                <TableHead className="w-[170px] h-10 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Action
                </TableHead>
                <TableHead className="h-10 pe-5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Module
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groupedDays.map(({ dateKey, dateLabel, logs }) => (
                <AuditLogDayRows
                  key={`day-${dateKey}`}
                  dateLabel={dateLabel}
                  logs={logs}
                  setSelectedLog={setSelectedLog}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      );
  return (
    <div className="space-y-4">
      {renderAuditHeading(showHeading, context, selectedCompany)}

      {(() => {
        return renderAuditLogFilters(
          {
            erpPhone,
            filterSearch,
            handleSearchChange,
            filterAction,
            setFilterAction,
            filterModule,
            setFilterModule,
            filterDateFrom,
            setFilterDateFrom,
            filterDateTo,
            setFilterDateTo,
            refetch,
            isFetching,
            activityLoading,
            knownModules,
            isDirty,
            handleReset,
          },
          defaultActions
        );
      })()}

      {selectedCompany && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
          <span>
            <span className="font-medium text-foreground">{selectedCompany.name}</span>
            {selectedCompany.code ? ` · ${selectedCompany.code}` : ""}
          </span>
          {total !== null && !activityLoading && (
            <span className="tabular-nums">
              {total === 0
                ? "No results"
                : `${total.toLocaleString()} activit${total === 1 ? "y" : "ies"}${
                    totalPages > 1 ? ` · Page ${page} of ${totalPages}` : ""
                  }`}
            </span>
          )}
        </div>
      )}
      {activityLoading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4, 5].map((item) => (
            <Skeleton key={item} className="h-12 w-full" />
          ))}
        </div>
      ) : renderAuditLogDayCards()}
      {!activityLoading && !error && (
        <PaginationBar
          page={page}
          totalPages={totalPages}
          total={total ?? 0}
          pageSize={50}
          onPageChange={setPage}
          noun="items"
        />
      )}

      {selectedLog && <AuditLogDialog log={selectedLogDetail || selectedLog} onClose={() => setSelectedLog(null)} />}
    </div>
  );
}

function renderAuditHeading(showHeading: boolean, context: "daybook" | "settings", selectedCompany: Company | null) {
  return (
    showHeading && (
      <div>
        <h3 className="text-base font-semibold">{context === "daybook" ? "Edits & Activity" : "Activity History"}</h3>
        <p className="text-xs text-muted-foreground">
          {selectedCompany ? `Showing activity for ${selectedCompany.name} only.` : "Selecting company…"}
        </p>
      </div>
    )
  );
}
