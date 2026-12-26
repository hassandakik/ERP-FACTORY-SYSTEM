// Extracted from ./FactoryEmployeeAttendanceTab.tsx to keep that module under the source-size cap.
import { interfaceLocale } from "@/lib/format/formatSettings";
import { ErrorState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { AttendanceAdminApprovalDialog } from "../factoryattendance/components/AttendanceAdminApprovalDialog";
import { attendanceToday } from "../factoryattendance/attendanceEditPolicy";
import { Check, CheckCircle, ChevronsUpDown, Save, User, UserCheck, UserX, XCircle } from "lucide-react";
import { usePerEmployeeViewState } from "./usePerEmployeeViewState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function PerEmployeeView() {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  const {
    attendanceFailed,
    attendanceLoaded,
    markAllDates,
    reloadAttendance,
    approvalRequired,
    absentCount,
    approvalDates,
    approvalOpen,
    approveAttendanceSave,
    checkedDates,
    dates,
    empComboOpen,
    empIdNum,
    empList,
    endDate,
    handleSave,
    presentCount,
    recordChanges,
    saveMutation,
    selectedEmp,
    selectedEmpId,
    setApprovalOpen,
    setCheckedDates,
    setEmpComboOpen,
    setEndDate,
    setSelectedEmpId,
    setStartDate,
    startDate,
    weeks,
  } = usePerEmployeeViewState();

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="pt-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div className="flex flex-col gap-1 min-w-[200px]">
              <Label className="text-xs text-muted-foreground">{t("factory-payroll.employee")}</Label>
              <Popover open={empComboOpen} onOpenChange={setEmpComboOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-label={t("factory-payroll.employee")}
                    aria-expanded={empComboOpen}
                    className="w-56 justify-between font-normal"
                    data-testid="select-employee"
                  >
                    <span className="truncate">
                      {selectedEmp
                        ? `${selectedEmp.firstName} ${selectedEmp.lastName}`
                        : t("factory-payroll.selectEmployee")}
                    </span>
                    <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-72 p-0" align="start">
                  <Command>
                    <CommandInput placeholder={t("factory-payroll.searchEmployee")} />
                    <CommandList>
                      <CommandEmpty>{t("factory-payroll.noEmployeesFound")}</CommandEmpty>
                      <CommandGroup>
                        {(empList ?? []).map((e) => (
                          <CommandItem
                            key={e.id}
                            value={`${e.firstName} ${e.lastName} ${e.code ?? ""}`}
                            onSelect={() => {
                              setSelectedEmpId(String(e.id));
                              setEmpComboOpen(false);
                            }}
                          >
                            <Check
                              className={`me-2 h-4 w-4 shrink-0 ${selectedEmpId === String(e.id) ? "opacity-100" : "opacity-0"}`}
                            />
                            {e.firstName} {e.lastName}
                            {e.code && <span className="ms-1 text-muted-foreground">({e.code})</span>}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs text-muted-foreground" htmlFor="input-start-date">
                {t("factory-payroll.from")}
              </Label>
              <Input
                id="input-start-date"
                type="date"
                max={attendanceToday()}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-40"
                data-testid="input-start-date"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-xs text-muted-foreground" htmlFor="input-end-date">
                {t("factory-payroll.to")}
              </Label>
              <Input
                id="input-end-date"
                type="date"
                max={attendanceToday()}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-40"
                data-testid="input-end-date"
              />
            </div>
            <div className="flex gap-2 ms-auto items-center flex-wrap">
              <SelectAllButton markAllDates={markAllDates} empIdNum={empIdNum} />
              <Button
                variant="outline"
                onClick={() => markAllDates(false)}
                disabled={!empIdNum}
                data-testid="button-deselect-all"
              >
                <UserX className="h-4 w-4 me-1" /> {t("factory-payroll.deselectAll")}
              </Button>
              {recordChanges.allowed && (
                <SaveAttendanceButton {...{ attendanceLoaded, dates, empIdNum, handleSave, saveMutation }} />
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {empIdNum && attendanceFailed && (
        <ErrorState onAction={() => void reloadAttendance()} actionLabel={t("factory-payroll.tryAgain")} />
      )}
      {empIdNum && !attendanceFailed && (
        <>
          <div className="flex gap-4 text-sm">
            <span className="flex items-center gap-1.5 text-success-soft-foreground">
              <CheckCircle className="h-4 w-4" />{" "}
              {tNode("factory-payroll.present3", { presentCount: <strong>{presentCount}</strong> })}
            </span>
            <span className="flex items-center gap-1.5 text-destructive-soft-foreground">
              <XCircle className="h-4 w-4" />{" "}
              {tNode("factory-payroll.absent3", { absentCount: <strong>{absentCount}</strong> })}
            </span>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                {tNode("factory-payroll.to2", {
                  value: selectedEmp
                    ? `${selectedEmp.firstName} ${selectedEmp.lastName}`
                    : t("factory-payroll.employee"),
                  startDate,
                  endDate,
                })}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {weeks.map((week, wi) => (
                  <div key={wi} className="grid grid-cols-7 gap-1">
                    {week.map((d) => {
                      const isPresent = checkedDates[d];
                      const dayNum = new Date(d + "T00:00:00").getDate();
                      const dayName = new Date(d + "T00:00:00").toLocaleDateString(interfaceLocale(), {
                        weekday: "short",
                      });
                      return (
                        <button
                          key={d}
                          onClick={() => setCheckedDates((p) => ({ ...p, [d]: !p[d] }))}
                          data-testid={`day-${d}`}
                          className={`flex flex-col items-center justify-center rounded-md py-2 px-1 text-xs border transition-colors
                            ${
                              isPresent
                                ? "bg-success-soft border-success-soft-border text-success-soft-foreground"
                                : "bg-destructive-soft border-destructive-soft-border text-destructive-soft-foreground"
                            }`}
                        >
                          <span className="font-medium">{dayNum}</span>
                          <span className="text-[11px] opacity-70">{dayName}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {!empIdNum && <SelectAnEmployeeToCard />}
      {approvalRequired && <Badge variant="secondary">{t("factory-payroll.earlierDatesRequireAdmin")}</Badge>}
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

function SelectAnEmployeeToCard() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Card>
      <CardContent className="py-12 text-center text-muted-foreground">
        <User className="h-10 w-10 mx-auto mb-3 opacity-40" />
        <p>{t("factory-payroll.selectAnEmployeeTo")}</p>
      </CardContent>
    </Card>
  );
}

function SaveAttendanceButton({
  attendanceLoaded,
  dates,
  empIdNum,
  handleSave,
  saveMutation,
}: Pick<
  ReturnType<typeof usePerEmployeeViewState>,
  "attendanceLoaded" | "dates" | "empIdNum" | "handleSave" | "saveMutation"
>) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Button
      onClick={handleSave}
      disabled={!empIdNum || !attendanceLoaded || saveMutation.isPending || dates.some((d) => d > attendanceToday())}
      data-testid="button-save-per-employee"
    >
      <Save className="h-4 w-4 me-1" />
      {saveMutation.isPending ? t("factory-payroll.saving2") : t("factory-payroll.save")}
    </Button>
  );
}

function SelectAllButton({
  markAllDates,
  empIdNum,
}: {
  markAllDates: ReturnType<typeof usePerEmployeeViewState>["markAllDates"];
  empIdNum: ReturnType<typeof usePerEmployeeViewState>["empIdNum"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Button variant="outline" onClick={() => markAllDates(true)} disabled={!empIdNum} data-testid="button-select-all">
      <UserCheck className="h-4 w-4 me-1" /> {t("factory-payroll.selectAll")}
    </Button>
  );
}
