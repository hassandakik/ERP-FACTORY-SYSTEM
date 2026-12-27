import { formatWeekdayDate } from "@/lib/format";
import { ErrorState } from "@/components/ui/page-state";
import { FactoryMachineAttendanceCard } from "../factoryattendance/machine/FactoryMachineAttendanceCard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CalendarDays } from "lucide-react";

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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export default function FactoryAttendance() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const state = useFactoryAttendanceState();
  const {
    attendanceFailed,
    reloadAttendance,
    approvalDates,
    approvalOpen,
    approveAttendanceSave,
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
    setPrintDialog,
    setRangeEnd,
    setRangePrintDialog,
    setRangeStart,
    setSelectedDate,
    setStatusFilter,
    showDailyAttendance,
    statusFilter,
    workers,
  } = state;

  return (
    <div className="factory-tracking-modern factory-tracking-attendance factory-attendance-refresh">
      <div className="space-y-4">
        <FactoryMachineAttendanceCard date={selectedDate} kind="worker" />
        {/* Workers hub "Attendance" tab: the Payroll hub PageHeader titles the page; keep the date context only. */}
        <AttendanceDateBadges selectedDate={selectedDate} canEditPastWithoutPassword={canEditPastWithoutPassword} />

        {mode === "perWorker" ? (
          <div className="space-y-3">
            <Button variant="outline" size="sm" onClick={showDailyAttendance}>
              <CalendarDays className="me-1.5 h-4 w-4" />
              {t("factory-staff.backToAttendance")}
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
            {workers.length > 0 && (
              <AttendanceSummaryGrid
                counts={counts}
                statusFilter={statusFilter}
                onStatusFilterChange={setStatusFilter}
              />
            )}

            {/* Attendance Table */}
            {attendanceFailed && (
              <ErrorState onAction={() => void reloadAttendance()} actionLabel={t("factory-staff.tryAgain")} />
            )}
            <FactoryAttendanceCardSection state={state} />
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
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="outline" className="rounded-full bg-background/50 px-2.5 py-1 text-[11px] font-medium">
        {formatWeekdayDate(selectedDate)}
      </Badge>
      {selectedDate < attendanceToday() && !canEditPastWithoutPassword([selectedDate]) && (
        <Badge variant="secondary" className="rounded-full">
          {t("factory-staff.earlierDateAdminApproval")}
        </Badge>
      )}
    </div>
  );
}
