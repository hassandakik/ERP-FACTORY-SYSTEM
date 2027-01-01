import type { Company } from "../../contexts/useCompanySelectionState";
// Extracted from ./AuditLog.tsx to keep that module under the source-size cap.
import { PaginationBar } from "@/components/PaginationBar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page-state";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/data-table";
import { AuditLogDialog } from "./AuditLogDialog";
import { type AuditLogProps } from "./AuditLogGroupLogsByDay";
import { AuditLogDayCards } from "./AuditLogDayCards";
import { auditLogColumns, auditLogRows } from "./auditLogColumns";
import { useAuditLogFilters } from "./useAuditLogFilters";
import { useAuditLogData } from "./useAuditLogData";
import { useAuditLogStatus } from "./useAuditLogStatus";
import { renderAuditLogFilters } from "./renderAuditLogFilters";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsEditLogCatalog, SettingsEditLogMessage } from "@/i18n/catalog/settings-edit-log";

export function AuditLog({
  defaultActions = "update,delete",
  context = "settings",
  showHeading = false,
}: AuditLogProps = {}) {
  const { t } = useModuleTranslation(settingsEditLogCatalog);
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
    resetFilters: handleReset,
    filterDateFrom,
    setFilterDateFrom,
    filterDateTo,
    setFilterDateTo,
    pager,
    selectedLog,
    setSelectedLog,
    erpPhone,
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

  const { isPermissionError, isCompanyError } = useAuditLogStatus({ error });

  const renderAuditLogDayCards = () =>
    error ? (
      isPermissionError ? (
        <div className="flex flex-col items-center gap-3 p-8 text-muted-foreground border rounded-md bg-muted/20">
          <p className="text-sm font-medium">{t("settings-edit-log.youDoNotHave")}</p>
          <p className="text-xs">{t("settings-edit-log.contactYourAdministratorTo")}</p>
        </div>
      ) : isCompanyError ? (
        <div className="flex flex-col items-center gap-3 p-8 text-muted-foreground border rounded-md bg-muted/20">
          <p className="text-sm font-medium">{t("settings-edit-log.theSelectedCompanyIs")}</p>
          <p className="text-xs">{t("settings-edit-log.selectTheCompanyAgain")}</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 p-6 text-destructive bg-destructive/10 rounded-md">
          <p className="text-sm font-medium">{t("settings-edit-log.errorLoadingActivityHistory")}</p>
          <Button variant="outline" size="sm" onClick={voidAsync(() => refetch())}>
            {t("settings-edit-log.tryAgain")}
          </Button>
        </div>
      )
    ) : auditLogs.length === 0 ? (
      <EmptyState
        title={t("settings-edit-log.noActivityFoundFor", {
          name: String(selectedCompany?.name || t("settings-edit-log.thisCompany")),
        })}
        description={t("settings-edit-log.tryAdjustingTheFilters")}
        className="py-12"
      />
    ) : erpPhone ? (
      <div className="space-y-3" data-testid="activity-cards">
        {groupedDays.map(({ dateKey, dateLabel, logs }) => (
          <AuditLogDayCards key={`day-${dateKey}`} dateLabel={dateLabel} logs={logs} setSelectedLog={setSelectedLog} />
        ))}
      </div>
    ) : (
      <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
        <DataTable
          mobileLayout="scroll"
          columns={auditLogColumns()}
          rows={auditLogRows(groupedDays)}
          rowKey={(row) => (row.kind === "day" ? `day-${row.dateKey}` : row.log.id)}
          rowProps={(row) =>
            row.kind === "day"
              ? { className: "bg-muted/20 hover:bg-muted/20 pointer-events-none select-none border-y", tabIndex: -1 }
              : {
                  className: "border-b last:border-b-0 hover:bg-muted/30 transition-colors",
                  title: t("settings-edit-log.openActivityHint"),
                }
          }
          onRowClick={(row) => {
            if (row.kind === "log") setSelectedLog(row.log);
          }}
        />
      </div>
    );
  return (
    <div className="space-y-4">
      {renderAuditHeading(showHeading, context, selectedCompany)}

      {renderAuditLogFilters(
        {
          erpPhone,
          filterSearch,
          setFilterSearch,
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
      )}

      {selectedCompany && <AuditCompanyBar company={selectedCompany} total={activityLoading ? null : total} />}
      {activityLoading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4, 5].map((item) => (
            <Skeleton key={item} className="h-12 w-full" />
          ))}
        </div>
      ) : (
        renderAuditLogDayCards()
      )}
      {!activityLoading && !error && (
        <PaginationBar
          {...pager}
          totalPages={totalPages}
          total={total ?? 0}
          pageSize={50}
          noun={t("settings-edit-log.items2")}
        />
      )}

      {selectedLog && <AuditLogDialog log={selectedLogDetail || selectedLog} onClose={() => setSelectedLog(null)} />}
    </div>
  );
}

/** The company the log belongs to, and how many activities match. */
function AuditCompanyBar({ company, total }: { company: Company; total: number | null }) {
  const { t } = useModuleTranslation(settingsEditLogCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
      <span>
        <span className="font-medium text-foreground">{company.name}</span>
        {company.code ? ` · ${company.code}` : ""}
      </span>
      {total !== null && (
        <span className="tabular-nums">
          {total === 0
            ? t("settings-edit-log.noResults")
            : t("settings-edit-log.activities", { count: Number(total), total: String(total.toLocaleString()) })}
        </span>
      )}
    </div>
  );
}

function renderAuditHeading(showHeading: boolean, context: "daybook" | "settings", selectedCompany: Company | null) {
  return (
    showHeading && (
      <div>
        <h3 className="text-base font-semibold">
          {context === "daybook" ? (
            <SettingsEditLogMessage k="settings-edit-log.editsActivity" />
          ) : (
            <SettingsEditLogMessage k="settings-edit-log.activityHistory" />
          )}
        </h3>
        <p className="text-xs text-muted-foreground">
          {selectedCompany ? (
            <SettingsEditLogMessage
              k="settings-edit-log.showingActivityForOnly"
              params={{ name: String(selectedCompany.name) }}
            />
          ) : (
            <SettingsEditLogMessage k="settings-edit-log.selectingCompany" />
          )}
        </p>
      </div>
    )
  );
}
