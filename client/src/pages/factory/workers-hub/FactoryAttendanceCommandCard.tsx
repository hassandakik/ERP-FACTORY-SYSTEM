import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { Label } from "@/components/ui/label";
import { CalendarDays, Save, FileDown, Loader2, MessageCircle } from "lucide-react";
import { AttendanceActionsMenu } from "../factoryattendance/components/AttendanceActionsMenu";
import { attendanceToday } from "../factoryattendance/attendanceEditPolicy";
import { ExportButton } from "@/components/export/ReportExportMenu";
import type { useFactoryAttendanceState } from "./useFactoryAttendanceState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";

export type AttendanceControlsState = Pick<
  ReturnType<typeof useFactoryAttendanceState>,
  | "attendanceWaGroupId"
  | "handleSave"
  | "isExportingRange"
  | "isLoading"
  | "markAll"
  | "rangeEnd"
  | "rangeInvalid"
  | "rangeStart"
  | "recordChanges"
  | "reset"
  | "saveMutation"
  | "selectedDate"
  | "sendWhatsappImageMutation"
  | "setPrintDialog"
  | "setRangeEnd"
  | "setRangePrintDialog"
  | "setRangeStart"
  | "setSelectedDate"
  | "workers"
>;

/** Attendance controls + range export */
export function AttendanceCommandCard({ state }: { state: AttendanceControlsState }) {
  return (
    <Card className="attendance-command-card overflow-hidden border-border/70 bg-card/75 shadow-none">
      <CardContent className="p-4">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(500px,0.9fr)] xl:gap-0">
          <AttendanceDateControls state={state} />
          <AttendanceRangeExport state={state} />
        </div>
      </CardContent>
    </Card>
  );
}

function AttendanceDateControls({ state }: { state: AttendanceControlsState }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { markAll, recordChanges, reset, selectedDate, setPrintDialog, setSelectedDate, workers } = state;
  return (
    <div className="space-y-3 xl:pe-5">
      <div className="flex items-center gap-2">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-muted/50 text-muted-foreground">
          <CalendarDays className="h-4 w-4" />
        </div>
        <div>
          <p className="text-sm font-semibold">{t("factory-staff.attendanceControls")}</p>
          <p className="text-xs text-muted-foreground">{t("factory-staff.chooseTheDateAnd")}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label htmlFor="attendance-date" className="text-xs text-muted-foreground">
            {t("factory-staff.attendanceDate")}
          </Label>
          <Input
            id="attendance-date"
            data-testid="input-attendance-date"
            type="date"
            max={attendanceToday()}
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="w-44 rounded-xl bg-background/70"
          />
        </div>

        <AttendanceWhatsappButton state={state} />

        <AttendanceActionsMenu
          disabled={!workers.length}
          canChange={recordChanges.allowed}
          onMarkAll={markAll}
          onReset={reset}
          onPrint={setPrintDialog}
        />

        <AttendanceSaveButton state={state} />
      </div>
    </div>
  );
}

function AttendanceRangeExport({ state }: { state: AttendanceControlsState }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { isExportingRange, rangeEnd, rangeInvalid, rangeStart, setRangeEnd, setRangePrintDialog, setRangeStart } =
    state;
  return (
    <div className="space-y-3 border-t pt-4 xl:border-s xl:border-t-0 xl:ps-5 xl:pt-0">
      <div className="flex items-center gap-2">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-muted/50 text-muted-foreground">
          <FileDown className="h-4 w-4" />
        </div>
        <div>
          <p className="text-sm font-semibold">{t("factory-staff.rangeExport")}</p>
          <p className="text-xs text-muted-foreground">{t("factory-staff.exportOrPrintAttendance")}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {t("factory-staff.period")}
          </Label>
          <ReportPeriodFilter
            primary={false}
            value={{
              fromDate: rangeStart,
              toDate: rangeEnd,
              preset: rangeStart || rangeEnd ? "custom" : "all_time",
            }}
            requireBoundedRange
            onChange={(v) => {
              setRangeStart(v.fromDate);
              setRangeEnd(v.toDate);
            }}
            data-testid="attendance-range-period"
          />
        </div>
        <ExportButton
          size="default"
          data-testid="button-range-export-excel"
          onClick={() => setRangePrintDialog("excel")}
          disabled={!rangeStart || !rangeEnd || rangeInvalid}
          busy={isExportingRange}
          className="rounded-xl"
        />
        <ExportButton
          kind="print"
          size="default"
          data-testid="button-range-print"
          onClick={() => setRangePrintDialog("print")}
          disabled={!rangeStart || !rangeEnd || rangeInvalid || isExportingRange}
          className="rounded-xl"
        />
      </div>
      {rangeInvalid && <p className="text-xs font-medium text-destructive">{t("factory-staff.fromDateCannotBe")}</p>}
    </div>
  );
}

function AttendanceSaveButton({ state }: { state: AttendanceControlsState }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { handleSave, recordChanges, saveMutation, selectedDate, workers } = state;
  return (
    <Button
      size="default"
      className="rounded-xl shadow-xs"
      data-testid="button-save-attendance"
      onClick={handleSave}
      disabled={!workers.length || saveMutation.isPending || selectedDate > attendanceToday() || !recordChanges.allowed}
      title={recordChanges.reason ?? undefined}
    >
      {saveMutation.isPending ? (
        <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
      ) : (
        <Save className="me-1.5 h-4 w-4" />
      )}
      {saveMutation.isPending ? t("factory-staff.saving") : t("factory-staff.saveAttendance")}
    </Button>
  );
}

function AttendanceWhatsappButton({ state }: { state: AttendanceControlsState }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const { attendanceWaGroupId, isLoading, sendWhatsappImageMutation, workers } = state;
  return (
    <Button
      variant="outline"
      size="default"
      onClick={() => sendWhatsappImageMutation.mutate()}
      disabled={!attendanceWaGroupId || !workers.length || isLoading || sendWhatsappImageMutation.isPending}
      data-testid="button-send-attendance-whatsapp-image"
      className="rounded-xl"
    >
      {sendWhatsappImageMutation.isPending ? (
        <Loader2 className="me-1.5 h-4 w-4 animate-spin" />
      ) : (
        <MessageCircle className="me-1.5 h-4 w-4" />
      )}
      {sendWhatsappImageMutation.isPending ? t("factory-staff.sending") : t("factory-staff.sendWhatsappImage")}
    </Button>
  );
}
