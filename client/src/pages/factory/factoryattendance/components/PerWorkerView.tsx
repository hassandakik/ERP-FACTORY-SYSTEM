/**
 * PerWorkerView — extracted sub-component.
 *
 * Extracted from FactoryAttendance.tsx during the Phase 4 god-file split.
 */
import { interfaceLocale } from "@/lib/format/formatSettings";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/page-state";
import { CalendarDays, CheckCircle, XCircle, User } from "lucide-react";

import { AttendanceAdminApprovalDialog } from "./AttendanceAdminApprovalDialog";
import { SummaryCard } from "./SummaryCard";
import { usePerWorkerViewState } from "./usePerWorkerViewState";
import { PerWorkerViewCard } from "./PerWorkerViewCard";
import { activationProps } from "@/lib/keyboardActivation";
import { StopRowActivation } from "@/components/StopRowActivation";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export function PerWorkerView() {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const state = usePerWorkerViewState();
  const {
    approvalRequired,
    startDate,
    endDate,
    checkedDates,
    approvalOpen,
    setApprovalOpen,
    approvalDates,
    workerIdNum,
    loadingAttendance,
    attendanceError,
    attendanceRecords,
    refetchAttendance,
    dates,
    presentCount,
    absentCount,
    toggleDate,
    saveMutation,
    approveAttendanceSave,
    selectedWorker,
  } = state;

  const renderCardHeader = () => (
    <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border/60 bg-muted/15 px-4 py-4 sm:px-5">
      <CardTitle className="flex items-center gap-2 text-base">
        <User className="h-4 w-4" />
        {selectedWorker ? selectedWorker.fullName : t("factory-staff.selectAWorker")}
        {selectedWorker?.employeeCode && <Badge variant="secondary">{selectedWorker.employeeCode}</Badge>}
      </CardTitle>
      {workerIdNum && dates.length > 0 && (
        <span className="text-sm text-muted-foreground">{tNode("factory-staff.to", { startDate, endDate })}</span>
      )}
    </CardHeader>
  );
  return (
    <div className="space-y-4">
      {/* Controls */}
      {approvalRequired && <Badge variant="secondary">{t("factory-staff.earlierDatesRequireAdmin")}</Badge>}
      <PerWorkerViewCard state={state} />

      {/* Summary */}
      {workerIdNum && dates.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <SummaryCard
            icon={<CalendarDays className="h-4 w-4" />}
            label={t("factory-staff.daysInRange")}
            value={dates.length}
            color="text-foreground"
            testId="stat-pw-total"
            modern
          />
          <SummaryCard
            icon={<CheckCircle className="h-4 w-4" />}
            label={t("factory-staff.present")}
            value={presentCount}
            color="text-success-soft-foreground"
            testId="stat-pw-present"
            modern
          />
          <SummaryCard
            icon={<XCircle className="h-4 w-4" />}
            label={t("factory-staff.absent")}
            value={absentCount}
            color="text-destructive-soft-foreground"
            testId="stat-pw-absent"
            modern
          />
        </div>
      )}
      {/* Date checkbox table */}
      <Card className="overflow-hidden border-border/70 bg-card/75 shadow-none">
        {renderCardHeader()}
        <CardContent className="p-0">
          {!workerIdNum ? (
            <div className="text-center text-muted-foreground py-12 text-sm">
              {t("factory-staff.selectAWorkerAbove")}
            </div>
          ) : loadingAttendance ? (
            <div className="p-4 space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full rounded-md" />
              ))}
            </div>
          ) : attendanceError && !attendanceRecords ? (
            <ErrorState
              onAction={() => void refetchAttendance()}
              actionLabel={t("factory-staff.tryAgain")}
              className="rounded-none border-0 py-12"
            />
          ) : dates.length === 0 ? (
            <div className="text-center text-muted-foreground py-12 text-sm">{t("factory-staff.noDatesInThe")}</div>
          ) : (
            <div className="table-responsive">
              <MobileCardsTable className="w-full text-sm">
                <WorkerDaysHeader />
                <tbody>
                  {dates.map((date, idx) => {
                    const dayName = new Date(date + "T00:00:00").toLocaleDateString(interfaceLocale(), {
                      weekday: "long",
                    });
                    const isChecked = checkedDates[date] ?? false;
                    const isFriday = new Date(date + "T00:00:00").getDay() === 5;
                    const isSaturday = new Date(date + "T00:00:00").getDay() === 6;
                    const isSunday = new Date(date + "T00:00:00").getDay() === 0;
                    return (
                      <tr
                        key={date}
                        data-testid={`row-date-${date}`}
                        className={`cursor-pointer border-b border-border/50 transition-colors last:border-0 hover:bg-muted/20 ${isFriday || isSaturday ? "bg-muted/15" : isSunday ? "bg-blue-50/30 dark:bg-blue-950/15" : ""}`}
                        {...activationProps(() => toggleDate(date), { role: null })}
                      >
                        <td className="px-4 py-3 text-muted-foreground">{idx + 1}</td>
                        <td className="px-4 py-3 font-medium">
                          {new Date(date + "T00:00:00").toLocaleDateString(interfaceLocale(), {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })}
                        </td>
                        <td
                          className={`px-4 py-3 text-sm ${isFriday || isSaturday ? "text-muted-foreground italic" : isSunday ? "text-blue-600 dark:text-blue-400 font-medium" : "text-muted-foreground"}`}
                        >
                          {dayName}
                          {isSunday ? " *" : ""}
                        </td>
                        <StopRowActivation className="px-4 py-3" as="td">
                          <div className="flex items-center gap-2">
                            <Checkbox
                              aria-label={date}
                              data-testid={`checkbox-date-${date}`}
                              checked={isChecked}
                              onCheckedChange={() => toggleDate(date)}
                            />
                            <span
                              className={`text-xs font-medium ${isChecked ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                            >
                              {isChecked ? t("factory-staff.present") : t("factory-staff.absent")}
                            </span>
                          </div>
                        </StopRowActivation>
                      </tr>
                    );
                  })}
                </tbody>
              </MobileCardsTable>
            </div>
          )}
        </CardContent>
      </Card>
      <AttendanceAdminApprovalDialog
        open={approvalOpen}
        onOpenChange={setApprovalOpen}
        onApprove={approveAttendanceSave}
        isPending={saveMutation.isPending}
        dates={approvalDates}
      />
    </div>
  );
}

function WorkerDaysHeader() {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <thead className="sticky top-0 z-30 bg-muted">
      <tr className="border-b border-border/60">
        <th className="text-start px-4 py-2 font-medium text-muted-foreground w-8">#</th>
        <th className="text-start px-4 py-2 font-medium text-muted-foreground">{t("factory-staff.date2")}</th>
        <th className="text-start px-4 py-2 font-medium text-muted-foreground w-24">{t("factory-staff.day")}</th>
        <th className="text-start px-4 py-2 font-medium text-muted-foreground w-28">{t("factory-staff.present")}</th>
      </tr>
    </thead>
  );
}

// ── Summary card ──────────────────────────────────────────────────────────────
