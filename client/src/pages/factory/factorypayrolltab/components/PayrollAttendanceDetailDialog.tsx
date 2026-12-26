// Extracted from ./PayrollPaymentDialogs.tsx
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import type { FactoryPayrollState } from "../useFactoryPayroll";
import type { AttendanceEntry } from "@/pages/factory/factorypayrolltab/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog } from "@/i18n/catalog/factory-payroll";

export function PayrollAttendanceDetailDialog({
  attendanceDetail,
  setAttendanceDetail,
}: {
  attendanceDetail: {
    name: string;
    presentDates: AttendanceEntry[];
    absentDates: AttendanceEntry[];
    halfDayDates: AttendanceEntry[];
  } | null;
  setAttendanceDetail: { payroll: FactoryPayrollState }["payroll"]["setAttendanceDetail"];
}) {
  const { t, tNode } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <Dialog
      open={attendanceDetail !== null}
      onOpenChange={(open) => {
        if (!open) setAttendanceDetail(null);
      }}
    >
      <DialogContent className="max-w-md" data-testid="dialog-attendance-detail">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4" />
            {tNode("factory-payroll.attendanceDetails", { name: attendanceDetail?.name })}
          </DialogTitle>
        </DialogHeader>
        {attendanceDetail && (
          <div className="space-y-4 max-h-[60vh] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
            {attendanceDetail.presentDates.length === 0 &&
            attendanceDetail.absentDates.length === 0 &&
            attendanceDetail.halfDayDates.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                {t("factory-payroll.noAttendanceRecordsFor")}
              </p>
            ) : (
              <>
                {attendanceDetail.presentDates.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-success-soft-foreground mb-1">
                      {tNode("factory-payroll.present2", { count: attendanceDetail.presentDates.length })}
                    </p>
                    <div className="space-y-0.5">
                      {attendanceDetail.presentDates.map((e) => (
                        <div key={e.date} className="flex items-center justify-between text-sm py-0.5">
                          <span className="font-mono text-muted-foreground">{e.date}</span>
                          <Badge variant="success" className="text-xs">
                            {e.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {attendanceDetail.halfDayDates.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-warning-soft-foreground mb-1">
                      {tNode("factory-payroll.halfDay", { count: attendanceDetail.halfDayDates.length })}
                    </p>
                    <div className="space-y-0.5">
                      {attendanceDetail.halfDayDates.map((e) => (
                        <div key={e.date} className="flex items-center justify-between text-sm py-0.5">
                          <span className="font-mono text-muted-foreground">{e.date}</span>
                          <Badge variant="warning" className="text-xs">
                            {e.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {attendanceDetail.absentDates.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-destructive-soft-foreground mb-1">
                      {tNode("factory-payroll.absent2", { count: attendanceDetail.absentDates.length })}
                    </p>
                    <div className="space-y-0.5">
                      {attendanceDetail.absentDates.map((e) => (
                        <div key={e.date} className="flex items-center justify-between text-sm py-0.5">
                          <span className="font-mono text-muted-foreground">{e.date}</span>
                          <Badge
                            variant="destructive"
                            className="bg-destructive-soft text-destructive-soft-foreground border-transparent text-xs"
                          >
                            {e.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
        <CloseDialogFooter setAttendanceDetail={setAttendanceDetail} />
      </DialogContent>
    </Dialog>
  );
}

function CloseDialogFooter({
  setAttendanceDetail,
}: {
  setAttendanceDetail: { payroll: FactoryPayrollState }["payroll"]["setAttendanceDetail"];
}) {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <DialogFooter>
      <Button variant="outline" onClick={() => setAttendanceDetail(null)}>
        {t("factory-payroll.close")}
      </Button>
    </DialogFooter>
  );
}
