import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { PageHeader } from "@/components/PageHeader";
import { Loader2, Pencil } from "lucide-react";
import { fmtCurrency } from "../factoryworkerattendancereport/utils";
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

export default function FactoryWorkerAttendanceReport() {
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
    navigateMonth,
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
        navigateMonth={navigateMonth}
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
            <p className="text-muted-foreground text-sm">{(error as Error)?.message || "Failed to load"}</p>
            <Button variant="outline" onClick={voidAsync(() => refetch())}>
              Try Again
            </Button>
          </CardContent>
        </Card>
      )}

      {data && !isLoading && (
        <>
          {/* ── Print header (hidden on screen) ─────────────────────────────── */}
          <div className="hidden print:block mb-4">
            <PageHeader title="Worker Attendance Report" />
            <p className="text-sm text-muted-foreground">{rangeLabel}</p>
            {salaryKpi && (
              <div className="mt-2 text-sm text-foreground flex gap-6">
                <span>Expected: {fmtCurrency(salaryKpi.totalExpected)}</span>
                <span>Paid: {fmtCurrency(salaryKpi.totalPaid)}</span>
                <span>Remaining: {fmtCurrency(salaryKpi.totalRemaining)}</span>
              </div>
            )}
          </div>

          {/* ── Summary cards ───────────────────────────────────────────────── */}
          <AttendanceSummaryCards filteredWorkers={filteredWorkers} overallPct={overallPct} salaryKpi={salaryKpi} />

          {/* ── Edit mode hint ───────────────────────────────────────────────── */}
          {editMode && (
            <div className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-muted-foreground dark:border-blue-800/50 dark:bg-blue-900/20 print:hidden">
              <Pencil className="h-3.5 w-3.5 shrink-0" />
              <span>
                Click or tap a cell to cycle: P → A → L → H → Clear.
                <span className="pointer-coarse:hidden">
                  {" "}
                  Or press <kbd className="mx-1 px-1 rounded-sm border text-[11px]">P</kbd>{" "}
                  <kbd className="mx-1 px-1 rounded-sm border text-[11px]">A</kbd>{" "}
                  <kbd className="mx-1 px-1 rounded-sm border text-[11px]">L</kbd>{" "}
                  <kbd className="mx-1 px-1 rounded-sm border text-[11px]">H</kbd> when focused.{" "}
                  <kbd className="mx-1 px-1 rounded-sm border text-[11px]">Del</kbd> clears.
                </span>
              </span>
            </div>
          )}

          {/* ── No workers state ────────────────────────────────────────────── */}
          {data.workers.length === 0 && inactiveCount === 0 ? (
            <Card>
              <CardContent className="p-10 text-center text-muted-foreground">
                No workers or payroll records found for this period.
              </CardContent>
            </Card>
          ) : filteredWorkers.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center text-muted-foreground">
                No workers match the selected filter.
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
