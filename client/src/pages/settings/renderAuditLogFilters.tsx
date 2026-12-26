import type { Dispatch, SetStateAction } from "react";
import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
// Extracted from ./AuditLogAuditLog.tsx
import { RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErpMobileFilters } from "@/components/ui/erp-mobile-filters";
import { tableShortName } from "./AuditLogUtils";
import { ACTION_FILTER_OPTIONS, type AuditLogProps } from "./AuditLogGroupLogsByDay";
import type { useAuditLogFilters } from "./useAuditLogFilters";
import type { useAuditLogData } from "./useAuditLogData";
import type { useAuditLogStatus } from "./useAuditLogStatus";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsEditLogCatalog, settingsEditLogText, SettingsEditLogMessage } from "@/i18n/catalog/settings-edit-log";

type AuditLogFiltersModel = Pick<
  ReturnType<typeof useAuditLogFilters>,
  | "erpPhone"
  | "filterSearch"
  | "handleSearchChange"
  | "filterAction"
  | "setFilterAction"
  | "filterModule"
  | "setFilterModule"
  | "filterDateFrom"
  | "setFilterDateFrom"
  | "filterDateTo"
  | "setFilterDateTo"
  | "refetch"
  | "isFetching"
> &
  Pick<ReturnType<typeof useAuditLogData>, "activityLoading" | "knownModules" | "isDirty"> &
  Pick<ReturnType<typeof useAuditLogStatus>, "handleReset">;

/** Shows one module only. */
function AuditLogModuleSelect({
  filterModule,
  setFilterModule,
  activityLoading,
  inline,
  knownModules,
}: {
  filterModule: string;
  setFilterModule: Dispatch<SetStateAction<string>>;
  activityLoading: boolean;
  inline: boolean;
  knownModules: string[];
}) {
  const { t } = useModuleTranslation(settingsEditLogCatalog);
  return (
    <Select
      value={filterModule || "all"}
      onValueChange={(value) => setFilterModule(value === "all" ? "" : value)}
      disabled={activityLoading}
    >
      <SelectTrigger
        aria-label={t("settings-edit-log.filterByModule")}
        className={inline ? "h-8 w-36 text-sm" : "text-sm"}
      >
        <SelectValue placeholder={t("settings-edit-log.module")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{t("settings-edit-log.allModules")}</SelectItem>
        {knownModules.map((moduleName) => (
          <SelectItem key={moduleName} value={moduleName}>
            {tableShortName(moduleName)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** From and to dates, with steps to the next and previous range. */
function AuditLogDateRange({
  filterDateFrom,
  filterDateTo,
  setFilterDateFrom,
  setFilterDateTo,
  activityLoading,
  dateField,
  inline,
}: {
  filterDateFrom: string;
  filterDateTo: string;
  setFilterDateFrom: Dispatch<SetStateAction<string>>;
  setFilterDateTo: Dispatch<SetStateAction<string>>;
  activityLoading: boolean;
  dateField: (label: string, input: React.ReactNode) => React.ReactNode;
  inline: boolean;
}) {
  const { t } = useModuleTranslation(settingsEditLogCatalog);
  return (
    <BrowseRangeNavigation
      from={filterDateFrom}
      to={filterDateTo}
      onChange={(from, to) => {
        setFilterDateFrom(from);
        setFilterDateTo(to);
      }}
      scopeKey="audit-log"
      active={!activityLoading}
    >
      <div className="flex min-w-0 flex-wrap items-end gap-2">
        {dateField(
          t("settings-edit-log.fromDate"),
          <Input
            type="date"
            value={filterDateFrom}
            onChange={(event) => setFilterDateFrom(event.target.value)}
            className={inline ? "h-8 w-36 text-sm" : "text-sm"}
            title={t("settings-edit-log.fromDate")}
            aria-label={t("settings-edit-log.fromDate")}
            disabled={activityLoading}
          />
        )}
        {dateField(
          t("settings-edit-log.toDate"),
          <Input
            type="date"
            value={filterDateTo}
            onChange={(event) => setFilterDateTo(event.target.value)}
            className={inline ? "h-8 w-36 text-sm" : "text-sm"}
            title={t("settings-edit-log.toDate")}
            aria-label={t("settings-edit-log.toDate")}
            disabled={activityLoading}
          />
        )}
      </div>
    </BrowseRangeNavigation>
  );
}

/** The action, module and date controls, shared by the inline toolbar and the phone filter sheet. */
function AuditLogFilterControls({
  inline,
  filterAction,
  setFilterAction,
  filterModule,
  setFilterModule,
  filterDateFrom,
  setFilterDateFrom,
  filterDateTo,
  setFilterDateTo,
  activityLoading,
  knownModules,
}: { inline: boolean } & Pick<
  AuditLogFiltersModel,
  | "filterAction"
  | "setFilterAction"
  | "filterModule"
  | "setFilterModule"
  | "filterDateFrom"
  | "setFilterDateFrom"
  | "filterDateTo"
  | "setFilterDateTo"
  | "activityLoading"
  | "knownModules"
>) {
  const { t } = useModuleTranslation(settingsEditLogCatalog);
  // The phone sheet labels the date fields; the inline toolbar keeps its compact inputs.
  const dateField = (label: string, input: React.ReactNode) =>
    inline ? (
      input
    ) : (
      <label className="grid gap-1 text-xs font-medium text-muted-foreground">
        {label}
        {input}
      </label>
    );
  return (
    <>
      <Select value={filterAction} onValueChange={setFilterAction} disabled={activityLoading}>
        <SelectTrigger
          aria-label={t("settings-edit-log.filterByAction")}
          className={inline ? "h-8 w-44 text-sm" : "text-sm"}
        >
          <SelectValue placeholder={t("settings-edit-log.action")} />
        </SelectTrigger>
        <SelectContent>
          {ACTION_FILTER_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <AuditLogModuleSelect
        filterModule={filterModule}
        setFilterModule={setFilterModule}
        activityLoading={activityLoading}
        inline={inline}
        knownModules={knownModules}
      />

      <AuditLogDateRange
        filterDateFrom={filterDateFrom}
        filterDateTo={filterDateTo}
        setFilterDateFrom={setFilterDateFrom}
        setFilterDateTo={setFilterDateTo}
        activityLoading={activityLoading}
        dateField={dateField}
        inline={inline}
      />
    </>
  );
}

export function renderAuditLogFilters(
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
  }: AuditLogFiltersModel,
  defaultActions: Exclude<AuditLogProps["defaultActions"], undefined>
) {
  // One set of filter controls: an inline toolbar on tablet/desktop (and Factory), and the
  // shared filter sheet on ERP phones, where search stays visible beside the Filters button.
  const inline = !erpPhone;
  const searchControl = (
    <SearchField
      value={filterSearch}
      onValueChange={handleSearchChange}
      placeholder={settingsEditLogText("settings-edit-log.searchUserModuleOr")}
      wrapperClassName={inline ? "flex-1 min-w-[180px]" : undefined}
      className={inline ? "h-8 text-sm" : "text-sm"}
      data-testid="input-activity-search"
    />
  );
  const filterControls = (
    <AuditLogFilterControls
      inline={inline}
      filterAction={filterAction}
      setFilterAction={setFilterAction}
      filterModule={filterModule}
      setFilterModule={setFilterModule}
      filterDateFrom={filterDateFrom}
      setFilterDateFrom={setFilterDateFrom}
      filterDateTo={filterDateTo}
      setFilterDateTo={setFilterDateTo}
      activityLoading={activityLoading}
      knownModules={knownModules}
    />
  );
  if (inline) {
    const renderRefreshCw = () => (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card/70 p-3 shadow-xs">
        {searchControl}
        {filterControls}

        {isDirty && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-muted-foreground"
            onClick={handleReset}
            disabled={activityLoading}
          >
            <X className="h-3 w-3 me-1" /> <SettingsEditLogMessage k="settings-edit-log.reset" />
          </Button>
        )}

        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8"
          onClick={voidAsync(() => refetch())}
          disabled={activityLoading || isFetching}
          title={settingsEditLogText("settings-edit-log.refresh")}
        >
          <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
        </Button>
      </div>
    );
    return renderRefreshCw();
  }

  const activeFilterCount =
    (filterAction !== defaultActions ? 1 : 0) +
    (filterModule ? 1 : 0) +
    (filterDateFrom ? 1 : 0) +
    (filterDateTo ? 1 : 0);
  return (
    <ErpMobileFilters
      label={settingsEditLogText("settings-edit-log.activityFilters")}
      quick={searchControl}
      activeCount={activeFilterCount}
      onClear={handleReset}
      canClear={isDirty}
      data-testid="activity-filters"
    >
      {filterControls}
    </ErpMobileFilters>
  );
}
