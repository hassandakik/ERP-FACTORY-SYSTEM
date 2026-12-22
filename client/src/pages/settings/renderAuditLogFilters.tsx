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
  }: Pick<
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
    Pick<ReturnType<typeof useAuditLogStatus>, "handleReset">,
  defaultActions: Exclude<AuditLogProps["defaultActions"], undefined>
) {
  // One set of filter controls: an inline toolbar on tablet/desktop (and Factory), and the
  // shared filter sheet on ERP phones, where search stays visible beside the Filters button.
  const inline = !erpPhone;
  const searchControl = (
    <SearchField
      value={filterSearch}
      onValueChange={handleSearchChange}
      placeholder="Search user, module or action…"
      wrapperClassName={inline ? "flex-1 min-w-[180px]" : undefined}
      className={inline ? "h-8 text-sm" : "text-sm"}
      disabled={activityLoading}
      data-testid="input-activity-search"
    />
  );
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
  const filterControls = (
    <>
      <Select value={filterAction} onValueChange={setFilterAction} disabled={activityLoading}>
        <SelectTrigger aria-label="Filter by action" className={inline ? "h-8 w-44 text-sm" : "text-sm"}>
          <SelectValue placeholder="Action" />
        </SelectTrigger>
        <SelectContent>
          {ACTION_FILTER_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={filterModule || "all"}
        onValueChange={(value) => setFilterModule(value === "all" ? "" : value)}
        disabled={activityLoading}
      >
        <SelectTrigger aria-label="Filter by module" className={inline ? "h-8 w-36 text-sm" : "text-sm"}>
          <SelectValue placeholder="Module" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All modules</SelectItem>
          {knownModules.map((moduleName) => (
            <SelectItem key={moduleName} value={moduleName}>
              {tableShortName(moduleName)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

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
            "From date",
            <Input
              type="date"
              value={filterDateFrom}
              onChange={(event) => setFilterDateFrom(event.target.value)}
              className={inline ? "h-8 w-36 text-sm" : "text-sm"}
              title="From date"
              aria-label="From date"
              disabled={activityLoading}
            />
          )}
          {dateField(
            "To date",
            <Input
              type="date"
              value={filterDateTo}
              onChange={(event) => setFilterDateTo(event.target.value)}
              className={inline ? "h-8 w-36 text-sm" : "text-sm"}
              title="To date"
              aria-label="To date"
              disabled={activityLoading}
            />
          )}
        </div>
      </BrowseRangeNavigation>
    </>
  );
  if (inline) {
    const renderRefreshCw = () => <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card/70 p-3 shadow-xs">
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
            <X className="h-3 w-3 me-1" /> Reset
          </Button>
        )}

        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8"
          onClick={voidAsync(() => refetch())}
          disabled={activityLoading || isFetching}
          title="Refresh"
        >
          <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
        </Button>
      </div>;
    return (
      renderRefreshCw()
    );
  }

  const activeFilterCount =
    (filterAction !== defaultActions ? 1 : 0) +
    (filterModule ? 1 : 0) +
    (filterDateFrom ? 1 : 0) +
    (filterDateTo ? 1 : 0);
  return (
    <ErpMobileFilters
      label="Activity filters"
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
