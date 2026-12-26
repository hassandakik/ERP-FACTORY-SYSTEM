import { AttendanceEditHint } from "./AttendanceEditHint";
import { WorkerAttendancePrintHeader } from "./WorkerAttendancePrintHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { Loader2 } from "lucide-react";
import { AttendanceSummaryCards } from "../factoryworkerattendancereport/components/AttendanceSummaryCards";
import { AttendanceLegend } from "../factoryworkerattendancereport/components/AttendanceLegend";
import { AttendanceAdminApprovalDialog } from "../factoryattendance/components/AttendanceAdminApprovalDialog";
import {
  FactoryWorkerAttendanceReportSection,
  FactoryWorkerAttendancePeriodNav,
  useFactoryWorkerAttendanceReportState,
} from "./FactoryWorkerAttendanceReportSection";
import { FactoryWorkerAttendanceGrid } from "./FactoryWorkerAttendanceGrid";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export default function FactoryWorkerAttendanceReport() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const {
    absentCount,
    approvalDates,
    approvalOpen,
    approveAttendanceSave,
    customEnd,
    customStart,
    cycleCell,
    data,
    dateRangeError,
    editMode,
    effectiveStatus,
    error,
    filter,
    filteredWorkers,
    flushPending,
    fullyAbsentCount,
    handleApprovalOpenChange,
    hideFullAbsent,
    inactiveCount,
    isError,
    isLoading,
    mode,
    overallPct,
    pending,
    presentCount,
    rangeLabel,
    recordChanges,
    refetch,
    salaryKpi,
    saveMutation,
    setCustomEnd,
    setCustomStart,
    setEditMode,
    setFilter,
    setHideFullAbsent,
    setMode,
    setPending,
    setShowInactive,
    showInactive,
    sortedWorkers,
  } = useFactoryWorkerAttendanceReportState();

  return (
    <div className="flex flex-col gap-5 rounded-2xl bg-blue-50/50 px-2 pb-4 text-foreground dark:bg-[hsl(var(--factory-hue)_59%_11%)] sm:px-4 sm:py-4 print:gap-3 print:rounded-none print:bg-white print:p-0 print:text-black">
      <AttendanceAdminApprovalDialog
        open={approvalOpen}
        onOpenChange={handleApprovalOpenChange}
        onApprove={approveAttendanceSave}
        isPending={saveMutation.isPending}
        dates={approvalDates}
      />
      {/* ── Header bar ─────────────────────────────────────────────────────── */}
      {/* Workers hub "Report" tab: the Payroll hub PageHeader titles the page; keep the actions only. */}
      <div className="flex items-center justify-end flex-wrap gap-3 print:hidden">
        <div className="flex items-center gap-2 flex-wrap">
          <ExportButton
            kind="print"
            variant="outline"
            size="default"
            onClick={() => window.print()}
            data-testid="button-print-report"
            className="gap-2 rounded-lg border border-blue-500 bg-blue-600 px-5 font-semibold text-white shadow-[0_5px_15px_hsl(var(--factory-hue)_83%_53%_/_0.25)] hover:bg-blue-700 hover:text-white dark:border-blue-400 dark:bg-blue-600 dark:hover:bg-blue-500 print:hidden"
          />
        </div>
      </div>

      {/* ── Date mode selector ──────────────────────────────────────────────── */}
      <FactoryWorkerAttendancePeriodNav
        editMode={editMode}
        pending={pending}
        saveMutation={saveMutation}
        customEnd={customEnd}
        customStart={customStart}
        mode={mode}
        rangeLabel={rangeLabel}
        setCustomEnd={setCustomEnd}
        setCustomStart={setCustomStart}
        setMode={setMode}
      />

      {/* ── Filter + toggle bar ─────────────────────────────────────────────── */}
      <FactoryWorkerAttendanceReportSection
        absentCount={absentCount}
        data={data}
        editMode={editMode}
        filter={filter}
        fullyAbsentCount={fullyAbsentCount}
        hideFullAbsent={hideFullAbsent}
        inactiveCount={inactiveCount}
        presentCount={presentCount}
        recordChanges={recordChanges}
        saveMutation={saveMutation}
        setEditMode={setEditMode}
        setFilter={setFilter}
        setHideFullAbsent={setHideFullAbsent}
        setShowInactive={setShowInactive}
        showInactive={showInactive}
        sortedWorkers={sortedWorkers}
      />

      {dateRangeError && (
        <Card>
          <CardContent className="p-4 text-sm text-muted-foreground">{dateRangeError}</CardContent>
        </Card>
      )}

      {/* ── Loading / Error ─────────────────────────────────────────────────── */}
      {isLoading && (
        <div className="flex items-center justify-center h-48">
          <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
        </div>
      )}

      {isError && (
        <Card>
          <CardContent className="p-6 flex flex-col items-center gap-3">
            <p className="text-muted-foreground text-sm">
              {(error as Error)?.message || t("factory-staff.failedToLoad")}
            </p>
            <Button variant="outline" onClick={voidAsync(() => refetch())}>
              {t("factory-staff.tryAgain2")}
            </Button>
          </CardContent>
        </Card>
      )}

      {data && !isLoading && (
        <>
          {/* ── Print header (hidden on screen) ─────────────────────────────── */}
          <WorkerAttendancePrintHeader rangeLabel={rangeLabel} salaryKpi={salaryKpi} />

          {/* ── Summary cards ───────────────────────────────────────────────── */}
          <AttendanceSummaryCards filteredWorkers={filteredWorkers} overallPct={overallPct} salaryKpi={salaryKpi} />

          {/* ── Edit mode hint ───────────────────────────────────────────────── */}
          {editMode && <AttendanceEditHint />}

          {/* ── No workers state ────────────────────────────────────────────── */}
          {data.workers.length === 0 && inactiveCount === 0 ? (
            <Card>
              <CardContent className="p-10 text-center text-muted-foreground">
                {t("factory-staff.noWorkersOrPayroll")}
              </CardContent>
            </Card>
          ) : filteredWorkers.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center text-muted-foreground">
                {t("factory-staff.noWorkersMatchThe")}
              </CardContent>
            </Card>
          ) : (
            /* ── Attendance grid ────────────────────────────────────────────── */
            <FactoryWorkerAttendanceGrid
              data={data}
              filteredWorkers={filteredWorkers}
              effectiveStatus={effectiveStatus}
              filter={filter}
              editMode={editMode}
              cycleCell={cycleCell}
              pending={pending}
              setPending={setPending}
              flushPending={flushPending}
              overallPct={overallPct}
            />
          )}

          {/* ── Legend ──────────────────────────────────────────────────────── */}
          <AttendanceLegend />
        </>
      )}
    </div>
  );
}
