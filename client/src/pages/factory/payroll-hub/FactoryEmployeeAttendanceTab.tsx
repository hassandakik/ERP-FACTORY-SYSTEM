import { FactoryMachineAttendanceCard } from "../factoryattendance/machine/FactoryMachineAttendanceCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AttendanceAdminApprovalDialog } from "../factoryattendance/components/AttendanceAdminApprovalDialog";
import { AttendanceActionsMenu } from "../factoryattendance/components/AttendanceActionsMenu";
import { AttendanceSheetPrintDialog } from "../people/AttendanceSheetPrintDialog";
import { attendanceToday } from "../factoryattendance/attendanceEditPolicy";
import { CalendarDays, CheckCircle, XCircle, Save, Users, Clock, User } from "lucide-react";
import { SummaryCard, useFactoryEmployeeAttendanceTabState } from "./useFactoryEmployeeAttendanceTabState";
import { PerEmployeeView } from "./PerEmployeeView";
import { FactoryEmployeeAttendanceTabCard } from "./FactoryEmployeeAttendanceTabCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

const modeButtonClass = (active: boolean) =>
  active
    ? "rounded-lg border-blue-500 bg-blue-500 text-white shadow-md shadow-blue-500/20 hover:bg-blue-600 "
    : "rounded-lg border-transparent text-muted-foreground hover:bg-muted";

export default function FactoryEmployeeAttendanceTab() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const {
    data,
    refetch,
    isError,
    canEditPastWithoutPassword,
    approvalDates,
    approvalOpen,
    approveAttendanceSave,
    attendanceMap,
    counts,
    emps,
    handleSave,
    isLoading,
    markAll,
    mode,
    notesMap,
    recordChanges,
    reset,
    saveMutation,
    selectedCompany,
    selectedDate,
    setApprovalOpen,
    setAttendanceMap,
    setMode,
    setNotesMap,
    setSelectedDate,
    printDialog,
    setPrintDialog,
  } = useFactoryEmployeeAttendanceTabState();

  return (
    <div className="space-y-5 rounded-2xl border border-slate-200/70 bg-slate-50/80 p-3 shadow-sm sm:p-5 dark:border-blue-400/10 dark:bg-[hsl(var(--factory-hue)_62%_12%)]  ">
      <FactoryMachineAttendanceCard date={selectedDate} kind="employee" />
      <div className="inline-flex flex-wrap gap-2 rounded-xl border border-border bg-white/80 p-1.5 shadow-sm dark:border-blue-400/20 dark:bg-slate-900/70">
        <Button
          variant={mode === "daily" ? "default" : "outline"}
          className={modeButtonClass(mode === "daily")}
          onClick={() => setMode("daily")}
          data-testid="button-mode-daily"
        >
          <CalendarDays className="h-4 w-4 me-2" />
          {t("factory-payroll.dailyView")}
        </Button>
        <Button
          variant={mode === "perEmployee" ? "default" : "outline"}
          className={modeButtonClass(mode === "perEmployee")}
          onClick={() => setMode("perEmployee")}
          data-testid="button-mode-per-employee"
        >
          <User className="h-4 w-4 me-2" />
          {t("factory-payroll.perEmployee")}
        </Button>
      </div>

      {mode === "perEmployee" ? (
        <PerEmployeeView key={selectedCompany?.id ?? "no-company"} />
      ) : (
        <>
          <Card className="rounded-2xl border-slate-200/90 bg-white/90 shadow-sm dark:border-blue-400/25 dark:bg-[hsl(var(--factory-hue)_53%_16%)]/80">
            <CardContent className="px-4 py-4 sm:px-5 sm:py-5">
              <div className="flex flex-wrap items-end gap-3 sm:gap-4">
                <div className="flex flex-col gap-1">
                  <Label className="text-xs text-muted-foreground" htmlFor="input-attendance-date">
                    {t("factory-payroll.attendanceDate")}
                  </Label>
                  <Input
                    id="input-attendance-date"
                    type="date"
                    max={attendanceToday()}
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="h-10 w-44 rounded-xl border-border bg-white dark:bg-slate-950/40"
                    data-testid="input-attendance-date"
                  />
                </div>
                <div className="ms-auto flex flex-wrap items-center gap-2">
                  <AttendanceActionsMenu
                    disabled={!emps.length}
                    canChange={recordChanges.allowed}
                    onMarkAll={markAll}
                    onReset={reset}
                    onPrint={setPrintDialog}
                  />
                  {recordChanges.allowed && (
                    <Button
                      className="rounded-xl border border-blue-500 bg-blue-500 px-5 text-white shadow-md shadow-blue-500/20 hover:bg-blue-600 "
                      onClick={handleSave}
                      disabled={!emps.length || saveMutation.isPending || selectedDate > attendanceToday()}
                      data-testid="button-save-attendance"
                    >
                      <Save className="h-4 w-4 me-1" />
                      {saveMutation.isPending ? t("factory-payroll.saving2") : t("factory-payroll.saveAttendance")}
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {emps.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <TotalEmployeesCard counts={counts} />
              <PresentSection counts={counts} />
              <SummaryCard
                icon={<XCircle className="h-5 w-5" />}
                label={t("factory-payroll.absent")}
                value={counts.absent}
                color="text-destructive-soft-foreground"
                testId="stat-absent"
              />
              <SummaryCard
                icon={<Clock className="h-5 w-5" />}
                label={t("factory-payroll.other")}
                value={counts.other}
                color="text-warning-soft-foreground"
                testId="stat-other"
              />
            </div>
          )}

          <FactoryEmployeeAttendanceTabCard
            attendanceMap={attendanceMap}
            data={data}
            emps={emps}
            isError={isError}
            isLoading={isLoading}
            notesMap={notesMap}
            refetch={refetch}
            selectedDate={selectedDate}
            setAttendanceMap={setAttendanceMap}
            setNotesMap={setNotesMap}
          />
        </>
      )}
      {selectedDate < attendanceToday() && !canEditPastWithoutPassword && (
        <Badge variant="secondary">{t("factory-payroll.earlierDateAdminApproval")}</Badge>
      )}
      <AttendanceAdminApprovalDialog
        open={approvalOpen}
        onOpenChange={setApprovalOpen}
        onApprove={approveAttendanceSave}
        isPending={saveMutation.isPending}
        dates={approvalDates}
      />
      <AttendanceSheetPrintDialog
        kind={printDialog}
        onClose={() => setPrintDialog(null)}
        people={emps.map((e) => ({
          id: e.id,
          fullName: `${e.firstName} ${e.lastName}`,
          code: e.code,
          department: e.department,
        }))}
        attendanceMap={attendanceMap}
        notesMap={notesMap}
        selectedDate={selectedDate}
      />
    </div>
  );
}

function PresentSection({ counts }: { counts: ReturnType<typeof useFactoryEmployeeAttendanceTabState>["counts"] }) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <SummaryCard
      icon={<CheckCircle className="h-5 w-5" />}
      label={t("factory-payroll.present")}
      value={counts.present}
      color="text-success-soft-foreground"
      testId="stat-present"
    />
  );
}

function TotalEmployeesCard({ counts }: Pick<ReturnType<typeof useFactoryEmployeeAttendanceTabState>, "counts">) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <SummaryCard
      icon={<Users className="h-5 w-5" />}
      label={t("factory-payroll.total")}
      value={counts.total}
      color="text-blue-800 dark:text-blue-100"
      testId="stat-total"
    />
  );
}
