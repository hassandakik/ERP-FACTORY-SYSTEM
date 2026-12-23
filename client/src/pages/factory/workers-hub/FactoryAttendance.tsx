import { ErrorState } from "@/components/ui/page-state";
import { FactoryMachineAttendanceCard } from "../factoryattendance/machine/FactoryMachineAttendanceCard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CalendarDays } from "lucide-react";
import { formatDate } from "../factoryattendance/utils";
import { PerWorkerView } from "../factoryattendance/components/PerWorkerView";
import { AttendanceSummaryGrid } from "../factoryattendance/components/AttendanceSummaryGrid";
import { AttendanceReportImage } from "../factoryattendance/components/AttendanceReportImage";
import { LanguageChoiceDialog } from "../factoryattendance/components/LanguageChoiceDialog";
import { AttendanceAdminApprovalDialog } from "../factoryattendance/components/AttendanceAdminApprovalDialog";
import { attendanceToday } from "../factoryattendance/attendanceEditPolicy";
import "../shared/factoryTrackingModern.css";
import "../shared/factoryTrackingSurfaces.css";
import "./factoryAttendanceRefresh.css";
import "./factoryAttendanceRegister.css";
import { useFactoryAttendanceState } from "./useFactoryAttendanceState";
import { FactoryAttendanceCardSection } from "./FactoryAttendanceCardSection";
import { AttendanceCommandCard } from "./FactoryAttendanceCommandCard";
import { voidAsync } from "@/lib/voidAsync";

export default function FactoryAttendance() {
  const {
    attendanceFailed,
    reloadAttendance,
    approvalDates,
    approvalOpen,
    approveAttendanceSave,
    attendanceMap,
    attendancePct,
    attendanceReportRef,
    attendanceWaGroupId,
    canEditPastWithoutPassword,
    counts,
    handlePrintWithLang,
    handleRangeExport,
    handleSave,
    isExportingRange,
    isLoading,
    markAll,
    mode,
    notesMap,
    printDialog,
    rangeEnd,
    rangeInvalid,
    rangePrintDialog,
    rangeStart,
    recordChanges,
    reportAbsentWorkers,
    reset,
    saveMutation,
    selectedDate,
    sendWhatsappImageMutation,
    setApprovalOpen,
    setNotes,
    setPrintDialog,
    setRangeEnd,
    setRangePrintDialog,
    setRangeStart,
    setSelectedDate,
    setStatus,
    setStatusFilter,
    setWorkerSearch,
    showDailyAttendance,
    statusFilter,
    visibleWorkers,
    workerSearch,
    workers,
  } = useFactoryAttendanceState();

  return (
    <div className="factory-tracking-modern factory-tracking-attendance factory-attendance-refresh">
      <div className="space-y-4">
        <FactoryMachineAttendanceCard date={selectedDate} kind="worker" />
        {/* Workers hub "Attendance" tab: the Payroll hub PageHeader titles the page; keep the date context only. */}
        <AttendanceDateBadges selectedDate={selectedDate} canEditPastWithoutPassword={canEditPastWithoutPassword} />

        {mode === "perWorker" ? (
          <div className="space-y-3">
            <Button variant="outline" size="sm" className="rounded-xl" onClick={showDailyAttendance}>
              <CalendarDays className="me-1.5 h-4 w-4" />
              Back to Attendance
            </Button>
            <PerWorkerView />
          </div>
        ) : (
          <>
            {/* Attendance controls + range export */}
            <AttendanceCommandCard
              state={{
                attendanceWaGroupId,
                handleSave,
                isExportingRange,
                isLoading,
                markAll,
                rangeEnd,
                rangeInvalid,
                rangeStart,
                recordChanges,
                reset,
                saveMutation,
                selectedDate,
                sendWhatsappImageMutation,
                setPrintDialog,
                setRangeEnd,
                setRangePrintDialog,
                setRangeStart,
                setSelectedDate,
                workers,
              }}
            />

            {/* Summary Cards */}
            {workers.length > 0 && <AttendanceSummaryGrid counts={counts} />}

            {/* Attendance Table */}
            {attendanceFailed && <ErrorState onAction={() => void reloadAttendance()} actionLabel="Try again" />}
            <FactoryAttendanceCardSection
              attendanceFailed={attendanceFailed}
              attendanceMap={attendanceMap}
              attendancePct={attendancePct}
              counts={counts}
              handleSave={handleSave}
              isLoading={isLoading}
              notesMap={notesMap}
              recordChanges={recordChanges}
              saveMutation={saveMutation}
              selectedDate={selectedDate}
              setNotes={setNotes}
              setStatus={setStatus}
              setStatusFilter={setStatusFilter}
              setWorkerSearch={setWorkerSearch}
              statusFilter={statusFilter}
              visibleWorkers={visibleWorkers}
              workerSearch={workerSearch}
              workers={workers}
            />
          </>
        )}

        <AttendanceAdminApprovalDialog
          open={approvalOpen}
          onOpenChange={setApprovalOpen}
          onApprove={approveAttendanceSave}
          isPending={saveMutation.isPending}
          dates={approvalDates}
        />
        <AttendanceReportImage
          ref={attendanceReportRef}
          selectedDate={selectedDate}
          counts={counts}
          attendancePct={attendancePct}
          reportAbsentWorkers={reportAbsentWorkers}
          notesMap={notesMap}
        />

        <LanguageChoiceDialog
          open={printDialog !== null}
          onClose={() => setPrintDialog(null)}
          testId="dialog-print-language"
          buttonTestIdPrefix="button-print"
          isExport={Boolean(printDialog?.startsWith("excel"))}
          onChoose={handlePrintWithLang}
        />

        <LanguageChoiceDialog
          open={rangePrintDialog !== null}
          onClose={() => setRangePrintDialog(null)}
          testId="dialog-range-language"
          buttonTestIdPrefix="button-range"
          isExport={rangePrintDialog === "excel"}
          onChoose={voidAsync(async (lang) => {
            if (rangePrintDialog) await handleRangeExport(lang, rangePrintDialog);
          })}
        />
      </div>
    </div>
  );
}

function AttendanceDateBadges({
  selectedDate,
  canEditPastWithoutPassword,
}: Pick<ReturnType<typeof useFactoryAttendanceState>, "selectedDate" | "canEditPastWithoutPassword">) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="outline" className="rounded-full bg-background/50 px-2.5 py-1 text-[11px] font-medium">
        {formatDate(selectedDate)}
      </Badge>
      {selectedDate < attendanceToday() && !canEditPastWithoutPassword([selectedDate]) && (
        <Badge variant="secondary" className="rounded-full">
          Earlier date — Admin approval required to save
        </Badge>
      )}
    </div>
  );
}
