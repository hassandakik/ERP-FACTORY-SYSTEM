// Extracted from ./PayrollPaymentDialogs.tsx
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import type { FactoryPayrollState } from "../useFactoryPayroll";
import type { AttendanceEntry } from "@/pages/factory/factorypayrolltab/types";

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
            Attendance Details — {attendanceDetail?.name}
          </DialogTitle>
        </DialogHeader>
        {attendanceDetail && (
          <div className="space-y-4 max-h-[60vh] overflow-y-auto max-sm:max-h-none max-sm:overflow-visible">
            {attendanceDetail.presentDates.length === 0 &&
            attendanceDetail.absentDates.length === 0 &&
            attendanceDetail.halfDayDates.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">No attendance records for this period.</p>
            ) : (
              <>
                {attendanceDetail.presentDates.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-green-700 dark:text-green-400 mb-1">
                      Present ({attendanceDetail.presentDates.length})
                    </p>
                    <div className="space-y-0.5">
                      {attendanceDetail.presentDates.map((e) => (
                        <div key={e.date} className="flex items-center justify-between text-sm py-0.5">
                          <span className="font-mono text-muted-foreground">{e.date}</span>
                          <Badge
                            variant="outline"
                            className="text-xs border-green-400 text-green-700 dark:text-green-400"
                          >
                            {e.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {attendanceDetail.halfDayDates.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-1">
                      Half Day ({attendanceDetail.halfDayDates.length})
                    </p>
                    <div className="space-y-0.5">
                      {attendanceDetail.halfDayDates.map((e) => (
                        <div key={e.date} className="flex items-center justify-between text-sm py-0.5">
                          <span className="font-mono text-muted-foreground">{e.date}</span>
                          <Badge
                            variant="outline"
                            className="text-xs border-amber-400 text-amber-700 dark:text-amber-400"
                          >
                            {e.status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {attendanceDetail.absentDates.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-red-700 dark:text-red-400 mb-1">
                      Absent ({attendanceDetail.absentDates.length})
                    </p>
                    <div className="space-y-0.5">
                      {attendanceDetail.absentDates.map((e) => (
                        <div key={e.date} className="flex items-center justify-between text-sm py-0.5">
                          <span className="font-mono text-muted-foreground">{e.date}</span>
                          <Badge variant="outline" className="text-xs border-red-400 text-red-700 dark:text-red-400">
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
        <DialogFooter>
          <Button variant="outline" onClick={() => setAttendanceDetail(null)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
