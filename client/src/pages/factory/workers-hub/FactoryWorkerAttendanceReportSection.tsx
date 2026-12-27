import type { Dispatch, SetStateAction } from "react";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
import { calendarMonthRange } from "@/lib/browse-date-navigation";
// Extracted from ./FactoryWorkerAttendanceReport.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Eye, EyeOff, Loader2, Pencil } from "lucide-react";
import type { DateMode } from "../factoryworkerattendancereport/types";
import { isoMonthEnd, isoMonthStart, isoToday, isoYesterday } from "../factoryworkerattendancereport/utils";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { useFactoryWorkerAttendanceReportState } from "./useFactoryWorkerAttendanceReportState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
export { useFactoryWorkerAttendanceReportState } from "./useFactoryWorkerAttendanceReportState";

export function FactoryWorkerAttendanceReportSection({
  absentCount,
  data,
  editMode,
  filter,
  fullyAbsentCount,
  hideFullAbsent,
  inactiveCount,
  presentCount,
  recordChanges,
  saveMutation,
  setEditMode,
  setFilter,
  setHideFullAbsent,
  setShowInactive,
  showInactive,
  sortedWorkers,
}: Pick<
  ReturnType<typeof useFactoryWorkerAttendanceReportState>,
  | "absentCount"
  | "data"
  | "editMode"
  | "filter"
  | "fullyAbsentCount"
  | "hideFullAbsent"
  | "inactiveCount"
  | "presentCount"
  | "recordChanges"
  | "saveMutation"
  | "setEditMode"
  | "setFilter"
  | "setHideFullAbsent"
  | "setShowInactive"
  | "showInactive"
  | "sortedWorkers"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const renderButton = () => (
    <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-white/80 p-1 shadow-sm dark:border-blue-900/60 dark:bg-[hsl(var(--factory-hue)_51%_14%)]">
      <Button
        variant={filter === "all" ? "default" : "ghost"}
        size="sm"
        onClick={() => setFilter("all")}
        data-testid="filter-all"
        aria-pressed={filter === "all"}
      >
        {t("factory-staff.all")}
        {data && (
          <Badge variant="secondary" className="ms-1.5 text-[11px] px-1.5 py-0 h-4">
            {sortedWorkers.length}
          </Badge>
        )}
      </Button>
      <Button
        variant={filter === "present" ? "default" : "ghost"}
        size="sm"
        onClick={() => setFilter("present")}
        data-testid="filter-present"
        aria-pressed={filter === "present"}
      >
        {t("factory-staff.noAbsences")}
        {data && (
          <Badge variant="outline" className="ms-1.5 text-[11px] px-1.5 py-0 h-4 status-success">
            {presentCount}
          </Badge>
        )}
      </Button>
      <Button
        variant={filter === "absent" ? "default" : "ghost"}
        size="sm"
        onClick={() => setFilter("absent")}
        data-testid="filter-absent"
        aria-pressed={filter === "absent"}
      >
        {t("factory-staff.hasAbsences")}
        {data && (
          <Badge variant="outline" className="ms-1.5 text-[11px] px-1.5 py-0 h-4 status-danger">
            {absentCount}
          </Badge>
        )}
      </Button>
    </div>
  );
  return (
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      <span className="text-sm font-semibold text-muted-foreground">{t("factory-staff.show")}</span>
      {renderButton()}
      <Button
        variant={showInactive ? "default" : "outline"}
        onClick={() => setShowInactive((value) => !value)}
        aria-pressed={showInactive}
        data-testid="toggle-show-inactive"
        className="gap-1.5"
      >
        {showInactive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        {showInactive ? t("factory-staff.hideInactive") : t("factory-staff.showInactive")}
        {data && (
          <Badge variant="secondary" className="text-[11px] px-1.5 py-0 h-4">
            {inactiveCount}
          </Badge>
        )}
      </Button>

      {/* Hide fully-absent toggle */}
      {fullyAbsentCount > 0 && (
        <FullyAbsentButton
          setHideFullAbsent={setHideFullAbsent}
          hideFullAbsent={hideFullAbsent}
          fullyAbsentCount={fullyAbsentCount}
        />
      )}

      {/* Edit mode toggle */}
      <Button
        variant={editMode ? "default" : "outline"}
        onClick={() => setEditMode((v) => !v)}
        data-testid="toggle-edit-mode"
        hidden={!recordChanges.allowed}
        className="gap-1.5"
      >
        <Pencil className="h-3.5 w-3.5" />
        {editMode ? t("factory-staff.editing") : t("factory-staff.edit")}
        {saveMutation.isPending && <Loader2 className="h-3 w-3 animate-spin ms-1" />}
      </Button>
    </div>
  );
}

export function FactoryWorkerAttendancePeriodNav({
  editMode,
  pending,
  saveMutation,
  customEnd,
  customStart,
  mode,
  rangeLabel,
  setCustomEnd,
  setCustomStart,
  setMode,
}: Pick<
  ReturnType<typeof useFactoryWorkerAttendanceReportState>,
  | "customEnd"
  | "customStart"
  | "mode"
  | "rangeLabel"
  | "setCustomEnd"
  | "setCustomStart"
  | "setMode"
  | "editMode"
  | "pending"
  | "saveMutation"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      <span className="text-sm font-semibold text-muted-foreground">{t("factory-staff.period2")}</span>
      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-white/80 p-1 shadow-sm dark:border-blue-900/60 dark:bg-[hsl(var(--factory-hue)_51%_14%)]">
        {(["today", "yesterday", "thisMonth", "custom"] as DateMode[]).map((m) => (
          <Button
            key={m}
            variant={mode === m ? "default" : "ghost"}
            size="sm"
            onClick={() => {
              if (m === "thisMonth") {
                setCustomStart(isoMonthStart());
                setCustomEnd(isoMonthEnd());
              }
              setMode(m);
            }}
            data-testid={`mode-${m}`}
            aria-pressed={mode === m}
          >
            {m === "today"
              ? t("factory-staff.today")
              : m === "yesterday"
                ? t("factory-staff.yesterday")
                : m === "thisMonth"
                  ? t("factory-staff.thisMonth")
                  : t("factory-staff.custom")}
          </Button>
        ))}
      </div>

      {mode === "thisMonth" && (
        <BrowseDateNavigation
          value={customStart.slice(0, 7)}
          unit="month"
          scopeKey="worker-attendance-month"
          active={!editMode && !saveMutation.isPending && Object.keys(pending).length === 0}
          previousTestId="button-prev-month"
          nextTestId="button-next-month"
          onChange={(month) => {
            const range = calendarMonthRange(month);
            if (range) {
              setCustomStart(range.from);
              setCustomEnd(range.to);
            }
          }}
        >
          <span className="text-xs font-semibold px-2 select-none" data-testid="text-current-month">
            {rangeLabel}
          </span>
        </BrowseDateNavigation>
      )}
      {(mode === "today" || mode === "yesterday") && (
        <BrowseDateNavigation
          value={mode === "today" ? isoToday() : isoYesterday()}
          scopeKey={`worker-attendance:${mode}`}
          active={!editMode && !saveMutation.isPending && Object.keys(pending).length === 0}
          onChange={(date) => {
            setCustomStart(date);
            setCustomEnd(date);
            setMode("custom");
          }}
        >
          <span className="text-xs font-semibold px-2 tabular-nums">
            {mode === "today" ? isoToday() : isoYesterday()}
          </span>
        </BrowseDateNavigation>
      )}

      {/* Custom range inputs */}
      {mode === "custom" && (
        <ReportPeriodFilter
          active={!editMode && !saveMutation.isPending && Object.keys(pending).length === 0}
          value={{ fromDate: customStart, toDate: customEnd, preset: "custom" }}
          onChange={(v) => {
            setCustomStart(v.fromDate);
            setCustomEnd(v.toDate);
          }}
          requireBoundedRange
          data-testid="attendance-report-custom-period"
        />
      )}
    </div>
  );
}

function BadgeSection({ fullyAbsentCount }: { fullyAbsentCount: number }) {
  return (
    <Badge
      variant="destructive"
      className="bg-destructive-soft text-destructive-soft-foreground border-transparent text-[11px] px-1.5 py-0 h-4"
    >
      {fullyAbsentCount}
    </Badge>
  );
}

function FullyAbsentButton({
  setHideFullAbsent,
  hideFullAbsent,
  fullyAbsentCount,
}: {
  setHideFullAbsent: Dispatch<SetStateAction<boolean>>;
  hideFullAbsent: boolean;
  fullyAbsentCount: number;
}) {
  const { tNode, t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Button
      variant={hideFullAbsent ? "default" : "outline"}
      onClick={() => setHideFullAbsent((v) => !v)}
      data-testid="toggle-hide-full-absent"
      className="gap-1.5"
    >
      {hideFullAbsent ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
      {tNode("factory-staff.fullyAbsent", {
        value: hideFullAbsent ? t("factory-staff.show2") : t("factory-staff.hide"),
      })}
      <BadgeSection fullyAbsentCount={fullyAbsentCount} />
    </Button>
  );
}
